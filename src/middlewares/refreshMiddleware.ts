
import { Elysia } from "elysia";
import { refreshToken } from "./helpers";
import { isActiveSession } from "./helpers/sessionStore";
import bearer from "@elysiajs/bearer";

export const refreshMiddleware = (app: Elysia) =>
    app
        .use(bearer())
        .use(refreshToken)
        .derive(async ({ refreshJwt, bearer, set }) => {
            if (!bearer) {
                set.status = 401;
                throw new Error("Refresh token is required");
            }

            try {
                const payload = await refreshJwt.verify(bearer);

                if (!payload || !payload.sub) {
                    set.status = 401;
                    throw new Error("Invalid refresh token");
                }

                const authId = payload.sub as any as { id: string };
                if (!authId.id) {
                    set.status = 403;
                    throw new Error('Token missing user identifier');
                }

                const sessionId = typeof payload.sid === "string" ? payload.sid : "";
                if (!sessionId || !(await isActiveSession(authId.id, sessionId))) {
                    set.status = 401;
                    throw new Error("Session expired or logged in on another device");
                }

                return {
                    authType: "jwt" as const,
                    user: authId.id,
                    sessionId,
                    tokenType: "refresh" as const,
                    tokenPayload: payload,
                };
            } catch (error) {
                set.status = 401;
                if (
                    error instanceof Error &&
                    error.message === "Session expired or logged in on another device"
                ) {
                    throw error;
                }
                throw new Error("Invalid or expired refresh token");
            }
        });
