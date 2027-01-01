import { Elysia } from "elysia";
import { AppHttpError } from "../helpers";
import { adminMiddleware } from "../middleware";
import { StorageError } from "../../../libs/storage";
import {
  getPublicBaseUrl,
  uploadImageService,
} from "../../uploads/services";
import {
  adminUploadModelType,
  type AdminImageUploadBody,
} from "../types/uploads";

const tag = "Admin";

const xAdminUploadHandlers = new Elysia()
  .use(adminUploadModelType)
  .use(adminMiddleware)
  .post(
    "/uploads/image",
    async ({ body, set, request }) => {
      const { file, folder, id } = body;

      try {
        const data = await uploadImageService({
          file,
          folder,
          fileName: file.name,
          id,
          baseUrl: getPublicBaseUrl(request),
        });
        set.status = 201;
        return {
          success: true,
          code: 201,
          msg: "Image uploaded successfully",
          data,
        };
      } catch (error) {
        if (error instanceof StorageError) {
          throw new AppHttpError(error.statusCode, error.message);
        }
        throw error;
      }
    },
    {
      body: "admin.upload.image",
      detail: {
        tags: [tag],
        summary: "Upload an image to R2 or database fallback",
        description:
          "Uploads an image using multipart/form-data. When all R2 env vars are configured, the image is streamed to Cloudflare R2 using Bun's native S3Client (no AWS SDK). When R2 env vars are empty, the image is saved in `stored_images` and served from `/api/v1/uploads/images/:imageId`. Send the returned `url` in course `bannerUrl`, `thumbnailUrl`, faculty `avatarUrl`, subject `iconUrl`, etc. Requires an admin access token.",
      },
    }
  );

export default xAdminUploadHandlers;
