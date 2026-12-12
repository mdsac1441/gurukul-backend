import Elysia from "elysia";
import { resetToken } from "../../../../middlewares/helpers";
import { verifyWithResetlService } from "../../services/verify";
import { verifyWithResetModelType } from "../../types/verify";
import { TokenType } from "../../../../databases/postgres/schema";
import { validatePassword } from "../../../../libs";


export const verifyResetEmail = new Elysia()
    .use(verifyWithResetModelType)
    .use(resetToken)
    .post('/reset', async ({ set, resetJwt, body }) => {
        try {
            const { newPassword, confirmPassword, token } = body
            const tokenPayload = await resetJwt.verify(token)
            if (!tokenPayload) {
                return {
                    success: false,
                    code: 401,
                    msg: 'Invalid reset verification token'
                }
            }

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
            const data = await verifyWithResetlService(tokenPayload, newPassword)
            set.status = 200;
            return {
                success: true,
                code: 200,
                msg: data.message
            }
        } catch (error) {
            return {
                success: false,
                code: 500,
                msg: error instanceof Error ? error.message : "verification Failed",
            }
        }
    },
        {
            body: 'auth.verify.reset.body',
            response: 'auth.verify.reset.response'
        });