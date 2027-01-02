import { eq } from "drizzle-orm";
import {
  DBClient,
  storedImages,
} from "../../../databases/postgres/schema";
import {
  buildImageKey,
  getImageStorageMode,
  prepareImageUpload,
  StorageError,
  uploadPreparedImageToS3,
  type ImageUploadFolder,
  type UploadedImage,
} from "../../../libs/storage";
import CourseAdminRepository from "../../course/admin/repositories";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getPublicBaseUrl = (request: Request): string => {
  const configured = (
    process.env.PUBLIC_BASE_URL ??
    process.env.APP_BASE_URL ??
    ""
  ).trim();
  if (configured) return configured.replace(/\/+$/, "");

  const requestUrl = new URL(request.url);
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const protocol = forwardedProto || requestUrl.protocol.replace(/:$/, "");
  const host =
    forwardedHost || request.headers.get("host") || requestUrl.host;
  return `${protocol}://${host}`;
};

export const uploadImageService = async ({
  file,
  fileName,
  id,
  folder = "banners",
  baseUrl,
}: {
  file: File | Blob;
  fileName: string;
  id: string;
  folder?: ImageUploadFolder;
  baseUrl: string;
}): Promise<UploadedImage> => {
  const prepared = await prepareImageUpload({ file, folder, fileName, id });
  const mode = getImageStorageMode();

  let uploaded: UploadedImage;

  if (mode === "s3") {
    uploaded = await uploadPreparedImageToS3(prepared);
  } else {
    const key = buildImageKey(prepared.folder, prepared.fileName, prepared.id);
    const bytes = Buffer.from(await prepared.file.arrayBuffer());

    try {
      const [saved] = await DBClient.insert(storedImages)
        .values({
          key,
          contentType: prepared.contentType,
          size: bytes.byteLength,
          data: bytes,
        })
        .returning({ id: storedImages.id });

      uploaded = {
        key,
        url: `${baseUrl}/api/v1/uploads/images/${saved.id}`,
        contentType: prepared.contentType,
        size: bytes.byteLength,
        storage: "database",
      };
    } catch (error) {
      throw new StorageError(
        500,
        `Failed to save image to database: ${error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }

  if (
    prepared.folder === "courses" ||
    prepared.folder === "thumbnails"
  ) {
    const course = await CourseAdminRepository.updateCourseThumbnail(id, {
      thumbnailUrl: uploaded.url,
    });
    if (!course) {
      throw new StorageError(404, "Course not found");
    }
  }

  return uploaded;
};

export const getStoredImageService = async (imageId: string) => {
  if (!UUID_REGEX.test(imageId)) return null;

  const [image] = await DBClient.select({
    contentType: storedImages.contentType,
    data: storedImages.data,
    size: storedImages.size,
  })
    .from(storedImages)
    .where(eq(storedImages.id, imageId))
    .limit(1);

  return image ?? null;
};
