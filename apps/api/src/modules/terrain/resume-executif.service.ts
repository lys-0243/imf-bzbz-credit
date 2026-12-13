import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Pronostic } from '@prisma/client';
import {
  chiffresResumeExecutif,
  estProduitPilote,
  etatResumeExecutif,
  nomSignatureCorrespond,
  normalizeCf2Analyse,
  normalizeFormulaires,
  normaliserResumeExecutif,
  PRONOSTIC_RECOMMANDATION_LABELS,
  SECTIONS_RESUME,
  texteResumeExecutif,
  type ChiffresResume,
  type DossierContexte,
  type DossierFacts,
  type EtatResumeExecutif,
  type EvaluationProposition,
  type PronosticAvis,
  type ResumeExecutifData,
  type SectionResume,
} from '@imf/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ParametresService } from '../parametres/parametres.service';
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
  ) {}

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
    const chiffres = chiffresResumeExecutif(ctx, { cycle: anterieurs + 1, recommandation });
    return { dossier: d, ctx, courant, chiffres };
  }

  /** État du résumé ; null hors produit pilote (AGR) ou sans visite terrain. */
  async etat(dossierId: string): Promise<EtatResume | null> {
    const { dossier, courant, chiffres } = await this.contexte(dossierId);
    if (!estProduitPilote(dossier.produit.code) || !dossier.visite) return null;
    const data = dossier.visite.resumeExecutifJson
      ? normaliserResumeExecutif(dossier.visite.resumeExecutifJson)
      : null;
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
  async enregistrerGeneration(dossierId: string, sections: Record<SectionResume, string>, pronosticId: string) {
    const actuel = await this.lire(dossierId);
    await this.ecrire(dossierId, {
      ...actuel,
      sections,
      pronosticId,
      genereAt: new Date().toISOString(),
      signature: null,
    });
  }

  /** Signature par le nom complet de l'agent ; fige les chiffres et écrit `rapportTexte`. */
  async signer(dossierId: string, nomAttendu: string, nomSignataire: string) {
    if (!nomSignatureCorrespond(nomSignataire, nomAttendu)) {
      throw new BadRequestException(`Tapez votre nom complet tel qu’il figure sur votre compte : ${nomAttendu}`);
    }
    const { courant, chiffres } = await this.contexte(dossierId);
    if (!courant || !courant.aJour) {
      throw new ConflictException('L’avis IA n’est pas à jour : régénérez-le, puis le résumé, avant de signer');
    }
    const actuel = await this.lire(dossierId);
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
}
