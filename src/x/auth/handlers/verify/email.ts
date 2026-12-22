import Elysia from "elysia";
import { verifyWithEmailService } from "../../services/verify";
import { verifyWithEmailModelType } from "../../types/verify";
import { getClientIp } from "../../helpers";


export const verifyEmail = new Elysia()
    .use(verifyWithEmailModelType)
    .post('/email', async ({ set, body, request, server }) => {
        try {
            const data = await verifyWithEmailService({
                email: body.email,
                otp: body.otp,
                ip: getClientIp(request, server),
            });
            set.status = 200;
            return {
                success: true,
                code: 200,
                msg: data.message,
                data: {
                    cookies: {
                        ...data.cookies,
                        accessToken: await data.cookies?.accessToken,
                        refreshToken: await data.cookies?.refreshToken
                    }
                }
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
            body: 'auth.verify.email.body',
            response: 'auth.verify.email.response'
        });
