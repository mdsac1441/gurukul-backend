
import { Elysia } from "elysia";
import { accessToken } from "./helpers";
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
        const authId = payload.sub as any as { id: string };
        if (!authId.id) {
          set.status = 403;
          throw new Error('Token missing user identifier');
        }

        return {
          authType: "jwt" as const,
          user: authId.id,
          tokenType: "access" as const,
        };
      } catch {
        set.status = 401;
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
        return {
          optionalUser: authId?.id ?? null,
        };
      } catch {
        return {
          optionalUser: null as string | null,
        };
      }
    });
