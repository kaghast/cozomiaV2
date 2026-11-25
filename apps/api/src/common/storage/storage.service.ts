import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { type Readable } from 'node:stream';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { API_PREFIX_PATH } from './paths.js';

/**
 * Object storage abstraction. Keys under `public/` are world-readable (CMS media);
 * everything else is private and must be served through a permission-checked endpoint.
 * Drivers: `local` (disk; single host with a persistent volume) and `s3` (any S3-compatible).
 */
export interface StoredObject {
  body: Readable;
  contentType?: string;
  size?: number;
}

const KEY_PATTERN = /^(public|private)\/[a-z0-9/_.-]+$/;

@Injectable()
export class StorageService {
  private readonly s3: S3Client | null;
  private readonly localRoot: string;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.localRoot = resolve(config.STORAGE_LOCAL_DIR);
    this.s3 =
      config.STORAGE_DRIVER === 's3'
        ? new S3Client({
            region: config.S3_REGION,
            endpoint: config.S3_ENDPOINT,
            forcePathStyle: config.S3_FORCE_PATH_STYLE,
            credentials: { accessKeyId: config.S3_ACCESS_KEY_ID!, secretAccessKey: config.S3_SECRET_ACCESS_KEY! },
          })
        : null;
  }

  get driver() {
    return this.config.STORAGE_DRIVER;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    this.assertKey(key);
    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.config.S3_BUCKET,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: key.startsWith('public/') ? 'public, max-age=31536000, immutable' : 'private, no-store',
        }),
      );
      return;
    }
    const path = this.localPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async get(key: string): Promise<StoredObject | null> {
    this.assertKey(key);
    if (this.s3) {
      try {
        const res = await this.s3.send(new GetObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key }));
        return { body: res.Body as Readable, contentType: res.ContentType, size: res.ContentLength };
      } catch (err) {
        if ((err as { name?: string }).name === 'NoSuchKey') return null;
        throw err;
      }
    }
    const path = this.localPath(key);
    try {
      const s = await stat(path);
      return { body: createReadStream(path), size: s.size };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    this.assertKey(key);
    if (this.s3) {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key }));
      return;
    }
    await rm(this.localPath(key), { force: true });
  }

  /** Absolute URL for a public object. */
  publicUrl(key: string): string {
    if (!key.startsWith('public/')) throw new Error('Only public/ keys have public URLs');
    if (this.s3) return `${this.config.S3_PUBLIC_BASE_URL!.replace(/\/$/, '')}/${key}`;
    return `${this.config.API_PUBLIC_URL.replace(/\/$/, '')}/${API_PREFIX_PATH}/media/files/${key.slice('public/'.length)}`;
  }

  private assertKey(key: string) {
    if (!KEY_PATTERN.test(key) || key.includes('..')) throw new Error(`Invalid storage key: ${key}`);
  }

  /** Resolves inside the storage root only (defence in depth against path traversal). */
  private localPath(key: string): string {
    const path = resolve(this.localRoot, ...key.split('/'));
    if (!path.startsWith(this.localRoot + sep)) throw new Error('Path escapes storage root');
    return path;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
