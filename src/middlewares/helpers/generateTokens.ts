import { generateAccessToken } from "./accessToken";
import { generateCsrfToken } from "./csrfToken";
import { generateRefreshToken } from "./refreshToken";
import { generateSessionId } from "./sessionIdAndKey";
import { setActiveSession } from "./sessionStore";

export const generateTokens = async (data: any) => {
    const csrfToken = generateCsrfToken();
    const sessionId = generateSessionId();

    /// Only the newest login session stays active per user.
    if (data?.id) {
        await setActiveSession(data.id, sessionId);
    }

    const accessToken = generateAccessToken(data, sessionId);
    const refreshToken = generateRefreshToken(data, sessionId);

    return { accessToken, refreshToken, csrfToken, sessionId }
}
