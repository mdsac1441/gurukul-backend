import Elysia from "elysia";
import { changePasswordModelType } from "../types/change-password";
import { changePasswordService } from "../services";
import { authMiddleware } from "../../../middlewares/authMiddleware";
import { validatePassword } from "../../../libs";


export const xChangePassword = new Elysia()
    .use(changePasswordModelType)
    .use(authMiddleware)
    .post('/change-password', async ({ set, user, body }) => {
        try {
            const { oldPassword, newPassword, confirmPassword } = body

            if (!validatePassword(newPassword)) {
                throw new Error("Invalid password format");
            }

            if (newPassword !== confirmPassword) {
                set.status = 200;
                return {
                    success: false,
                    code: 200,
                    msg: "Passwords do not match",
                }
            }

            const data = await changePasswordService(user as string, oldPassword, newPassword)
            set.status = 200;
            return {
                success: true,
                code: 200,
                msg: data.message,
            }
        } catch (error) {
            return {
                success: false,
                code: 500,
                msg: error instanceof Error ? error.message : "Password Change Failed",
            }
        }
    },
        {
            body: 'auth.change.password.body',
            response: 'auth.change.password.response'
        });