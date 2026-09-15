import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

type R2Config = {
  client: S3Client;
  bucketName: string;
};

let cachedConfig: R2Config | null = null;

function getR2Config(): R2Config {
  if (cachedConfig) return cachedConfig;

  const accountId = requiredEnv("R2_ACCOUNT_ID");
  const accessKeyId = requiredEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = requiredEnv("R2_SECRET_ACCESS_KEY");
  const bucketName = requiredEnv("R2_BUCKET_NAME");
  const endpoint =
    process.env.R2_ENDPOINT?.trim() || `https://${accountId}.r2.cloudflarestorage.com`;

  cachedConfig = {
    bucketName,
    client: new S3Client({
      region: "auto",
      endpoint,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    }),
  };

  return cachedConfig;
}

export async function createR2SignedUploadUrl(
  key: string,
  contentType?: string | null,
  expiresInSec = 15 * 60,
): Promise<string> {
  const { client, bucketName } = getR2Config();
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: contentType || "application/octet-stream",
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSec });
}

export async function createR2SignedDownloadUrl(
  key: string,
  expiresInSec = 10 * 60,
  downloadFileName?: string,
): Promise<string> {
  const { client, bucketName } = getR2Config();
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
    ResponseContentDisposition: downloadFileName
      ? `attachment; filename*=UTF-8''${encodeURIComponent(downloadFileName)}`
      : undefined,
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSec });
}

export async function getR2ObjectInfo(
  key: string,
): Promise<{ size: number | null; contentType: string | null }> {
  const { client, bucketName } = getR2Config();
  const response = await client.send(
    new HeadObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );

  return {
    size: response.ContentLength == null ? null : Number(response.ContentLength),
    contentType: response.ContentType ?? null,
  };
}

export async function getR2StorageUsage(): Promise<{ usedBytes: number; objectCount: number }> {
  const { client, bucketName } = getR2Config();
  let continuationToken: string | undefined;
  let usedBytes = 0;
  let objectCount = 0;

  do {
    const response = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        ContinuationToken: continuationToken,
        MaxKeys: 1000,
      }),
    );

    for (const object of response.Contents ?? []) {
      usedBytes += Number(object.Size ?? 0);
      objectCount += 1;
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return { usedBytes, objectCount };
}

export async function putR2Object(
  key: string,
  data: Buffer | Uint8Array,
  contentType?: string,
): Promise<void> {
  const { client, bucketName } = getR2Config();
  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: data,
      ContentType: contentType || "application/octet-stream",
    }),
  );
}

export async function readR2Object(key: string): Promise<Buffer> {
  const { client, bucketName } = getR2Config();
  const response = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );

  if (!response.Body) {
    throw new Error("R2 object body is empty");
  }

  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteR2Objects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;

  const { client, bucketName } = getR2Config();

  for (let index = 0; index < keys.length; index += 1000) {
    const chunk = keys.slice(index, index + 1000);

    await client.send(
      new DeleteObjectsCommand({
        Bucket: bucketName,
        Delete: {
          Quiet: true,
          Objects: chunk.map((Key) => ({ Key })),
        },
      }),
    );
  }
}
