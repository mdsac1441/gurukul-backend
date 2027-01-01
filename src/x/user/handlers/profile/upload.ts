import Elysia from "elysia";
import { authMiddleware } from "../../../../middlewares/authMiddleware";
import { getPublicBaseUrl, uploadImageService } from "../../../uploads/services";
import { userProfileUploadModelType } from "../../types/profle/upload";
import UserRepository from "../../repositories";


export const uploadUserProfilePicture = new Elysia()
    .use(userProfileUploadModelType)
    .use(authMiddleware)
    .post('/upload/profile-picture', async ({ body, set, request }) => {
        try {
            const file = body.avatar;
            if (!(file instanceof File)) {
                set.status = 400;
                return {
                    success: false,
                    code: 400,
                    msg: "avatar is required"
                };
            }
            const data = await uploadImageService({
                file,
                folder: "users",
                fileName: file.name,
                id: body.id,
                baseUrl: getPublicBaseUrl(request),
            });

            await UserRepository.updateProfilePicture(body.id, { avatar: data.key });

            set.status = 200;
            return {
                success: true,
                code: 200,
                msg: "Profile Picture Uploaded Successfully",
                data: data
            };
        } catch (error) {
            set.status = 404;
            return {
                success: false,
                code: 402,
                msg: "No User Found",
                error: error
            };
        }
    }
        ,
        {
            body: "user.profile.upload.body"
        }
    );