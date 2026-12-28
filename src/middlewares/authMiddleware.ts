
import { Elysia } from "elysia";
import { accessToken } from "./helpers";
import { isActiveSession } from "./helpers/sessionStore";
import bearer from "@elysiajs/bearer";

export const authMiddleware = (app: Elysia) =>
  app
    .use(bearer())
    .use(accessToken)
    .derive(async ({ accessJwt, bearer, set }) => {
      if (!bearer) {
        set.status = 401;
        throw new Error("Access token is required");
      }

      try {
        const payload = await accessJwt.verify(bearer);

        if (!payload || !payload.sub || payload.scope === "admin") {
          set.status = 401;
          throw new Error("Invalid access token");
        }
        const authId = payload.sub as any as { id: string, role: string };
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
          role: authId.role,
          sessionId,
          tokenType: "access" as const,
        };
      } catch (error) {
        set.status = 401;
        if (
          error instanceof Error &&
          error.message === "Session expired or logged in on another device"
        ) {
          throw error;
        }
        throw new Error("Invalid or expired access token");
      }
    });

export const optionalAuthMiddleware = (app: Elysia) =>
  app
    .use(bearer())
    .use(accessToken)
    .derive(async ({ accessJwt, bearer }) => {
      if (!bearer) {
        return {
          optionalUser: null as string | null,
        };
      }

      try {
        const payload = await accessJwt.verify(bearer);
        if (!payload || !payload.sub || payload.scope === "admin") {
          return {
            optionalUser: null as string | null,
          };
        }

        const authId = payload.sub as unknown as { id?: string };
        const sessionId = typeof payload.sid === "string" ? payload.sid : "";
        if (
          !authId?.id ||
          !sessionId ||
          !(await isActiveSession(authId.id, sessionId))
        ) {
          return {
            optionalUser: null as string | null,
          };
        }

        return {
          optionalUser: authId.id,
        };
      } catch {
        return {
          optionalUser: null as string | null,
        };
      }
    });
