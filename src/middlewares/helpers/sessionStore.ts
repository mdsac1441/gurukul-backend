import { redis } from "../../databases/redis";
import { parseTimeString } from "../../libs";

/// One active session per user. Every new login overwrites this key, so older
/// access/refresh tokens (which carry the previous sessionId) stop working.
const ACTIVE_SESSION_KEY_PREFIX = "auth:active-session:";

const JWT_REFRESH_EXPIRY =
    Bun.env.JWT_REFRESH_EXPIRY ||
    process.env.JWT_REFRESH_EXPIRY ||
    "11d";

const SESSION_TTL_SECONDS = (() => {
    try {
        const expiresAt = parseTimeString(JWT_REFRESH_EXPIRY).getTime();
        const ttl = Math.floor((expiresAt - Date.now()) / 1000);
        return ttl > 0 ? ttl : 11 * 24 * 60 * 60;
    } catch {
        return 11 * 24 * 60 * 60;
    }
})();

const activeSessionKey = (authId: string) =>
    `${ACTIVE_SESSION_KEY_PREFIX}${authId}`;

const COMPARE_AND_DELETE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

export const setActiveSession = async (authId: string, sessionId: string) => {
    await redis.set(
        activeSessionKey(authId),
        sessionId,
        "EX",
        SESSION_TTL_SECONDS
    );
};

export const getActiveSession = async (authId: string) => {
    return redis.get(activeSessionKey(authId));
};

export const isActiveSession = async (authId: string, sessionId: string) => {
    if (!authId || !sessionId) return false;
    const activeSessionId = await getActiveSession(authId);
    return activeSessionId === sessionId;
};

/// Pass sessionId to remove only that session. If a new device has already
/// logged in, the old device's logout will not delete the new active session.
export const clearActiveSession = async (
    authId: string,
    sessionId?: string
) => {
    const key = activeSessionKey(authId);
    if (!sessionId) {
        await redis.del(key);
        return;
    }
    await redis.eval(COMPARE_AND_DELETE_SCRIPT, 1, key, sessionId);
};
