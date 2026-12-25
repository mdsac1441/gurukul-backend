import { Elysia } from "elysia";
import bearer from "@elysiajs/bearer";
import { and, eq, isNull } from "drizzle-orm";
import { DBClient, users } from "../../databases/postgres/schema";
import { AppHttpError, permissionsForRole, type AdminContext } from "./helpers";
import { verifyAdminAccessToken } from "./auth/tokens";
import {
  ENV_ADMIN_SOURCE,
  getEnvAdminCredentials,
} from "./auth/envAdmin";

export const adminMiddleware = (app: Elysia) =>
  app.use(bearer()).derive(async ({ bearer: token }): Promise<{ admin: AdminContext }> => {
    if (!token) {
      throw new AppHttpError(401, "Admin access token is required");
    }

    const payload = await verifyAdminAccessToken(token);
    if (!payload) {
      throw new AppHttpError(401, "Invalid or expired admin access token");
    }

    if (payload.source === ENV_ADMIN_SOURCE) {
      if (!getEnvAdminCredentials()) {
        throw new AppHttpError(401, "Environment admin account is not configured");
      }
      return {
        admin: {
          userId: payload.userId,
          authId: payload.authId,
          role: payload.role,
          permissions: permissionsForRole(payload.role),
          source: ENV_ADMIN_SOURCE,
        },
      };
    }

    const [row] = await DBClient.select({
      id: users.id,
      authId: users.authId,
      adminRole: users.adminRole,
      status: users.status,
    })
      .from(users)
      .where(
        and(
          eq(users.id, payload.userId),
          eq(users.authId, payload.authId),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    if (!row || row.adminRole === "USER") {
      throw new AppHttpError(403, "Admin access required");
    }
    if (row.status && row.status !== "ACTIVE") {
      throw new AppHttpError(403, "Admin account is not active");
    }

    const role = row.adminRole === "SUPER_ADMIN" ? "SUPER_ADMIN" : "ADMIN";
    return {
      admin: {
        userId: row.id,
        authId: row.authId,
        role,
        permissions: permissionsForRole(role),
        source: "db",
      },
    };
  });
