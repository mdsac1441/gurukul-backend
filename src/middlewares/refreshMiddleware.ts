
import { Elysia } from "elysia";
import { refreshToken } from "./helpers";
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

                return {
                    authType: "jwt" as const,
                    user: authId.id,
                    tokenType: "refresh" as const,
                    tokenPayload: payload,
                };
            } catch {
                set.status = 401;
                throw new Error("Invalid or expired refresh token");
            }
        });
