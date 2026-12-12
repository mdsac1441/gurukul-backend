import Elysia from "elysia";
import { resendModelType } from "../types/resend";
import { resendService } from "../services";


export const xResend = new Elysia()
    .use(resendModelType)
    .post('/resend', async ({ set, body }) => {
        try {

            const data = await resendService(body)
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
                msg: error instanceof Error ? error.message : "Resend Failed",
            }
        }
    },
        {
            body: 'auth.resend.body',
            response: 'auth.resend.response'
        });