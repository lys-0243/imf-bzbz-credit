import { Logger } from '@nestjs/common';
import { resolve } from 'node:path';
import { isProduction } from '../../../config';
import type { FileStorage } from './file-storage';
import { LocalFileStorage } from './local-file-storage';
import { S3FileStorage } from './s3-file-storage';

/**
 * `STORAGE_DRIVER` : `local` (défaut) ou `s3`.
 *
 * `local` — `STORAGE_LOCAL_DIR` : dossier racine, chemin absolu hors du dossier de l'appli.
 * Obligatoire en production ; en dev, défaut `./uploads` du répertoire courant.
 *
 * `s3` (Cloudflare R2, Neon, Spaces, MinIO) — `STORAGE_S3_ENDPOINT`, `STORAGE_S3_BUCKET`,
 * `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` ; `STORAGE_S3_REGION`
 * (défaut `auto`) ; `STORAGE_S3_FORCE_PATH_STYLE` (défaut activé, `0` pour désactiver).
 */
export function createFileStorage(): FileStorage {
  const driver = (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase();
  const logger = new Logger('FileStorage');

  switch (driver) {
    case 'local': {
      const dir = process.env.STORAGE_LOCAL_DIR?.trim();
      if (isProduction && !dir) {
        throw new Error(
          'STORAGE_LOCAL_DIR requis en production (ex. /var/lib/imf/uploads)',
        );
      }
      const root = resolve(dir || resolve(process.cwd(), 'uploads'));
      logger.log(`Stockage local des pièces : ${root}`);
      return new LocalFileStorage(root);
    }
    case 's3': {
      const required = (name: string) => {
        const value = process.env[name]?.trim();
        if (!value) throw new Error(`${name} requis avec STORAGE_DRIVER=s3`);
        return value;
      };
      const config = {
        endpoint: required('STORAGE_S3_ENDPOINT'),
        bucket: required('STORAGE_S3_BUCKET'),
        region: process.env.STORAGE_S3_REGION?.trim() || 'auto',
        accessKeyId: required('STORAGE_S3_ACCESS_KEY_ID'),
        secretAccessKey: required('STORAGE_S3_SECRET_ACCESS_KEY'),
        forcePathStyle: process.env.STORAGE_S3_FORCE_PATH_STYLE?.trim() !== '0',
      };
      logger.log(`Stockage S3 des pièces : bucket ${config.bucket} sur ${config.endpoint}`);
      return new S3FileStorage(config);
    }
    default:
      throw new Error(`STORAGE_DRIVER inconnu : "${driver}" (valeurs : local, s3)`);
  }
}
