import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DossierEtat, Role } from '@prisma/client';
import {
  genererActeEngagementHtml,
  montantSouhaiteFromPayload,
  nomSignatureCorrespond,
  versionTexteActe,
  type ParametresImf,
} from '@imf/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ParametresService } from '../parametres/parametres.service';
import { WorkflowService } from '../workflow/workflow.service';

type AuthUser = { id: string; role: Role };

const INCLUDE = {
  client: { select: { fullName: true } },
  produit: { select: { label: true } },
  agent: { select: { displayName: true } },
  transitions: {
    // Dernière attribution : vers ENGAGEMENT, ou vers AFFECTE pour les dossiers attribués avant l'acte.
    where: { toEtat: { in: [DossierEtat.ENGAGEMENT, DossierEtat.AFFECTE] } },
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: { createdAt: true, actorId: true },
  },
};

/**
 * Acte d'engagement : l'agent signe pour chaque dossier attribué avant tout travail.
 * Il ne peut pas refuser ; seul le RC peut lui retirer le dossier.
 */
@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workflow: WorkflowService,
    private readonly audit: AuditService,
    private readonly parametres: ParametresService,
  ) {}

  private async charger(user: AuthUser, id: string) {
    if (user.role !== Role.AGENT) throw new ForbiddenException('Rôle agent requis');
    const d = await this.prisma.dossier.findUnique({ where: { id }, include: INCLUDE });
    if (!d) throw new NotFoundException('Dossier introuvable');
    if (d.agentId !== user.id) throw new ForbiddenException('Dossier non assigné à cet agent');
    return d;
  }

  private async html(d: Awaited<ReturnType<EngagementService['charger']>>, params: ParametresImf, signeLe: Date | null) {
    const m = montantSouhaiteFromPayload((d.payload ?? {}) as Record<string, any>);
    const attribution = d.transitions[0];
    const rc = attribution
      ? await this.prisma.user.findUnique({ where: { id: attribution.actorId }, select: { displayName: true } })
      : null;
    return genererActeEngagementHtml(
      {
        reference: d.reference,
        clientNom: d.client.fullName,
        produitLabel: d.produit.label,
        montant: m.montantSouhaite ?? null,
        devise: m.devise ?? 'USD',
        agentNom: d.agent?.displayName ?? '',
        rcNom: rc?.displayName ?? null,
        attribueLe: attribution?.createdAt.toISOString() ?? null,
        signeLe: signeLe?.toISOString() ?? null,
      },
      params,
    );
  }

  /** Nom complet du compte de l'agent : la signature attendue. */
  private async nomAgent(user: AuthUser): Promise<string> {
    const compte = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    return compte?.displayName ?? '';
  }

  /** Projet d'acte à signer, ou acte déjà signé par cet agent. */
  async lire(user: AuthUser, id: string) {
    const d = await this.charger(user, id);
    const nomAttendu = await this.nomAgent(user);
    const acte = await this.prisma.acteEngagement.findFirst({
      where: { dossierId: id, agentId: user.id, retireAt: null },
      orderBy: { signeAt: 'desc' },
    });
    if (acte) {
      return { etat: d.etat, aSigner: false, html: acte.contenuHtml, acte: { signeAt: acte.signeAt.toISOString() }, nomAttendu };
    }
    return {
      etat: d.etat,
      aSigner: d.etat === DossierEtat.ENGAGEMENT,
      html: await this.html(d, await this.parametres.get(), null),
      acte: null,
      nomAttendu,
    };
  }

  async signer(
    user: AuthUser,
    id: string,
    input: { nomSignataire: string; luEtApprouve: boolean },
    meta: { ip?: string | null; userAgent?: string | null },
  ) {
    const d = await this.charger(user, id);
    if (d.etat !== DossierEtat.ENGAGEMENT) throw new ConflictException('Acte d’engagement déjà signé');
    if (input.luEtApprouve !== true) throw new BadRequestException('Cochez « Lu et approuvé » pour signer');
    const nomAttendu = await this.nomAgent(user);
    if (!nomSignatureCorrespond(input.nomSignataire ?? '', nomAttendu)) {
      throw new ForbiddenException(`Le nom saisi ne correspond pas à votre nom : ${nomAttendu}`);
    }

    const params = await this.parametres.get();
    const now = new Date();
    const contenuHtml = await this.html(d, params, now);
    const versionTexte = versionTexteActe(params);

    await this.prisma.$transaction(async (tx) => {
      // Garde contre la double signature (double clic, deux onglets).
      const verrou = await tx.dossier.updateMany({
        where: { id, etat: DossierEtat.ENGAGEMENT, agentId: user.id },
        data: { updatedAt: now },
      });
      if (verrou.count !== 1) throw new ConflictException('Acte d’engagement déjà signé');
      const acte = await tx.acteEngagement.create({
        data: {
          dossierId: id,
          agentId: user.id,
          contenuHtml,
          versionTexte,
          nomSignataire: input.nomSignataire.trim().slice(0, 200),
          signeAt: now,
          ip: meta.ip?.slice(0, 100) ?? null,
          userAgent: meta.userAgent?.slice(0, 300) ?? null,
        },
      });
      await this.workflow.transitionTx(tx, user, d, DossierEtat.AFFECTE, { comment: 'Acte d’engagement signé' });
      await this.audit.log(
        {
          dossierId: id,
          actorId: user.id,
          action: 'ACTE_ENGAGEMENT_SIGNE',
          entityType: 'DOSSIER',
          entityId: id,
          payload: { acteId: acte.id, versionTexte },
        },
        tx,
      );
    });
    return { etat: DossierEtat.AFFECTE };
  }
}
