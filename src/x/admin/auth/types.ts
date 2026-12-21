import { Elysia, t } from "elysia";

export const adminLoginBodySchema = t.Object({
  email: t.String({
    format: "email",
    minLength: 3,
    maxLength: 320,
  }),
  password: t.String({ minLength: 1, maxLength: 512 }),
});

export const adminChangePasswordBodySchema = t.Object({
  currentPassword: t.String({ minLength: 1, maxLength: 512 }),
  newPassword: t.String({ minLength: 8, maxLength: 512 }),
});

export type AdminLoginBody = typeof adminLoginBodySchema.static;
export type AdminChangePasswordBody =
  typeof adminChangePasswordBodySchema.static;

export const adminAuthModelType = new Elysia().model({
  "admin.auth.login": adminLoginBodySchema,
  "admin.auth.changePassword": adminChangePasswordBodySchema,
});
