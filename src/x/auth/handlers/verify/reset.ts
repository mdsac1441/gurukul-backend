import Elysia from "elysia";
import { verifyWithResetService } from "../../services/verify";
import { verifyWithResetModelType } from "../../types/verify";
import { validatePassword } from "../../../../libs";
import { getClientIp } from "../../helpers";


export const verifyResetEmail = new Elysia()
    .use(verifyWithResetModelType)
    .post('/reset', async ({ set, body, request, server }) => {
        try {
            const { email, otp, newPassword, confirmPassword } = body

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

            const data = await verifyWithResetService({
                email,
                otp,
                newPassword,
                ip: getClientIp(request, server),
            });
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
