import { Elysia, t } from "elysia";
import {
  getMaxImageMb,
  IMAGE_UPLOAD_FOLDERS,
  type ImageUploadFolder,
} from "../../../libs/storage";

export const adminImageUploadBodySchema = t.Object({
  file: t.File({
    maxSize: `${getMaxImageMb()}m`,
  }),
  id: t.String(),
  folder: t.Optional(
    t.Union([
      t.Literal(IMAGE_UPLOAD_FOLDERS[0]),
      t.Literal(IMAGE_UPLOAD_FOLDERS[1]),
      t.Literal(IMAGE_UPLOAD_FOLDERS[2]),
      t.Literal(IMAGE_UPLOAD_FOLDERS[3]),
      t.Literal(IMAGE_UPLOAD_FOLDERS[4]),
    ])
  ),
});

export type AdminImageUploadBody = {
  file: File;
  id: string;
  folder?: ImageUploadFolder;
};

export const adminUploadModelType = new Elysia().model({
  "admin.upload.image": adminImageUploadBodySchema,
});
