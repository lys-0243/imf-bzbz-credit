import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DossierEtat, Prisma, Role } from '@prisma/client';
import {
  ChecklistAnswers,
  DOSSIER_ETAT_LABELS,
  clientFieldsFromPayload,
  decisionDiverge,
  getApplicableChecklistItems,
  getChecklistAc,
  mergeAgentChecklistAnswers,
  mergeAgentEnrichmentIntoPayload,
  mergeCf2Analyse,
  montantSouhaiteFromPayload,
  normalizeCf2Analyse,
  parseAgentEnrichment,
  estProduitPilote,
  controleRendezVous,
  rendezVousRequis,
  usesAnalyseAgrPack,
  validateAgentChecklist,
  validateAgentEnrichmentComplete,
  type AgentActiviteEnrichment,
  type AgentSalaireEnrichment,
  type Cf2Analyse,
  type FamilleProduit,
  type PronosticAvis,
  type PronosticRecommandation,
  normaliserReleve,
} from '@imf/shared';
import { ZodError } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { BankingService } from '../banking/banking.service';
import { sourcesChecklist } from '../dossiers/sources-checklist';
import { AuditService } from '../audit/audit.service';
import { DocumentsService } from '../documents/documents.service';
import { LLM_PROVIDER, type LlmProvider } from '../llm/llm.provider';
import { redactPii } from '../llm/redact-pii';
import { ScoringService } from '../scoring/scoring.service';
import { WorkflowService } from '../workflow/workflow.service';
import { ResumeExecutifService } from './resume-executif.service';

type AuthUser = {
  id: string;
  role: Role;
  zoneId?: string | null;
};

const AGENT_ACTIVE_ETATS: DossierEtat[] = [
  DossierEtat.ENGAGEMENT,
  DossierEtat.AFFECTE,
  DossierEtat.DESCENTE,
  DossierEtat.RETOUR_AGENT,
];

@Injectable()
export class TerrainService {

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly workflow: WorkflowService,
    private readonly audit: AuditService,
    private readonly scoring: ScoringService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly resumeExecutif: ResumeExecutifService,
    private readonly banking: BankingService,
  ) {}

  private assertAgentOwns(
    dossier: { agentId: string | null },
    user: AuthUser,
  ) {
    if (user.role !== Role.AGENT) {
      throw new ForbiddenException('Rôle agent requis');
    }
    if (dossier.agentId !== user.id) {
      throw new ForbiddenException('Dossier non assigné à cet agent');
    }
  }

  /** Tout travail agent est bloqué tant que l'acte d'engagement n'est pas signé. */
  assertAgentPeutTravailler(d: { etat: DossierEtat }) {
    if (d.etat === DossierEtat.ENGAGEMENT) {
      throw new ForbiddenException('Acte d’engagement à signer');
    }
  }

  async listMine(user: AuthUser) {
    if (user.role !== Role.AGENT) {
      throw new ForbiddenException('Rôle agent requis');
    }
    const where: Prisma.DossierWhereInput = { agentId: user.id };

    const rows = await this.prisma.dossier.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        client: { include: { zone: true, commune: true } },
        produit: true,
        visite: true,
      },
    });
    return rows.map((d) => {
      const montant = montantSouhaiteFromPayload(
        d.payload as Record<string, any>,
      );
      return {
        id: d.id,
        reference: d.reference,
        produit: d.produit,
        produitLabel: d.produit.label,
        type: d.produit.code,
        etat: d.etat,
        etatLabel: DOSSIER_ETAT_LABELS[d.etat],
        // Avant la signature de l'acte : seulement le nom du client, déjà dans l'acte.
        client: d.etat === DossierEtat.ENGAGEMENT ? { fullName: d.client.fullName } : d.client,
        agentValideAt: d.agentValideAt,
        visiteStartedAt: d.visite?.startedAt ?? null,
        rendezVousVisiteAt: d.rendezVousVisiteAt,
        updatedAt: d.updatedAt,
        createdAt: d.createdAt,
        bucket: this.agentBucket(d.etat, d.agentValideAt),
        montantSouhaite: montant.montantSouhaite,
        devise: montant.devise,
      };
    });
  }

  private agentBucket(
    etat: DossierEtat,
    agentValideAt: Date | null,
  ): 'nouveaux' | 'en_cours' | 'retournes' | 'termines' {
    if (etat === DossierEtat.ENGAGEMENT || etat === DossierEtat.AFFECTE) return 'nouveaux';
    if (etat === DossierEtat.DESCENTE) return 'en_cours';
    if (etat === DossierEtat.RETOUR_AGENT) return 'retournes';
    if (agentValideAt != null || !AGENT_ACTIVE_ETATS.includes(etat)) {
      return 'termines';
    }
    return 'en_cours';
  }

  async getOne(user: AuthUser, id: string) {
    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: {
        client: { include: { zone: true, commune: true } },
        agent: { select: { id: true, displayName: true, email: true } },
        produit: true,
        pieces: { orderBy: { createdAt: 'asc' } },
        visite: true,
        transitions: { orderBy: { createdAt: 'asc' } },
        formulaires: { select: { code: true, data: true } },
        actesEngagement: { select: { agentId: true, signeAt: true, retireAt: true } },
      },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    this.assertAgentOwns(d, user);
    // Avant la signature de l'acte d'engagement, rien du dossier ne sort de l'API.
    if (d.etat === DossierEtat.ENGAGEMENT) {
      return { id: d.id, reference: d.reference, etat: d.etat, etatLabel: DOSSIER_ETAT_LABELS[d.etat] };
    }

    const answers = (d.visite?.checklistJson as ChecklistAnswers | null) ?? {
      flags: { hasGarant: true },
      values: {},
    };
    const flags = answers.flags ?? { hasGarant: true };
    const payload = (d.payload ?? {}) as Record<string, any>;
    const checklist = getApplicableChecklistItems(
      d.produit.famille,
      payload,
      flags,
      'AGENT',
    );

    const { formulaires, actesEngagement, ...dossier } = d;
    const resumeExecutif = await this.resumeExecutif.etat(d.id);
    return {
      ...dossier,
      resumeExecutif,
      releveCbs: normaliserReleve(d.visite?.releveCbsJson ?? null),
      sourcesChecklist: {
        ...sourcesChecklist({
          agentId: d.agentId,
          famille: d.produit.famille,
          payload: d.payload,
          analyseCf2Json: d.visite?.analyseCf2Json ?? null,
          releveCbsJson: d.visite?.releveCbsJson ?? null,
          formulaires,
          actes: actesEngagement,
        }),
        resume: resumeExecutif
          ? { etat: resumeExecutif.etat, signeAt: resumeExecutif.data?.signature?.signeAt ?? null }
          : null,
      },
      type: d.produit.code,
      etatLabel: DOSSIER_ETAT_LABELS[d.etat],
      editable: d.agentValideAt == null,
      checklist,
      checklistAnswers: answers,
      flags,
      analyseCf2: normalizeCf2Analyse(d.visite?.analyseCf2Json, {
        visiteStartedAt: d.visite?.startedAt?.toISOString() ?? null,
      }),
      usesAnalyseAgrPack: usesAnalyseAgrPack(d.produit.code),
    };
  }

  /**
   * Plus de « démarrer la descente » manuel : crée la VisiteTerrain si besoin
   * et passe AFFECTE / RETOUR_AGENT → DESCENTE pour débloquer le travail agent.
   */
  async ensureAgentTerrain(
    user: AuthUser,
    id: string,
  ): Promise<void> {
    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: { visite: true, produit: { select: { code: true } } },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    this.assertAgentOwns(d, user);
    this.assertAgentPeutTravailler(d);
    if (d.agentValideAt) {
      throw new ForbiddenException('Dossier déjà soumis');
    }
    if (rendezVousRequis({ produitCode: d.produit.code, etat: d.etat, rendezVousVisiteAt: d.rendezVousVisiteAt })) {
      throw new ConflictException('Appelez le client et fixez d’abord la date de visite');
    }
    if (
      d.etat !== DossierEtat.AFFECTE &&
      d.etat !== DossierEtat.DESCENTE &&
      d.etat !== DossierEtat.RETOUR_AGENT
    ) {
      throw new BadRequestException(
        `Travail agent impossible depuis l'état ${d.etat}`,
      );
    }

    const needsVisite = !d.visite;
    const needsDescente =
      d.etat === DossierEtat.AFFECTE || d.etat === DossierEtat.RETOUR_AGENT;

    if (!needsVisite && !needsDescente) return;

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (needsDescente) {
        await this.workflow.transitionTx(tx, user, d, DossierEtat.DESCENTE, {
          comment:
            d.etat === DossierEtat.RETOUR_AGENT
              ? 'Reprise du dossier après retour'
              : 'Ouverture du travail terrain',
        });
      }
      if (needsVisite) {
        await tx.visiteTerrain.create({
          data: {
            dossierId: id,
            agentId: user.id,
            startedAt: now,
            checklistJson: {
              flags: { hasGarant: true, dat: false, hypotheque: false },
              values: {},
            } as Prisma.InputJsonValue,
          },
        });
      } else if (needsDescente) {
        await tx.visiteTerrain.update({
          where: { dossierId: id },
          data: { agentId: user.id, completedAt: null },
        });
      }
    });
  }

  async startVisite(user: AuthUser, id: string, visiteDateRaw: string) {
    // Conservé pour compat API : délègue à ensure + met à jour la date.
    await this.ensureAgentTerrain(user, id);
    const visiteDate = this.parseVisiteDate(visiteDateRaw);
    await this.prisma.visiteTerrain.update({
      where: { dossierId: id },
      data: { startedAt: visiteDate, agentId: user.id },
    });
    return this.getOne(user, id);
  }

  private parseVisiteDate(raw: string): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
    if (!m) {
      throw new BadRequestException(
        'Date de descente invalide (format attendu AAAA-MM-JJ)',
      );
    }
    const date = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('Date de descente invalide');
    }
    const today = new Date();
    const max = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 30),
    );
    const min = new Date(
      Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth(), today.getUTCDate()),
    );
    if (date < min || date > max) {
      throw new BadRequestException(
        'La date de descente doit être comprise dans une plage raisonnable',
      );
    }
    return date;
  }

  async generateRapport(user: AuthUser, id: string) {
    await this.ensureAgentTerrain(user, id);

    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: {
        client: { include: { commune: true, zone: true } },
        agent: { select: { displayName: true } },
        produit: true,
        pieces: true,
        visite: true,
        transitions: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!d?.visite) throw new NotFoundException('Dossier introuvable');

    // Le résumé reprend l'avis IA : il doit porter sur les données actuelles.
    const courant = await this.scoring.latestWithFreshness(id);
    if (!courant) {
      throw new BadRequestException(
        'Générez d’abord l’avis et le montant proposés par l’IA : le résumé s’appuie dessus',
      );
    }
    if (!courant.aJour) {
      throw new ConflictException(
        'Les données du dossier ont changé depuis l’avis IA : régénérez-le avant le résumé',
      );
    }
    if (estProduitPilote(d.produit.code)) {
      // Crédit AGR : résumé structuré (chiffres du dossier, paragraphes IA à valider).
      const resumeExecutif = await this.resumeExecutif.generer(id);
      return { rapportTexte: '', pronosticId: courant.pronostic.id, resumeExecutif };
    }
    const avisIa = this.resumeExecutif.avisPourResume(courant.pronostic);

    const payload = (d.payload ?? {}) as Record<string, any>;
    const { montantSouhaite, devise } = montantSouhaiteFromPayload(payload);
    const context = {
      reference: d.reference,
      type: d.produit.code,
      produitLabel: d.produit.label,
      famille: d.produit.famille,
      etat: d.etat,
      etatLabel: DOSSIER_ETAT_LABELS[d.etat],
      client: {
        fullName: d.client.fullName,
        phone: d.client.phone,
        commune: d.client.commune?.name ?? null,
        zone: d.client.zone?.name ?? null,
        activityAddress: d.client.activityAddress,
      },
      agent: d.agent?.displayName ?? null,
      visiteDate: d.visite.startedAt,
      montantSouhaite,
      devise,
      pieces: d.pieces.map((p) => p.kind),
      payload,
      avisIa,
      transitions: d.transitions.map((t) => ({
        from: t.fromEtat,
        to: t.toEtat,
        comment: t.comment,
        at: t.createdAt,
      })),
    };

    const recommandation = this.resumeExecutif.recommandationResume(avisIa);
    const rapportTexte = await this.buildAiResume(context, recommandation);
    return { rapportTexte, pronosticId: courant.pronostic.id };
  }

  private async buildAiResume(
    context: Record<string, unknown>,
    recommandation: string,
  ): Promise<string> {
    const fallback = this.buildFallbackResume(context, recommandation);
    if (!this.llm.isConfigured()) return fallback;

    try {
      const res = await this.llm.complete({
        system: [
          'Tu es un agent de crédit IMF en RDC. Rédige un résumé exécutif de descente terrain en français, professionnel, structuré en paragraphes : contexte client, activité/emploi, demande de crédit, analyse financière, points d’attention. 160 à 250 mots. Pas de markdown. Les données nominatives sont retirées : désigne le demandeur par « le client ».',
          'Le champ `avisIa` est l’avis du moteur et de l’IA sur ce dossier : le résumé doit le justifier et ne jamais le contredire. Cite uniquement les chiffres présents dans les données (montant, durée, mensualité, capacité, ratios de `avisIa.ratios`) ; n’en calcule ni n’en invente aucun. Distingue le montant sollicité par le client (`montantSouhaite`) du montant proposé (`avisIa.montantPropose`). Les points d’attention reprennent `avisIa.pointsVigilance`.',
          'N’écris PAS de recommandation ni de conclusion sur la décision : elle est ajoutée automatiquement à la fin, recopiée de l’avis IA.',
        ].join('\n'),
        user: `Analyse ce dossier et génère le résumé exécutif à valider par l'agent :
${JSON.stringify(redactPii(context), null, 2)}`,
      });
      return `${res.text.trim()}\n\n${recommandation}`;
    } catch {
      return fallback;
    }
  }

  private buildFallbackResume(
    context: Record<string, unknown>,
    recommandation: string,
  ): string {
    const client = (context.client ?? {}) as Record<string, unknown>;
    const payload = (context.payload ?? {}) as Record<string, any>;
    const avisIa = context.avisIa as { pointsVigilance?: string[] } | undefined;
    const montant = context.montantSouhaite;
    const devise = context.devise || '';
    const type = String(context.produitLabel || context.type || '');
    const famille = String(context.famille || '');
    const pieces = Array.isArray(context.pieces)
      ? (context.pieces as string[])
      : [];
    const visiteDate = context.visiteDate
      ? new Date(String(context.visiteDate)).toLocaleDateString('fr-FR')
      : '—';

    const lines = [
      `Résumé exécutif — dossier ${context.reference} (${type}).`,
      `Descente effectuée le ${visiteDate} pour le client ${client.fullName || '—'}, joignable au ${client.phone || '—'}, zone ${client.zone || '—'} / commune ${client.commune || '—'}.`,
      `Montant sollicité : ${montant != null ? `${devise} ${Number(montant).toLocaleString('fr-FR')}` : 'non précisé'}.`,
    ];

    if (famille === 'SALAIRE' || payload.societe != null) {
      lines.push(
        `Emploi : ${payload.societe || '—'}, fonction ${payload.fonctionService || '—'}, salaire net déclaré ${payload.salaireNet || '—'}, capacité mensuelle ${payload.capaciteMensuelle || '—'}. Motif : ${payload.motifCredit || '—'}.`,
      );
    } else if (payload.demandeur) {
      const dem = payload.demandeur ?? {};
      const biz = payload.business ?? {};
      const pret = payload.pret ?? {};
      lines.push(
        `Demandeur : ${[dem.prenom, dem.nom, dem.postNom].filter(Boolean).join(' ') || client.fullName || '—'}. Activité : ${biz.nomBusiness || '—'} (${biz.typeBusiness || '—'}, secteur ${biz.secteurBusiness || '—'}).`,
        `Prêt souhaité : ${pret.montantDesire != null ? `${pret.devise || ''} ${pret.montantDesire}` : '—'} sur ${pret.dureeMois || '—'} mois. But : ${pret.butInvestissement || '—'}.`,
      );
    } else {
      lines.push(
        `Client : ${[payload.prenom, payload.nom, payload.postNom].filter(Boolean).join(' ') || client.fullName || '—'}. Motif : ${payload.motifCredit || '—'}. Durée : ${payload.duree ?? '—'}.`,
      );
    }

    lines.push(
      `Pièces déjà présentes au dossier : ${pieces.length ? pieces.join(', ') : 'aucune'}.`,
      `Points d’attention : ${
        avisIa?.pointsVigilance?.length
          ? avisIa.pointsVigilance.join(' ; ')
          : `vérifier la cohérence des revenus/activité, la complétude documentaire et l’adresse d’activité déclarée (${client.activityAddress || '—'})`
      }.`,
      recommandation,
    );

    return lines.join('\n\n');
  }

  async saveChecklist(
    user: AuthUser,
    id: string,
    answers: ChecklistAnswers,
  ) {
    await this.ensureAgentTerrain(user, id);

    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: { visite: true, pieces: true, produit: true },
    });
    if (!d?.visite) throw new NotFoundException('Dossier introuvable');

    const existing = (d.visite.checklistJson as ChecklistAnswers | null) ?? {
      flags: { hasGarant: true },
      values: {},
    };
    const merged = mergeAgentChecklistAnswers(existing, answers);

    const uploadedKinds = new Set(d.pieces.map((p) => p.kind));
    const uploadItems = getApplicableChecklistItems(
      d.produit.famille,
      (d.payload ?? {}) as Record<string, any>,
      merged.flags ?? {},
      'ALL',
    ).filter((item) => item.input === 'upload');

    for (const item of uploadItems) {
      const val = merged.values?.[item.id];
      if (!getChecklistAc(val)) continue;
      const kind = item.kind ?? item.id;
      const hasPiece = uploadedKinds.has(kind);
      const hasAvis = Boolean((val?.note ?? '').trim());
      if (!hasPiece && !hasAvis) {
        throw new BadRequestException(
          `Impossible de valider AC sans pièce ni avis : ${item.label}`,
        );
      }
    }

    await this.prisma.visiteTerrain.update({
      where: { dossierId: id },
      data: { checklistJson: merged as Prisma.InputJsonValue },
    });
    return this.getOne(user, id);
  }

  async saveCf2(user: AuthUser, id: string, patch: Partial<Cf2Analyse>) {
    await this.ensureAgentTerrain(user, id);

    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: { visite: true, produit: true },
    });
    if (!d?.visite) throw new NotFoundException('Dossier introuvable');
    if (!usesAnalyseAgrPack(d.produit.code)) {
      throw new BadRequestException(
        'Analyse CF2 non applicable au produit DARE_DARE',
      );
    }

    const existing = normalizeCf2Analyse(d.visite.analyseCf2Json, {
      visiteStartedAt: d.visite.startedAt?.toISOString() ?? null,
    });
    const merged = mergeCf2Analyse(existing, patch);

    await this.prisma.visiteTerrain.update({
      where: { dossierId: id },
      data: {
        analyseCf2Json: merged as Prisma.InputJsonValue,
      },
    });
    return this.getOne(user, id);
  }

  /** Résumé exécutif AGR : seulement l'agent assigné, pendant la descente. */
  private async assertResumeModifiable(user: AuthUser, id: string) {
    await this.ensureAgentTerrain(user, id);
    const d = await this.prisma.dossier.findUnique({ where: { id }, select: { etat: true, produit: { select: { code: true } } } });
    if (!d) throw new NotFoundException('Dossier introuvable');
    if (!estProduitPilote(d.produit.code)) {
      throw new BadRequestException('Le résumé exécutif structuré concerne le crédit AGR');
    }
    if (d.etat !== DossierEtat.DESCENTE) {
      throw new BadRequestException(`Résumé non modifiable dans l'état ${d.etat}`);
    }
  }

  async saveResumeExecutif(
    user: AuthUser,
    id: string,
    body: { manuel?: Record<string, string>; sections?: Record<string, string> },
  ) {
    await this.assertResumeModifiable(user, id);
    await this.resumeExecutif.enregistrer(id, body);
    return this.getOne(user, id);
  }

  async signerResumeExecutif(user: AuthUser, id: string, nomSignataire: string) {
    await this.assertResumeModifiable(user, id);
    const agent = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    await this.resumeExecutif.signer(id, agent?.displayName ?? '', nomSignataire);
    return this.getOne(user, id);
  }

  /**
   * Crédit AGR : date de visite convenue par téléphone avec le client, puis ouverture
   * du terrain (AFFECTE → DESCENTE).
   */
  async fixerRendezVous(user: AuthUser, id: string, visiteAt: string) {
    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: { produit: { select: { code: true } } },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    this.assertAgentOwns(d, user);
    this.assertAgentPeutTravailler(d);
    if (!estProduitPilote(d.produit.code)) {
      throw new BadRequestException('Le rendez-vous de visite concerne le crédit AGR');
    }
    if (d.etat !== DossierEtat.AFFECTE) {
      throw new ConflictException('La visite est déjà fixée : le terrain est ouvert');
    }
    const erreur = controleRendezVous(visiteAt);
    if (erreur) throw new BadRequestException(erreur);
    const date = new Date(visiteAt);
    await this.prisma.dossier.update({ where: { id }, data: { rendezVousVisiteAt: date } });
    await this.audit.log({
      actorId: user.id,
      action: 'RENDEZ_VOUS_VISITE',
      entityType: 'DOSSIER',
      entityId: id,
      payload: { visiteAt: date.toISOString() },
    });
    await this.ensureAgentTerrain(user, id);
    return this.getOne(user, id);
  }

  /** Récupère (ou actualise) le relevé CBS des 3 derniers mois : AGR, agent assigné, avant envoi. */
  async recupererReleveCbs(user: AuthUser, id: string) {
    await this.assertResumeModifiable(user, id);
    const d = await this.prisma.dossier.findUnique({ where: { id }, select: { payload: true, visite: { select: { id: true } } } });
    if (!d?.visite) throw new BadRequestException('Commencez la visite terrain avant de récupérer le relevé');
    const numeroCompte = String(((d.payload ?? {}) as Record<string, any>).numeroCompte ?? '').trim();
    if (!numeroCompte) throw new BadRequestException('Numéro de compte absent du dossier');
    const releve = await this.banking.releve(numeroCompte);
    if (!releve) throw new NotFoundException('Relevé indisponible au core banking pour ce compte');
    await this.prisma.visiteTerrain.update({
      where: { dossierId: id },
      data: { releveCbsJson: releve as unknown as Prisma.InputJsonValue },
    });
    await this.audit.log({
      actorId: user.id,
      action: 'RELEVE_CBS_RECUPERE',
      entityType: 'DOSSIER',
      entityId: id,
      payload: { extraitLe: releve.extraitLe, mouvements: releve.mouvements.length },
    });
    return this.getOne(user, id);
  }

  async saveRapport(user: AuthUser, id: string, rapportTexte: string) {
    await this.ensureAgentTerrain(user, id);

    await this.prisma.visiteTerrain.update({
      where: { dossierId: id },
      data: { rapportTexte },
    });
    return this.getOne(user, id);
  }

  async savePayload(user: AuthUser, id: string, enrichmentRaw: unknown) {
    await this.ensureAgentTerrain(user, id);

    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: { produit: true },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    this.assertAgentOwns(d, user);
    if (d.agentValideAt) {
      throw new ForbiddenException(
        'Dossier déjà soumis — modification interdite',
      );
    }

    const existing = (d.payload ?? {}) as Record<string, any>;
    const famille = d.produit.famille as FamilleProduit;
    let enrichment: AgentSalaireEnrichment | AgentActiviteEnrichment;
    try {
      enrichment = parseAgentEnrichment(famille, enrichmentRaw, {
        etatCivil: existing.etatCivil,
      }).data;
    } catch (e) {
      if (e instanceof ZodError) {
        throw new BadRequestException({
          message: 'Enrichissement invalide',
          issues: e.issues,
        });
      }
      throw e;
    }

    const merged = mergeAgentEnrichmentIntoPayload(
      existing,
      famille,
      enrichment,
    );
    const fields = clientFieldsFromPayload(merged);

    await this.prisma.$transaction(async (tx) => {
      await tx.dossier.update({
        where: { id },
        data: { payload: merged as Prisma.InputJsonValue },
      });
      await tx.client.update({
        where: { id: d.clientId },
        data: {
          ...(fields.fullName ? { fullName: fields.fullName } : {}),
          ...(fields.phone ? { phone: fields.phone } : {}),
          activityAddress:
            famille === 'SALAIRE'
              ? String(merged.adresseSociete || fields.activityAddress || '')
              : String(
                  merged.business?.adresseBusiness ||
                    fields.activityAddress ||
                    '',
                ),
        },
      });
      await this.audit.log(
        {
          dossierId: id,
          actorId: user.id,
          action: 'AGENT_PAYLOAD_UPDATED',
          entityType: 'DOSSIER',
          entityId: id,
          payload: { famille },
        },
        tx,
      );
    });

    return this.getOne(user, id);
  }

  async uploadPiece(
    user: AuthUser,
    id: string,
    kind: string,
    file: { originalname: string; buffer: Buffer; mimetype?: string },
  ) {
    await this.ensureAgentTerrain(user, id);

    if (!kind?.trim()) {
      throw new BadRequestException('kind requis');
    }
    if (!file?.buffer?.length) {
      throw new BadRequestException('Fichier requis');
    }

    const piece = await this.documents.savePiece({
      dossierId: id,
      kind: kind.trim(),
      originalName: file.originalname || 'upload.bin',
      buffer: file.buffer,
      mimeType: file.mimetype,
    });

    await this.audit.log({
      dossierId: id,
      actorId: user.id,
      action: 'PIECE_UPLOADED',
      entityType: 'DOSSIER',
      entityId: id,
      payload: { kind: piece.kind, pieceId: piece.id },
    });

    return piece;
  }

  /** Dernier pronostic d'un dossier assigné à l'agent. */
  async getPronostic(user: AuthUser, id: string) {
    const d = await this.prisma.dossier.findUnique({
      where: { id },
      select: { agentId: true, etat: true },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    this.assertAgentOwns(d, user);
    // Rien du dossier avant la signature de l'acte d'engagement (même règle que getOne).
    if (d.etat === DossierEtat.ENGAGEMENT) return null;
    return this.scoring.latest(id);
  }

  /** Génère le pronostic (avis et montant IA) avant la soumission de l'agent. */
  async generatePronostic(user: AuthUser, id: string) {
    await this.ensureAgentTerrain(user, id);
    return this.scoring.generate(id, user.id);
  }

  async soumettre(
    user: AuthUser,
    id: string,
    decision: {
      recommandation: PronosticRecommandation;
      montantRetenu?: number;
      dureeRetenueMois?: number;
      commentaire?: string;
    },
  ) {
    await this.ensureAgentTerrain(user, id);

    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: { visite: true, pieces: true, produit: true },
    });
    if (!d?.visite) throw new NotFoundException('Dossier introuvable');
    if (d.etat !== DossierEtat.DESCENTE) {
      throw new BadRequestException(
        `Impossible de soumettre depuis l'état ${d.etat}`,
      );
    }

    const answers = (d.visite.checklistJson as ChecklistAnswers | null) ?? {
      flags: {},
      values: {},
    };
    const payload = (d.payload ?? {}) as Record<string, any>;
    const enrichCheck = validateAgentEnrichmentComplete(
      d.produit.famille as FamilleProduit,
      payload,
    );
    if (!enrichCheck.ok) {
      throw new BadRequestException(enrichCheck.message);
    }
    const uploadedKinds = new Set(d.pieces.map((p) => p.kind));
    const issues = validateAgentChecklist(
      d.produit.famille,
      payload,
      answers,
      uploadedKinds,
      d.visite.rapportTexte,
      {
        produitCode: d.produit.code,
        resume: (await this.resumeExecutif.etat(id))?.etat ?? null,
        releve: Boolean(normaliserReleve(d.visite.releveCbsJson)),
      },
    );
    if (issues.length) {
      throw new BadRequestException({
        message: 'Checklist incomplète',
        issues,
      });
    }

    // L'agent valide le montant proposé par l'IA, sur des données à jour.
    const courant = await this.scoring.latestWithFreshness(id);
    if (!courant) {
      throw new BadRequestException(
        'Générez le pronostic et validez le montant proposé avant de soumettre',
      );
    }
    if (!courant.aJour) {
      throw new ConflictException(
        'Les données du dossier ont changé depuis le pronostic : régénérez-le avant de soumettre',
      );
    }
    const pronostic = courant.pronostic;
    const montantRetenu =
      decision.recommandation === 'REFUS' ? null : (decision.montantRetenu ?? null);
    if (decision.recommandation !== 'REFUS' && montantRetenu == null) {
      throw new BadRequestException('Montant retenu requis');
    }
    const commentaire = decision.commentaire?.trim() || null;
    const accordAvecIa = !decisionDiverge(pronostic.avis as unknown as PronosticAvis, {
      recommandation: decision.recommandation,
      montantRetenu,
    });
    if (!accordAvecIa && !commentaire) {
      throw new BadRequestException(
        'Commentaire obligatoire : la décision s’écarte de l’avis IA',
      );
    }

    const now = new Date();
    const chain: Array<{ to: DossierEtat; comment: string }> = [
      { to: DossierEtat.RAPPORT_AGENT, comment: 'Rapport agent soumis' },
      { to: DossierEtat.SCORING, comment: 'Pronostic IA validé par l’agent' },
      { to: DossierEtat.ANALYSTE, comment: 'Transmission à l’analyse' },
    ];

    await this.prisma.$transaction(async (tx) => {
      await tx.visiteTerrain.update({
        where: { dossierId: id },
        data: { completedAt: now },
      });
      await tx.dossier.update({ where: { id }, data: { agentValideAt: now } });
      const decisionHumaine = await tx.decisionHumaine.create({
        data: {
          dossierId: id,
          pronosticId: pronostic.id,
          actorId: user.id,
          role: user.role,
          etape: 'AGENT',
          recommandation: decision.recommandation,
          montantRetenu,
          dureeRetenueMois: decision.dureeRetenueMois ?? null,
          accordAvecIa,
          commentaire,
        },
      });
      await this.audit.log(
        {
          dossierId: id,
          actorId: user.id,
          action: 'PRONOSTIC_VALIDE_AGENT',
          entityType: 'DOSSIER',
          entityId: id,
          payload: {
            pronosticId: pronostic.id,
            decisionId: decisionHumaine.id,
            recommandation: decision.recommandation,
            montantSuggere: pronostic.montantSuggere,
            montantRetenu,
            accordAvecIa,
          },
        },
        tx,
      );
      let etat: DossierEtat = d.etat;
      for (const step of chain) {
        await this.workflow.transitionTx(
          tx,
          user,
          { ...d, etat, agentValideAt: now },
          step.to,
          { comment: step.comment },
        );
        etat = step.to;
      }
    });

    return this.prisma.dossier.findUnique({
      where: { id },
      include: {
        client: { include: { zone: true, commune: true } },
        agent: { select: { id: true, displayName: true, email: true } },
        pieces: true,
        visite: true,
        transitions: { orderBy: { createdAt: 'asc' } },
      },
    });
  }
}
