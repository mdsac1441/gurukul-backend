import { Elysia } from "elysia";
import bearer from "@elysiajs/bearer";
import { AppHttpError } from "../helpers";
import { adminMiddleware } from "../middleware";
import {
  adminLoginService,
  adminRefreshService,
  changeAdminPasswordService,
  getAdminAuthProfileService,
} from "./services";
import {
  adminAuthModelType,
  type AdminChangePasswordBody,
  type AdminLoginBody,
} from "./types";

const tag = "Admin Auth";

const publicAdminAuthRoutes = new Elysia({
  prefix: "/auth",
  tags: [tag],
})
  .use(bearer())
  .use(adminAuthModelType)
  .post(
    "/login",
    async ({ body, set }) => {
      const data = await adminLoginService(body as AdminLoginBody);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Admin logged in successfully",
        data,
      };
    },
    {
      body: "admin.auth.login",
      detail: {
        tags: [tag],
        summary: "Admin login",
        description:
          "Authenticates an active ADMIN or SUPER_ADMIN account and returns admin-scoped access and refresh tokens.",
      },
    }
  )
  .post(
    "/refresh",
    async ({ bearer: token, set }) => {
      if (!token) {
        throw new AppHttpError(401, "Admin refresh token is required");
      }
      const data = await adminRefreshService(token);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Admin tokens refreshed successfully",
        data,
      };
    },
    {
      detail: {
        tags: [tag],
        summary: "Refresh admin tokens",
        description:
          "Send the admin refresh token as a Bearer token to receive a new admin access and refresh token pair.",
      },
    }
  );

const protectedAdminAuthRoutes = new Elysia({
  prefix: "/auth",
  tags: [tag],
})
  .use(adminAuthModelType)
  .use(adminMiddleware)
  .get(
    "/me",
    async ({ admin, set }) => {
      const data = await getAdminAuthProfileService(admin);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Admin profile retrieved successfully",
        data,
      };
    },
    {
      detail: {
        tags: [tag],
        summary: "Get current admin profile",
        description:
          "Returns the authenticated admin's role and permissions. Requires an admin access token.",
      },
    }
  )
  .post(
    "/change-password",
    async ({ admin, body, set }) => {
      const data = await changeAdminPasswordService(
        admin,
        body as AdminChangePasswordBody
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Admin password changed successfully",
        data,
      };
    },
    {
      body: "admin.auth.changePassword",
      detail: {
        tags: [tag],
        summary: "Change admin password",
        description:
          "Changes the authenticated admin's password. Requires a valid current password and a strong new password.",
      },
    }
  );

const xAdminAuthHandlers = new Elysia()
  .use(publicAdminAuthRoutes)
  .use(protectedAdminAuthRoutes);

export default xAdminAuthHandlers;
