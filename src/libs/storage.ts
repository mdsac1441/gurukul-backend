import { S3Client } from "bun";

export const IMAGE_MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;

export type ImageMimeType = keyof typeof IMAGE_MIME_EXTENSIONS;
export const IMAGE_MIME_TYPES = Object.keys(
  IMAGE_MIME_EXTENSIONS
) as ImageMimeType[];

export const IMAGE_UPLOAD_FOLDERS = [
  "banners",
  "thumbnails",
  "avatars",
  "icons",
  "misc",
] as const;

export type ImageUploadFolder = (typeof IMAGE_UPLOAD_FOLDERS)[number];

const DEFAULT_MAX_IMAGE_MB = 10;
const UPLOAD_PART_SIZE = 5 * 1024 * 1024;
const SIGNATURE_BYTES = 16;

const asciiAt = (bytes: Uint8Array, start: number, text: string): boolean => {
  if (bytes.length < start + text.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[start + index] !== text.charCodeAt(index)) return false;
  }
  return true;
};

const matchesImageSignature = (
  bytes: Uint8Array,
  contentType: ImageMimeType
): boolean => {
  switch (contentType) {
    case "image/jpeg":
      return (
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    case "image/png":
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case "image/gif":
      return asciiAt(bytes, 0, "GIF87a") || asciiAt(bytes, 0, "GIF89a");
    case "image/webp":
      return asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP");
    case "image/avif":
      return (
        asciiAt(bytes, 4, "ftyp") &&
        (asciiAt(bytes, 8, "avif") || asciiAt(bytes, 8, "avis"))
      );
    default:
      return false;
  }
};

export class StorageError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "StorageError";
    this.statusCode = statusCode;
  }
}

export const getMaxImageMb = (): number => {
  const configured = Number(process.env.R2_MAX_IMAGE_MB);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_MAX_IMAGE_MB;
};

export const getMaxImageBytes = (): number =>
  Math.floor(getMaxImageMb() * 1024 * 1024);

const readEnv = (key: string): string => {
  const value = process.env[key] ?? Bun.env[key];
  return typeof value === "string" ? value.trim() : "";
};

interface R2StorageConfig {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
  publicUrl: string;
}

const getR2StorageConfig = (): R2StorageConfig => {
  const accessKeyId =
    readEnv("R2_ACCESS_KEY_ID") || readEnv("S3_ACCESS_KEY_ID");
  const secretAccessKey =
    readEnv("R2_SECRET_ACCESS_KEY") || readEnv("S3_SECRET_ACCESS_KEY");
  const bucket = readEnv("R2_BUCKET") || readEnv("S3_BUCKET");
  const accountId = readEnv("R2_ACCOUNT_ID");
  const configuredEndpoint =
    readEnv("R2_ENDPOINT") || readEnv("S3_ENDPOINT");
  const endpoint =
    configuredEndpoint ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  const publicUrl =
    readEnv("R2_PUBLIC_URL") || readEnv("S3_PUBLIC_URL");

  const missing: string[] = [];
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucket) missing.push("R2_BUCKET");
  if (!endpoint) missing.push("R2_ACCOUNT_ID or R2_ENDPOINT");
  if (!publicUrl) missing.push("R2_PUBLIC_URL");

  if (missing.length > 0) {
    throw new StorageError(
      503,
      `R2 storage is not configured (missing: ${missing.join(", ")})`
    );
  }

  try {
    new URL(endpoint);
  } catch {
    throw new StorageError(500, "R2 endpoint must be a valid URL");
  }

  try {
    new URL(publicUrl);
  } catch {
    throw new StorageError(500, "R2_PUBLIC_URL must be a valid URL");
  }

  return {
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint: endpoint.replace(/\/+$/, ""),
    publicUrl: publicUrl.replace(/\/+$/, ""),
  };
};

export interface UploadImageInput {
  file: File | Blob;
  folder?: ImageUploadFolder;
}

export interface UploadedImage {
  key: string;
  url: string;
  contentType: string;
  size: number;
}

export const uploadImageToR2 = async ({
  file,
  folder = "banners",
}: UploadImageInput): Promise<UploadedImage> => {
  if (!(file instanceof Blob)) {
    throw new StorageError(400, "Image file is required");
  }

  if (!IMAGE_UPLOAD_FOLDERS.includes(folder)) {
    throw new StorageError(
      400,
      `folder must be one of: ${IMAGE_UPLOAD_FOLDERS.join(", ")}`
    );
  }

  const contentType = (file.type || "")
    .toLowerCase()
    .split(";")[0]
    .trim() as ImageMimeType;
  const extension = IMAGE_MIME_EXTENSIONS[contentType];
  if (!extension) {
    throw new StorageError(
      415,
      `Unsupported image type. Allowed types: ${IMAGE_MIME_TYPES.join(", ")}`
    );
  }

  if (file.size <= 0) {
    throw new StorageError(400, "Image file is empty");
  }

  const maxBytes = getMaxImageBytes();
  if (file.size > maxBytes) {
    throw new StorageError(
      413,
      `Image must be at most ${getMaxImageMb()} MB`
    );
  }

  const signature = new Uint8Array(
    await file.slice(0, SIGNATURE_BYTES).arrayBuffer()
  );
  if (!matchesImageSignature(signature, contentType)) {
    throw new StorageError(
      415,
      `Image content does not match the declared type (${contentType})`
    );
  }

  const config = getR2StorageConfig();
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const key = `${folder}/${year}/${month}/${crypto.randomUUID()}.${extension}`;

  const client = new S3Client({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    bucket: config.bucket,
    endpoint: config.endpoint,
  });

  const s3File = client.file(key);
  const writer = s3File.writer({
    type: contentType,
    retry: 3,
    queueSize: 10,
    partSize: UPLOAD_PART_SIZE,
  });

  const reader = file.stream().getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      await writer.write(value);
    }
    await writer.end();
  } catch (error) {
    try {
      await writer.end(
        error instanceof Error ? error : new Error("Image upload failed")
      );
    } catch {
      // end() can reject if the failed upload was already aborted
    }
    throw new StorageError(
      502,
      `Failed to upload image to R2: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  } finally {
    reader.releaseLock();
  }

  return {
    key,
    url: `${config.publicUrl}/${key}`,
    contentType,
    size: file.size,
  };
};
