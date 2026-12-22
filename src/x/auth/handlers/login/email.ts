import Elysia from "elysia";
import { loginWithEmailModelType } from "../../types/login/email";
import { loginWithEmailService } from "../../services/login";
import { getClientIp } from "../../helpers";


export const withEmail = new Elysia()
  .use(loginWithEmailModelType)
  .post('/email', async ({ set, body, request, server }) => {
    try {
      const data = await loginWithEmailService(
        body,
        getClientIp(request, server)
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: data.message,
        data: {
          otpRequired: data.otpRequired,
          email: data.email,
          expiresIn: data.expiresIn,
          ...(data.cookies ? { cookies: data.cookies } : {}),
        }
      }
    } catch (error) {
      return {
        success: false,
        code: 500,
        msg: error instanceof Error ? error.message : "login Failed",
      }
    }
  },
    {
      body: 'auth.login.email.body',
      response: 'auth.login.email.response'
    });
