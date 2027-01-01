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
  "users",
  "courses",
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
  const configured = Number(process.env.S3_MAX_IMAGE_MB);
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

interface S3Settings {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  // accountId: string;
  configuredEndpoint: string;
  // publicUrl: string;
}

export interface S3StorageConfig {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
  // publicUrl: string;
}

const readS3Settings = (): S3Settings => ({
  accessKeyId: readEnv("S3_ACCESS_KEY_ID"),
  secretAccessKey:
    readEnv("S3_SECRET_ACCESS_KEY"),
  bucket: readEnv("S3_BUCKET"),
  configuredEndpoint: readEnv("S3_ENDPOINT")
});

// S3_PUBLIC_URL alone should not prevent the database fallback, because the
// upload credentials/bucket/endpoint are the fields that enable S3 storage.
const hasAnyS3Setting = (settings: S3Settings): boolean =>
  Boolean(
    settings.accessKeyId ||
    settings.secretAccessKey ||
    settings.bucket ||
    // settings.accountId ||
    settings.configuredEndpoint
  );

const resolveS3StorageConfig = (): S3StorageConfig => {
  const settings = readS3Settings();
  const endpoint =
    settings.configuredEndpoint
  // (settings.accountId
  //   ? `https://${settings.accountId}.s3.cloudflarestorage.com`
  //   : "");

  const missing: string[] = [];
  if (!settings.accessKeyId) missing.push("S3_ACCESS_KEY_ID");
  if (!settings.secretAccessKey) missing.push("S3_SECRET_ACCESS_KEY");
  if (!settings.bucket) missing.push("S3_BUCKET");
  if (!endpoint) missing.push("S3_ENDPOINT");
  // if (!settings.publicUrl) missing.push("S3_PUBLIC_URL");

  if (missing.length > 0) {
    throw new StorageError(
      503,
      `S3 storage is partially configured (missing: ${missing.join(", ")})`
    );
  }

  try {
    new URL(endpoint);
  } catch {
    throw new StorageError(500, "S3 endpoint must be a valid URL");
  }

  // try {
  //   new URL(settings.publicUrl);
  // } catch {
  //   throw new StorageError(500, "S3_PUBLIC_URL must be a valid URL");
  // }

  return {
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    bucket: settings.bucket,
    endpoint: endpoint.replace(/\/+$/, ""),
    // publicUrl: settings.publicUrl.replace(/\/+$/, ""),
  };
};

export type ImageStorageMode = "s3" | "database";

export const getImageStorageMode = (): ImageStorageMode => {
  const settings = readS3Settings();
  if (!hasAnyS3Setting(settings)) return "database";
  resolveS3StorageConfig();
  return "s3";
};

export interface UploadImageInput {
  file: File | Blob;
  folder?: ImageUploadFolder;
  fileName: string;
  id: string;
}

export interface PreparedImage {
  file: File | Blob;
  folder: ImageUploadFolder;
  contentType: ImageMimeType;
  fileName: string;
  id: string;
}

export interface UploadedImage {
  key: string;
  url: string;
  contentType: string;
  size: number;
  storage: ImageStorageMode;
}

export const prepareImageUpload = async ({
  file,
  fileName,
  id,
  folder = "banners",
}: UploadImageInput): Promise<PreparedImage> => {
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

  return { file, folder, contentType, fileName, id };
};

export const buildImageKey = (
  folder: string,
  fileName: string,
  id: string
): string => {
  return `${folder}/${id}-${fileName}`;
};


export const uploadPreparedImageToS3 = async (
  prepared: PreparedImage
): Promise<UploadedImage> => {
  const config = resolveS3StorageConfig();
  const key = buildImageKey(prepared.folder, prepared.fileName, prepared.id);

  const client = new S3Client({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    bucket: config.bucket,
    endpoint: config.endpoint,
  });

  const s3File = client.file(key);
  const writer = s3File.writer({
    type: prepared.contentType,
    retry: 3,
    queueSize: 10,
    partSize: UPLOAD_PART_SIZE,
  });

  const reader = prepared.file.stream().getReader();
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
      `Failed to upload image to S3: ${error instanceof Error ? error.message : "Unknown error"
      }`
    );
  } finally {
    reader.releaseLock();
  }

  return {
    key,
    url: s3File.presign(),
    contentType: prepared.contentType,
    size: prepared.file.size,
    storage: "s3",
  };
};

export const uploadImageToS3 = async (
  input: UploadImageInput
): Promise<UploadedImage> => {
  const prepared = await prepareImageUpload(input);
  return uploadPreparedImageToS3(prepared);
};
