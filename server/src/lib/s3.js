import crypto from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env, isUploadConfigured } from '../config/env.js';
import { AppError } from './AppError.js';

const EXTENSION_BY_CONTENT_TYPE = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const URL_TTL_SECONDS = 300;

let client = null;

function s3Client() {
  if (!client) {
    client = new S3Client({ region: env.S3_REGION });
  }
  return client;
}

export async function createUploadUrl({ restaurantId, purpose, contentType, contentLength }) {
  if (!isUploadConfigured) {
    throw new AppError(503, 'UPLOADS_NOT_CONFIGURED', 'Object storage is not configured');
  }

  const extension = EXTENSION_BY_CONTENT_TYPE.get(contentType);
  if (!extension) {
    throw new AppError(400, 'UNSUPPORTED_CONTENT_TYPE', 'Only JPEG, PNG and WebP are accepted');
  }

  if (contentLength > MAX_UPLOAD_BYTES) {
    throw new AppError(413, 'UPLOAD_TOO_LARGE', `Uploads are limited to ${MAX_UPLOAD_BYTES} bytes`);
  }

  const key = `${purpose}/${restaurantId}/${crypto.randomUUID()}.${extension}`;

  const url = await getSignedUrl(
    s3Client(),
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    }),
    { expiresIn: URL_TTL_SECONDS },
  );

  return { url, key, expiresInSeconds: URL_TTL_SECONDS };
}
