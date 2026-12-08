import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import type { FileStorage } from './file-storage';

export type S3FileStorageConfig = {
  /** Ex. R2 : https://<account_id>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  /** R2 : `auto`. */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** `true` : https://endpoint/bucket/clé (R2, MinIO). */
  forcePathStyle: boolean;
};

/**
 * Pièces stockées dans un bucket compatible S3 (Cloudflare R2, Neon, DigitalOcean Spaces, MinIO).
 * Le bucket reste privé : l'API lit l'objet et le renvoie elle-même, après ses contrôles d'accès.
 */
export class S3FileStorage implements FileStorage {
  readonly driver = 's3';
  private readonly client: S3Client;

  constructor(
    readonly config: S3FileStorageConfig,
    client?: S3Client,
  ) {
    this.client =
      client ??
      new S3Client({
        endpoint: config.endpoint,
        region: config.region,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
        // Sommes de contrôle seulement quand l'opération l'exige : compatibilité R2 / MinIO.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });
  }

  /** Même règle que le stockage local : clé relative, sans remontée de dossier. */
  private keyOf(key: string): string {
    const parts = key.split('/');
    if (
      !key ||
      key.startsWith('/') ||
      key.includes('\\') ||
      parts.some((p) => p === '' || p === '.' || p === '..')
    ) {
      throw new BadRequestException('Clé de stockage invalide');
    }
    return key;
  }

  async put(key: string, body: Buffer, contentType?: string): Promise<{ bytes: number }> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: this.keyOf(key),
        Body: body,
        ContentLength: body.length,
        ContentType: contentType || 'application/octet-stream',
      }),
    );
    return { bytes: body.length };
  }

  async get(key: string): Promise<{ stream: Readable; bytes: number }> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: this.keyOf(key) }),
      );
      if (!(res.Body instanceof Readable)) {
        throw new Error('Réponse S3 sans flux lisible');
      }
      return { stream: res.Body, bytes: res.ContentLength ?? 0 };
    } catch (err) {
      if (isNotFound(err)) {
        throw new NotFoundException('Fichier introuvable dans le stockage');
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.config.bucket, Key: this.keyOf(key) }),
      );
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
  }
}

function isNotFound(err: unknown): boolean {
  if (err instanceof S3ServiceException) {
    return (
      err.name === 'NoSuchKey' ||
      err.name === 'NotFound' ||
      err.$metadata?.httpStatusCode === 404
    );
  }
  return false;
}
