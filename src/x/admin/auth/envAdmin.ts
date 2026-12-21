import { timingSafeCompare } from "../../../libs";
import {
  AppHttpError,
  permissionsForRole,
  type AdminRole,
} from "../helpers";

export const ENV_ADMIN_SOURCE = "env" as const;
export const DB_ADMIN_SOURCE = "db" as const;
export type AdminTokenSource = typeof ENV_ADMIN_SOURCE | typeof DB_ADMIN_SOURCE;

export const ENV_ADMIN_USER_ID = "00000000-0000-4000-8000-000000000001";
export const ENV_ADMIN_AUTH_ID = "00000000-0000-4000-8000-000000000002";

export interface EnvAdminCredentials {
  email: string;
  password: string;
}

export const getEnvAdminCredentials = (): EnvAdminCredentials | null => {
  const email = (
    process.env.ADMIN_EMAIL ||
    Bun.env.ADMIN_EMAIL ||
    ""
  )
    .trim()
    .toLowerCase();
  const password = process.env.ADMIN_PASSWORD || Bun.env.ADMIN_PASSWORD || "";

  if (!email || !password) return null;
  return { email, password };
};

export const isValidEnvAdminLogin = (
  email: string,
  password: string
): boolean => {
  const credentials = getEnvAdminCredentials();
  if (!credentials) return false;

  const emailMatches = timingSafeCompare(
    email.trim().toLowerCase(),
    credentials.email
  );
  const passwordMatches = timingSafeCompare(password, credentials.password);
  return emailMatches && passwordMatches;
};

export const requireEnvAdminCredentials = (): EnvAdminCredentials => {
  const credentials = getEnvAdminCredentials();
  if (!credentials) {
    throw new AppHttpError(401, "Environment admin account is not configured");
  }
  return credentials;
};

export const formatEnvAdminProfile = () => {
  const credentials = requireEnvAdminCredentials();
  const role: AdminRole = "SUPER_ADMIN";
  return {
    userId: ENV_ADMIN_USER_ID,
    authId: ENV_ADMIN_AUTH_ID,
    email: credentials.email,
    role,
    permissions: Array.from(permissionsForRole(role)),
  };
};
