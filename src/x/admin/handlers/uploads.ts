import { Elysia } from "elysia";
import { AppHttpError } from "../helpers";
import { adminMiddleware } from "../middleware";
import { uploadImageToR2, StorageError } from "../../../libs/storage";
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
    async ({ body, set }) => {
      const { file, folder } = body as AdminImageUploadBody;

      try {
        const data = await uploadImageToR2({ file, folder });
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
        summary: "Upload an image to Cloudflare R2",
        description:
          "Uploads an image using multipart/form-data to Cloudflare R2 with Bun's native S3Client (no AWS SDK). Send the returned `url` in course `bannerUrl`, `thumbnailUrl`, faculty `avatarUrl`, subject `iconUrl`, etc. Requires an admin access token.",
      },
    }
  );

export default xAdminUploadHandlers;
