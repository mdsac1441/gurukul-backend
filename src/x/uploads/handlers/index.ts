import { Elysia } from "elysia";
import { getStoredImageService } from "../services";

const tag = "Uploads";

const xUploadHandlers = new Elysia({
  prefix: "/uploads",
  tags: [tag],
}).get(
  "/images/:imageId",
  async ({ params, set }) => {
    const { imageId } = params as { imageId: string };
    const image = await getStoredImageService(imageId);

    if (!image) {
      set.status = 404;
      return {
        success: false,
        code: 404,
        msg: "Image not found",
      };
    }

    const bytes = new Uint8Array(image.data);
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
  {
    detail: {
      tags: [tag],
      summary: "Serve an image stored in the database",
      description:
        "Public endpoint used when R2 storage is not configured. Returns the image saved in `stored_images` by `POST /api/v1/admin/uploads/image`.",
    },
  }
);

export default xUploadHandlers;
