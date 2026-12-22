import { generateTokens } from "../../../middlewares/helpers";


export const returnAuthTokens = async ({ auth, message }: { auth: any, message: string }) => {
    const publicAuth = {
        id: auth.id,
        // role: auth.roleId, /// will add later
    }
    /// Generate tokens and CSRF token
    const { accessToken, refreshToken, csrfToken, sessionId } = await generateTokens(publicAuth);

    return {
        message,
        cookies: {
            accessToken: await accessToken,
            refreshToken: await refreshToken,
            sessionId: sessionId,
            csrfToken: csrfToken,
        }
    }
}