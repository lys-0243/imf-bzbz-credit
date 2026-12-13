import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Pronostic } from '@prisma/client';
import {
  chiffresResumeExecutif,
  demandeInitiale,
  identiteDemandeur,
  lireSectionsIa,
  estProduitPilote,
  etatResumeExecutif,
  nomSignatureCorrespond,
  normalizeCf2Analyse,
  normalizeFormulaires,
  normaliserResumeExecutif,
  PRONOSTIC_RECOMMANDATION_LABELS,
  SECTIONS_RESUME,
  releveChangeDepuisRedaction,
  texteResumeExecutif,
  type ChiffresResume,
  type DossierContexte,
  type DossierFacts,
  type EtatResumeExecutif,
  type EvaluationProposition,
  type PronosticAvis,
  type ResumeExecutifData,
  type SectionResume,
  docDate,
  normaliserReleve,
  syntheseReleve,
  type BankingReleve,
} from '@imf/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ParametresService } from '../parametres/parametres.service';
import { LLM_PROVIDER, type LlmProvider } from '../llm/llm.provider';
import { redactPii } from '../llm/redact-pii';
import { ScoringService } from '../scoring/scoring.service';

export type EtatResume = {
  data: ResumeExecutifData | null;
  chiffres: ChiffresResume;
  etat: EtatResumeExecutif;
};

/**
 * Résumé exécutif structuré du crédit AGR : chiffres calculés depuis le dossier,
 * paragraphes (IA puis agent), signature par le nom. Les contrôles d'accès sont
 * faits par les appelants (TerrainService, DossiersService, AdminService).
 */
@Injectable()
export class ResumeExecutifService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: ScoringService,
    private readonly parametres: ParametresService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
  ) {}

  private readonly logger = new Logger(ResumeExecutifService.name);

  /** Avis IA (après recalcul par le moteur) tel que repris dans le résumé. */
  avisPourResume(p: Pick<Pronostic, 'avis' | 'facts' | 'evaluation'>) {
    const avis = p.avis as unknown as PronosticAvis;
    const facts = p.facts as unknown as DossierFacts;
    const evaluation = (p.evaluation ?? null) as unknown as EvaluationProposition | null;
    const fmtRatio = (v: number | null, pct: boolean) =>
      v == null ? 'non calculable' : pct ? `${Math.round(v * 1000) / 10} %` : String(Math.round(v * 100) / 100);
    return {
      recommandation: PRONOSTIC_RECOMMANDATION_LABELS[avis.recommandation],
      refus: avis.recommandation === 'REFUS',
      montantPropose: avis.montantSuggere,
      dureeMois: avis.dureeSuggereeMois,
      devise: facts.demande?.devise ?? null,
      tauxMensuel: evaluation?.tauxMensuel ?? null,
      mensualite: evaluation?.mensualite ?? null,
      capacitePaiement: facts.compteResultat?.capacitePaiement ?? null,
      ratios: (evaluation?.ratios ?? facts.ratios ?? []).map((r) => ({
        ratio: r.label,
        valeur: fmtRatio(r.valeur, r.enPourcentage),
        norme: r.norme,
        respecte: r.respecte,
      })),
      conditions: avis.conditions,
      pointsForts: avis.pointsForts,
      pointsVigilance: avis.pointsVigilance,
      justification: avis.justification,
    };
  }

  /** Paragraphe de recommandation recopié de l'avis IA (jamais rédigé par le LLM). */
  recommandationResume(a: ReturnType<ResumeExecutifService['avisPourResume']>): string {
    const money = (n: number) =>
      `${a.devise ? `${a.devise} ` : ''}${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`;
    const parts = [`Recommandation (avis IA) : ${a.recommandation}`];
    if (!a.refus && a.montantPropose != null) {
      let pret = `montant proposé ${money(a.montantPropose)}`;
      if (a.dureeMois) pret += ` sur ${a.dureeMois} mois`;
      if (a.mensualite != null) pret += `, mensualité ${money(a.mensualite)}`;
      if (a.tauxMensuel != null) pret += `, taux d’intérêt ${Math.round(a.tauxMensuel * 10000) / 100} % mensuel`;
      parts.push(pret);
    }
    let texte = `${parts.join(' — ')}.`;
    if (a.conditions.length) texte += ` Conditions : ${a.conditions.join(' ; ')}.`;
    return texte;
  }

  /** Contexte du dossier (fiches, paramètres) et pronostic courant. */
  async contexte(dossierId: string) {
    const d = await this.prisma.dossier.findUnique({
      where: { id: dossierId },
      include: {
        client: true,
        agent: { select: { displayName: true } },
        produit: true,
        visite: true,
        formulaires: { select: { code: true, data: true } },
      },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    const anterieurs = await this.prisma.dossier.count({
      where: { clientId: d.clientId, createdAt: { lt: d.createdAt } },
    });
    const ctx: DossierContexte = {
      id: d.id,
      reference: d.reference,
      etat: d.etat,
      createdAt: d.createdAt.toISOString(),
      produit: { code: d.produit.code, label: d.produit.label, famille: d.produit.famille },
      payload: (d.payload ?? {}) as Record<string, any>,
      client: d.client,
      agent: d.agent,
      analyse: d.visite?.analyseCf2Json
        ? normalizeCf2Analyse(d.visite.analyseCf2Json, {
            visiteStartedAt: d.visite.startedAt?.toISOString() ?? null,
          })
        : null,
      formulaires: normalizeFormulaires(Object.fromEntries(d.formulaires.map((f) => [f.code, f.data]))),
      parametres: await this.parametres.get(),
      nouveauClient: anterieurs === 0,
    };
    const courant = await this.scoring.latestWithFreshness(dossierId);
    const recommandation = courant ? this.recommandationResume(this.avisPourResume(courant.pronostic)) : '';
    const releve = normaliserReleve(d.visite?.releveCbsJson ?? null);
    const chiffres = chiffresResumeExecutif(ctx, { cycle: anterieurs + 1, recommandation, releve });
    return { dossier: d, ctx, courant, chiffres, releve };
  }

  /** État du résumé ; null hors produit pilote (AGR) ou sans visite terrain. */
  async etat(dossierId: string): Promise<EtatResume | null> {
    // Test léger d'abord : hors AGR ou sans visite, pas de calcul de chiffres ni d'avis.
    const leger = await this.prisma.dossier.findUnique({
      where: { id: dossierId },
      select: {
        agentValideAt: true,
        produit: { select: { code: true } },
        visite: { select: { resumeExecutifJson: true } },
      },
    });
    if (!leger || !estProduitPilote(leger.produit.code) || !leger.visite) return null;
    const data = leger.visite.resumeExecutifJson ? normaliserResumeExecutif(leger.visite.resumeExecutifJson) : null;
    if (leger.agentValideAt) {
      // Dossier envoyé avant le résumé structuré : on garde l'ancien rapport (null).
      if (!data?.signature) return null;
      // Après l'envoi, le résumé signé est figé : l'agent ne peut plus le modifier.
      return { data, chiffres: data.signature.chiffres, etat: 'SIGNE' };
    }
    const { courant, chiffres } = await this.contexte(dossierId);
    const etat = etatResumeExecutif(data, {
      chiffres,
      pronosticId: courant?.pronostic.id ?? null,
      pronosticAJour: courant?.aJour ?? false,
    });
    return { data, chiffres, etat };
  }

  private async lire(dossierId: string): Promise<ResumeExecutifData> {
    const v = await this.prisma.visiteTerrain.findUnique({
      where: { dossierId },
      select: { resumeExecutifJson: true },
    });
    if (!v) throw new NotFoundException('Dossier introuvable');
    return normaliserResumeExecutif(v.resumeExecutifJson);
  }

  private async ecrire(dossierId: string, data: ResumeExecutifData, rapportTexte?: string) {
    await this.prisma.visiteTerrain.update({
      where: { dossierId },
      data: {
        resumeExecutifJson: data as unknown as Prisma.InputJsonValue,
        ...(rapportTexte !== undefined ? { rapportTexte } : {}),
      },
    });
  }

  /** L'agent corrige paragraphes et champs manuels : la signature est retirée. */
  async enregistrer(
    dossierId: string,
    body: { manuel?: Partial<ResumeExecutifData['manuel']>; sections?: Partial<Record<SectionResume, string>> },
  ) {
    const trop = (v: unknown, max: number) => typeof v === 'string' && v.length > max;
    if (Object.values(body.sections ?? {}).some((v) => trop(v, 4000)) || Object.values(body.manuel ?? {}).some((v) => trop(v, 100))) {
      throw new BadRequestException('Texte trop long (4 000 caractères par section, 100 par champ)');
    }
    const actuel = await this.lire(dossierId);
    const data = normaliserResumeExecutif({
      ...actuel,
      manuel: { ...actuel.manuel, ...(body.manuel ?? {}) },
      sections: { ...actuel.sections, ...(body.sections ?? {}) },
      signature: null,
    });
    await this.ecrire(dossierId, data);
  }

  /** Nouveaux paragraphes (IA ou règles) : les champs manuels sont gardés. */
  async enregistrerGeneration(
    dossierId: string,
    sections: Record<SectionResume, string>,
    pronosticId: string,
    releveExtraitLe: string | null,
  ) {
    const actuel = await this.lire(dossierId);
    await this.ecrire(dossierId, {
      ...actuel,
      sections,
      pronosticId,
      releveExtraitLe,
      genereAt: new Date().toISOString(),
      signature: null,
    });
  }

  /** Signature par le nom complet de l'agent ; fige les chiffres et écrit `rapportTexte`. */
  async signer(dossierId: string, nomAttendu: string, nomSignataire: string) {
    if (!nomSignatureCorrespond(nomSignataire, nomAttendu)) {
      throw new BadRequestException(`Tapez votre nom complet tel qu’il figure sur votre compte : ${nomAttendu}`);
    }
    const { courant, chiffres, releve } = await this.contexte(dossierId);
    if (!courant || !courant.aJour) {
      throw new ConflictException('L’avis IA n’est pas à jour : régénérez-le, puis le résumé, avant de signer');
    }
    const actuel = await this.lire(dossierId);
    if (actuel.pronosticId && actuel.pronosticId !== courant.pronostic.id) {
      throw new ConflictException('L’avis IA a été régénéré depuis la rédaction du résumé : régénérez le résumé avant de signer');
    }
    if (releveChangeDepuisRedaction(actuel, releve?.extraitLe ?? null)) {
      throw new ConflictException('Le relevé CBS a été actualisé depuis la rédaction du résumé : régénérez le résumé avant de signer');
    }
    const vides = SECTIONS_RESUME.filter((k) => !actuel.sections[k].trim());
    if (vides.length) {
      throw new BadRequestException('Toutes les sections du résumé doivent être remplies avant la signature');
    }
    const data: ResumeExecutifData = {
      ...actuel,
      signature: {
        nomSignataire: nomSignataire.trim(),
        signeAt: new Date().toISOString(),
        pronosticId: courant.pronostic.id,
        chiffres,
      },
    };
    await this.ecrire(dossierId, data, texteResumeExecutif(data, chiffres));
  }

  /**
   * Génère les 6 paragraphes (IA, sinon règles) à partir d'un pronostic à jour,
   * les enregistre en brouillon et renvoie l'état du résumé.
   */
  async generer(dossierId: string): Promise<EtatResume | null> {
    const { ctx, courant, chiffres, releve } = await this.contexte(dossierId);
    if (!courant) {
      throw new BadRequestException('Générez d’abord l’avis et le montant proposés par l’IA : le résumé s’appuie dessus');
    }
    if (!courant.aJour) {
      throw new ConflictException('Les données du dossier ont changé depuis l’avis IA : régénérez-le avant le résumé');
    }
    const avisIa = this.avisPourResume(courant.pronostic);
    const regles = this.paragraphesParRegles(ctx, chiffres, avisIa, releve);
    const ia = await this.paragraphesIa(ctx, chiffres, avisIa, releve);
    const sections = ia ?? regles;
    // Le nom, la date de naissance et l'adresse ne partent jamais au LLM : ils sont
    // ajoutés ici, en tête de la présentation.
    if (ia) sections.presentation = `${this.introPresentation(ctx)} ${ia.presentation}`.trim();
    await this.enregistrerGeneration(dossierId, sections, courant.pronostic.id, releve?.extraitLe ?? null);
    return this.etat(dossierId);
  }

  private introPresentation(ctx: DossierContexte): string {
    const id = identiteDemandeur(ctx.payload ?? {});
    const nom = id.nomComplet || ctx.client.fullName;
    const parts = [nom];
    if (id.dateNaissance) parts.push(`né(e) le ${docDate(id.dateNaissance)}`);
    if (id.adresseDomicile) parts.push(`résidant ${id.adresseDomicile}`);
    return `${parts.join(', ')}.`;
  }

  private async paragraphesIa(
    ctx: DossierContexte,
    chiffres: ChiffresResume,
    avisIa: ReturnType<ResumeExecutifService['avisPourResume']>,
    releve: BankingReleve | null,
  ): Promise<Record<SectionResume, string> | null> {
    if (!this.llm.isConfigured()) return null;
    const donnees = redactPii({
      produit: ctx.produit.label,
      chiffres,
      // Agrégats seulement : les libellés des mouvements ne partent jamais au LLM.
      releve: releve ? { periode: releve.periode, parDevise: syntheseReleve(releve) } : null,
      demande: demandeInitiale(ctx),
      analyse: ctx.analyse,
      garanties: { demandeur: ctx.formulaires.CF5_1_DEMANDEUR, garant: ctx.formulaires.CF5_1_GARANT },
      garant: ctx.formulaires.CF4,
      avisIa,
    });
    try {
      const res = await this.llm.complete({
        json: true,
        system: [
          'Tu es un agent de crédit d’une IMF en RDC. Tu rédiges les paragraphes du « Résumé exécutif de la demande de crédit AGR », en français professionnel, sans markdown.',
          'Réponds par un objet JSON aux clés exactes : presentation, contexte, analyse, releveBancaire, garanties, ratios. Chaque valeur est un paragraphe de 1 à 4 phrases.',
          'presentation : activité du client, ancienneté, lieux (le nom, la date de naissance et l’adresse sont ajoutés par l’application : ne les écris pas, commence par « Le client »). contexte : montant sollicité, usage du crédit, cycle et crédit précédent. analyse : phrase d’introduction au tableau chiffré (qualité du chiffre d’affaires, des coûts, des dépenses). releveBancaire : appréciation du relevé CBS à partir de `releve` (opérations, dépôts, retraits, moyenne mensuelle des dépôts, soldes) ; si `releve` est null, écris que le relevé de compte est à récupérer au core banking. garanties : garant, caution déposée et biens donnés en garantie. ratios : appréciation des ratios de `avisIa.ratios`.',
          'Cite uniquement les chiffres présents dans les données ; n’en calcule ni n’en invente aucun. Ne contredis jamais `avisIa`. N’écris pas de recommandation finale : elle est ajoutée par l’application.',
        ].join('\n'),
        user: `Données du dossier :\n${JSON.stringify(donnees, null, 2)}`,
      });
      const sections = lireSectionsIa(res.text);
      if (!sections) this.logger.warn('Résumé exécutif : réponse IA incomplète, paragraphes par règles');
      return sections;
    } catch (e) {
      this.logger.warn(`Résumé exécutif : échec IA (${e instanceof Error ? e.message : e}), paragraphes par règles`);
      return null;
    }
  }

  /** Paragraphe « Relevé bancaire » par règles, à partir des agrégats du relevé CBS. */
  private paragrapheReleve(releve: BankingReleve | null): string {
    if (!releve) return 'Le relevé de compte est à récupérer au core banking.';
    const fmt = (n: number | null, devise: string) =>
      n == null ? '—' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${devise}`;
    const s = syntheseReleve(releve);
    const phrases = (['USD', 'CDF'] as const)
      .filter((dv) => s[dv])
      .map((dv) => {
        const x = s[dv]!;
        return x.operations
          ? `En ${dv}, ${x.operations} opérations : ${fmt(x.totalCredits, dv)} de dépôts (${fmt(x.creditsMensuelsMoyens, dv)} par mois en moyenne) et ${fmt(x.totalDebits, dv)} de retraits, pour un solde de ${fmt(x.soldeFin, dv)}.`
          : `En ${dv}, aucun mouvement ; solde de ${fmt(x.soldeFin, dv)}.`;
      });
    return `Le relevé de compte du client (core banking, du ${docDate(releve.periode.du)} au ${docDate(releve.periode.au)}) : ${phrases.join(' ') || 'aucun mouvement sur la période.'}`;
  }

  /** Paragraphes sans IA : phrases simples à partir des chiffres et de l'avis. */
  paragraphesParRegles(
    ctx: DossierContexte,
    c: ChiffresResume,
    avisIa: ReturnType<ResumeExecutifService['avisPourResume']>,
    releve: BankingReleve | null,
  ): Record<SectionResume, string> {
    const m = (n: number | null) =>
      n == null ? '—' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${c.devise}`;
    const demande = demandeInitiale(ctx);
    const experience = demande.business.experience ? `, depuis ${demande.business.experience}` : '';
    const respectes = avisIa.ratios.filter((r) => r.respecte).length;
    return {
      presentation: `${this.introPresentation(ctx)} Le client exerce dans le secteur ${c.typeActivite || 'déclaré'}${experience}.`,
      contexte: `Une demande de crédit d’un montant de ${m(c.montantSollicite)} a été introduite par le client${c.objet ? ` pour : ${c.objet}` : ''}. Le client est à son ${c.cycle <= 1 ? 'premier' : `${c.cycle}e`} cycle de crédit.`,
      analyse: c.compteResultat
        ? `Sur base des données collectées sur l’activité du client, les revenus mensuels se présentent comme suit ; la capacité de paiement mensuelle est de ${m(c.compteResultat.capacitePaiement)}.`
        : 'Les données financières de l’activité (fiche CF2) restent à compléter.',
      releveBancaire: this.paragrapheReleve(releve),
      garanties: c.garanties.total
        ? `Le crédit est garanti par des biens évalués à ${m(c.garanties.total)} au total (voir le tableau ci-dessous).`
        : 'Les garanties restent à évaluer (fiche CF5).',
      ratios: avisIa.ratios.length
        ? `${respectes} ratio(s) sur ${avisIa.ratios.length} respectent la norme. ${avisIa.justification ?? ''}`.trim()
        : 'Les ratios n’ont pas pu être calculés.',
    };
  }
}
