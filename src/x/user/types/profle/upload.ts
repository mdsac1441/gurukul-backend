import Elysia, { t } from "elysia";
import { getMaxImageMb } from "../../../../libs/storage";

export const userProfileUploadBodySchema = t.Object({
    avatar: t.File({
        maxSize: `${getMaxImageMb()}m`,
    }),
    id: t.String()
});


export const userProfileUploadModelType = new Elysia().model({
    "user.profile.upload.body": userProfileUploadBodySchema,
});