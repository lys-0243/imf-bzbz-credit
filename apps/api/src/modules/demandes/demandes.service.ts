import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DossierEtat, Prisma, Role } from '@prisma/client';
import {
  clientFieldsFromPayload,
  dernierPretDuHistorique,
  parseReceptionPayloadAgainstProduit,
  normaliserTelephoneRdc,
} from '@imf/shared';
import { ZodError } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BankingService } from '../banking/banking.service';
import { DocumentsService } from '../documents/documents.service';

type AuthUser = {
  id: string;
  role: Role;
  zoneId?: string | null;
};

type UploadFile = {
  kind: string;
  originalname: string;
  buffer: Buffer;
  mimetype?: string;
};

const DOSSIER_INCLUDE = {
  client: { include: { zone: true, commune: true } },
  agent: { select: { id: true, displayName: true, email: true } },
  produit: true,
  transitions: true,
} as const;

@Injectable()
export class DemandesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly documents: DocumentsService,
    private readonly banking: BankingService,
  ) {}

  /**
   * Réception : une demande n’est recevable que pour un compte existant au core banking.
   * Le contrôle est refait côté serveur (le lookup envoyé par le client n’est pas fiable)
   * et l’instantané stocké dans le payload est celui du serveur.
   */
  private async verifierCompteCbs(numeroCompte: string, produitCode: string, exiger = true) {
    const res = await this.banking.lookup(numeroCompte, produitCode);
    if (!res.found && exiger) {
      throw new BadRequestException(
        'Compte introuvable dans le core banking : la demande ne peut pas être enregistrée.',
      );
    }
    return {
      found: res.found,
      creditEnCours: res.creditEnCours,
      score: res.score,
      historiqueCount: res.historique.length,
      // Dernier crédit connu : prérempli (non modifiable) dans la CF1 de l'agent.
      dernierPret: dernierPretDuHistorique(res.historique),
      // Numéro connu du CBS : la fiche signale un numéro modifié à la réception.
      telephoneCbs: res.kyc?.telephone ?? null,
      checkedAt: new Date().toISOString(),
    };
  }

  /**
   * Instantané core banking figé dans le dossier. Réception : compte obligatoire.
   * Autres rôles : facultatif (indisponibilité du CBS → pas d'instantané, saisie libre en CF1).
   */
  /**
   * Réception : le numéro doit être confirmé avec le client (case obligatoire) et au
   * format RDC ; il est enregistré normalisé (+243 suivi de 9 chiffres).
   */
  private controlerTelephone(user: AuthUser, payload: Record<string, any>) {
    if (user.role !== Role.RECEPTION) return;
    if (payload.telephoneConfirme !== true) {
      throw new BadRequestException(
        'Confirmez le numéro de téléphone avec le client (cochez la case ; mettez l’application à jour si elle n’apparaît pas)',
      );
    }
    const tel = normaliserTelephoneRdc(payload.telephone);
    if (!tel) throw new BadRequestException('Numéro de téléphone invalide : format +243 suivi de 9 chiffres');
    payload.telephone = tel;
  }

  private async instantaneCbs(user: AuthUser, payload: Record<string, any>, produitCode: string) {
    if (user.role === Role.RECEPTION) return this.verifierCompteCbs(payload.numeroCompte, produitCode);
    if (!String(payload.numeroCompte ?? '').trim()) return undefined;
    try {
      return await this.verifierCompteCbs(payload.numeroCompte, produitCode, false);
    } catch {
      return undefined;
    }
  }

  async listZones() {
    return this.prisma.zone.findMany({ orderBy: { code: 'asc' } });
  }

  async listCommunes() {
    return this.prisma.commune.findMany({
      orderBy: { name: 'asc' },
      include: { zone: { select: { id: true, code: true, name: true } } },
    });
  }

  async listProduitsActifs() {
    return this.prisma.produitCredit.findMany({
      where: { actif: true },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  private async resolveCommune(communeId: string) {
    const commune = await this.prisma.commune.findUnique({
      where: { id: communeId },
      include: { zone: true },
    });
    if (!commune) throw new BadRequestException('Commune invalide');
    return commune;
  }

  private async resolveProduitActif(produitId: string) {
    const produit = await this.prisma.produitCredit.findUnique({
      where: { id: produitId },
    });
    if (!produit) throw new BadRequestException('Produit invalide');
    if (!produit.actif) {
      throw new BadRequestException('Produit désactivé');
    }
    return produit;
  }

  private nextReference(refPrefix: string) {
    const prefix = (refPrefix || 'CRD').toUpperCase().slice(0, 6);
    const stamp = Date.now().toString(36).toUpperCase();
    const rand = Math.floor(Math.random() * 1000)
      .toString()
      .padStart(3, '0');
    return `${prefix}-${stamp}-${rand}`;
  }

  private validatePayload(
    payload: unknown,
    produit: {
      montantMin: number;
      montantMax: number;
      dureeMin: number;
      dureeMax: number;
      dureeUnite: 'MOIS' | 'SEMAINES';
    },
  ) {
    try {
      return parseReceptionPayloadAgainstProduit(payload, produit) as Record<
        string,
        any
      >;
    } catch (e) {
      if (e instanceof ZodError) {
        throw new BadRequestException({
          message: 'Payload invalide',
          issues: e.issues,
        });
      }
      throw e;
    }
  }

  async create(
    user: AuthUser,
    produitId: string,
    payloadRaw: unknown,
    files: UploadFile[] = [],
  ) {
    if (user.role === Role.RECEPTION && !files.length) {
      throw new BadRequestException(
        "Scan de la pièce d'identité requis à la création",
      );
    }

    const produit = await this.resolveProduitActif(produitId);
    const payload = this.validatePayload(payloadRaw, produit);
    this.controlerTelephone(user, payload);
    payload.bankingLookup = await this.instantaneCbs(user, payload, produit.code);
    const fields = clientFieldsFromPayload(payload);
    const commune = await this.resolveCommune(fields.communeId);
    const zoneId = commune.zoneId;

    const reference = this.nextReference(produit.refPrefix);

    const dossier = await this.prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: {
          fullName: fields.fullName,
          phone: fields.phone,
          activityAddress: fields.activityAddress,
          zoneId,
          communeId: commune.id,
        },
      });
      const created = await tx.dossier.create({
        data: {
          reference,
          produitId: produit.id,
          etat: DossierEtat.EN_ATTENTE_ATTRIBUTION_AGENT,
          payload: payload as Prisma.InputJsonValue,
          clientId: client.id,
          createdById: user.id,
          agentId: null,
        },
        include: {
          client: true,
          agent: { select: { id: true, displayName: true, email: true } },
          produit: true,
          transitions: true,
        },
      });
      await tx.transition.create({
        data: {
          dossierId: created.id,
          fromEtat: DossierEtat.ENREGISTRE,
          toEtat: DossierEtat.EN_ATTENTE_ATTRIBUTION_AGENT,
          comment: `Envoyé au responsable crédit (${commune.name})`,
          actorId: user.id,
        },
      });
      await this.audit.log(
        {
          dossierId: created.id,
          actorId: user.id,
          action: 'DOSSIER_CREATED',
          entityType: 'DOSSIER',
          entityId: created.id,
          payload: {
            reference,
            produitId: produit.id,
            produitCode: produit.code,
            communeId: commune.id,
          },
        },
        tx,
      );
      return created;
    });

    for (const f of files) {
      const piece = await this.documents.savePiece({
        dossierId: dossier.id,
        kind: f.kind.trim() || 'piece_identite',
        originalName: f.originalname || 'upload.bin',
        buffer: f.buffer,
        mimeType: f.mimetype,
      });
      await this.audit.log({
        dossierId: dossier.id,
        actorId: user.id,
        action: 'PIECE_UPLOADED',
        entityType: 'DOSSIER',
        entityId: dossier.id,
        payload: { kind: piece.kind, pieceId: piece.id, at: 'create' },
      });
    }

    const cree = await this.charger(dossier.id);
    return { ...cree, editable: cree.agentValideAt == null };
  }

  /**
   * Réception : seulement les dossiers qu'elle a créés. Agent : seulement ceux
   * qui lui sont affectés, et rien avant la signature de l'acte d'engagement
   * (même règle que DocumentsService.assertCanAccessDossier).
   */
  private assertPeutAcceder(
    user: AuthUser,
    dossier: { createdById: string | null; agentId: string | null; etat: DossierEtat },
  ) {
    if (user.role === Role.RECEPTION && dossier.createdById !== user.id) {
      throw new ForbiddenException('Dossier non créé par cet utilisateur');
    }
    if (user.role === Role.AGENT) {
      if (dossier.agentId !== user.id) {
        throw new ForbiddenException('Dossier non assigné à cet agent');
      }
      if (dossier.etat === DossierEtat.ENGAGEMENT) {
        throw new ForbiddenException('Acte d’engagement à signer');
      }
    }
  }

  /** Filtre de liste équivalent à assertPeutAcceder. */
  private filtreVisibilite(user: AuthUser): Prisma.DossierWhereInput {
    if (user.role === Role.RECEPTION) return { createdById: user.id };
    if (user.role === Role.AGENT) {
      return { agentId: user.id, etat: { not: DossierEtat.ENGAGEMENT } };
    }
    return {};
  }

  async search(user: AuthUser, q?: string) {
    const term = (q || '').trim();
    const termFilter: Prisma.DossierWhereInput | undefined = term
      ? {
          OR: [
            { reference: { contains: term, mode: 'insensitive' } },
            { client: { fullName: { contains: term, mode: 'insensitive' } } },
            { client: { phone: { contains: term, mode: 'insensitive' } } },
            { produit: { label: { contains: term, mode: 'insensitive' } } },
            { produit: { code: { contains: term, mode: 'insensitive' } } },
          ],
        }
      : undefined;
    const where: Prisma.DossierWhereInput = {
      AND: [this.filtreVisibilite(user), ...(termFilter ? [termFilter] : [])],
    };
    const rows = await this.prisma.dossier.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        client: { include: { zone: true, commune: true } },
        agent: { select: { id: true, displayName: true, email: true } },
        produit: true,
      },
    });
    return rows.map((d) => ({
      ...d,
      editable: d.agentValideAt == null,
    }));
  }

  async findOne(user: AuthUser, id: string) {
    const d = await this.charger(id);
    this.assertPeutAcceder(user, d);
    return { ...d, editable: d.agentValideAt == null };
  }

  /** Lecture sans contrôle d'accès : réservée au retour de `create` (le créateur vient de l'écrire). */
  private async charger(id: string) {
    const d = await this.prisma.dossier.findUnique({
      where: { id },
      include: {
        ...DOSSIER_INCLUDE,
        transitions: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!d) throw new NotFoundException('Dossier introuvable');
    return d;
  }

  async update(user: AuthUser, id: string, payloadRaw: unknown) {
    const existing = await this.prisma.dossier.findUnique({
      where: { id },
      include: { produit: true },
    });
    if (!existing) throw new NotFoundException('Dossier introuvable');
    this.assertPeutAcceder(user, existing);
    if (existing.agentValideAt != null) {
      throw new ForbiddenException(
        "Dossier déjà validé par l'agent — modification interdite",
      );
    }
    const payload = this.validatePayload(payloadRaw, existing.produit);
    this.controlerTelephone(user, payload);
    payload.bankingLookup = await this.instantaneCbs(user, payload, existing.produit.code);
    const fields = clientFieldsFromPayload(payload);
    const commune = await this.resolveCommune(fields.communeId);

    await this.prisma.$transaction(async (tx) => {
      await tx.client.update({
        where: { id: existing.clientId },
        data: {
          fullName: fields.fullName,
          phone: fields.phone,
          activityAddress: fields.activityAddress,
          zoneId: commune.zoneId,
          communeId: commune.id,
        },
      });
      await tx.dossier.update({
        where: { id },
        data: { payload: payload as Prisma.InputJsonValue },
      });
      await this.audit.log(
        {
          dossierId: id,
          actorId: user.id,
          action: 'DOSSIER_UPDATED',
          entityType: 'DOSSIER',
          entityId: id,
          payload: { reference: existing.reference },
        },
        tx,
      );
    });
    return this.findOne(user, id);
  }

  async timeline(user: AuthUser, id: string) {
    const d = await this.prisma.dossier.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('Dossier introuvable');
    this.assertPeutAcceder(user, d);
    return this.prisma.transition.findMany({
      where: { dossierId: id },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Alertes : changements d'étape des dossiers de l'utilisateur (réception :
   * ceux qu'il a créés ; agent : ceux qui lui sont affectés) faits par
   * d'autres, sur les 30 derniers jours. Le « lu / non lu » est géré par l'app.
   */
  async alertes(user: AuthUser) {
    const depuis = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dossierFilter: Prisma.DossierWhereInput =
      user.role === Role.RECEPTION
        ? { createdById: user.id }
        : { agentId: user.id };
    const rows = await this.prisma.transition.findMany({
      where: {
        actorId: { not: user.id },
        createdAt: { gte: depuis },
        dossier: dossierFilter,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        dossier: {
          select: {
            id: true,
            reference: true,
            etat: true,
            client: { select: { fullName: true } },
          },
        },
      },
    });
    const actorIds = [...new Set(rows.map((t) => t.actorId))];
    const actors = await this.prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, displayName: true, role: true },
    });
    const byId = new Map(actors.map((a) => [a.id, a]));
    return rows.map((t) => ({
      id: t.id,
      createdAt: t.createdAt,
      fromEtat: t.fromEtat,
      toEtat: t.toEtat,
      comment: t.comment,
      dossier: {
        id: t.dossier.id,
        reference: t.dossier.reference,
        etat: t.dossier.etat,
        clientName: t.dossier.client.fullName,
      },
      actor: byId.get(t.actorId) ?? null,
    }));
  }
}
