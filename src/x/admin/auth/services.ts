import { hashPassword, validatePassword, verifyPassword } from "../../../libs";
import {
  AppHttpError,
  permissionsForRole,
  type AdminContext,
  type AdminRole,
} from "../helpers";
import AdminAuthRepository, {
  type AdminAuthRecord,
} from "./repositories";
import {
  generateAdminTokens,
  verifyAdminRefreshToken,
} from "./tokens";
import {
  DB_ADMIN_SOURCE,
  ENV_ADMIN_AUTH_ID,
  ENV_ADMIN_SOURCE,
  ENV_ADMIN_USER_ID,
  formatEnvAdminProfile,
  getEnvAdminCredentials,
  isValidEnvAdminLogin,
  requireEnvAdminCredentials,
} from "./envAdmin";
import type {
  AdminChangePasswordBody,
  AdminLoginBody,
} from "./types";

const resolveAdminRole = (role: string | null): AdminRole | null => {
  if (role === "SUPER_ADMIN") return "SUPER_ADMIN";
  if (role === "ADMIN") return "ADMIN";
  return null;
};

const assertActiveAdminRecord = (record: AdminAuthRecord) => {
  const role = resolveAdminRole(record.user.adminRole);
  if (!role) {
    throw new AppHttpError(403, "Admin access required");
  }
  if (record.user.status && record.user.status !== "ACTIVE") {
    throw new AppHttpError(403, "Admin account is not active");
  }
  return role;
};

const formatAdminProfile = (record: AdminAuthRecord) => {
  const role = resolveAdminRole(record.user.adminRole);
  if (!role) {
    throw new AppHttpError(403, "Admin access required");
  }
  return {
    userId: record.user.id,
    authId: record.auth.id,
    email: record.auth.email,
    role,
    permissions: Array.from(permissionsForRole(role)),
  };
};

const issueAdminAuthResponse = async (record: AdminAuthRecord) => {
  const role = resolveAdminRole(record.user.adminRole);
  if (!role) {
    throw new AppHttpError(403, "Admin access required");
  }

  const tokens = await generateAdminTokens({
    authId: record.auth.id,
    userId: record.user.id,
    role,
    source: DB_ADMIN_SOURCE,
  });

  return {
    admin: formatAdminProfile(record),
    ...tokens,
  };
};

const issueEnvAdminAuthResponse = async () => {
  const admin = formatEnvAdminProfile();
  const tokens = await generateAdminTokens({
    authId: ENV_ADMIN_AUTH_ID,
    userId: ENV_ADMIN_USER_ID,
    role: admin.role,
    source: ENV_ADMIN_SOURCE,
  });

  return {
    admin,
    ...tokens,
  };
};

export const adminLoginService = async (input: AdminLoginBody) => {
  const email = input.email.trim().toLowerCase();

  if (isValidEnvAdminLogin(email, input.password)) {
    return issueEnvAdminAuthResponse();
  }

  const record = await AdminAuthRepository.findAdminByEmail(email);

  if (!record || !record.auth.password) {
    throw new AppHttpError(401, "Invalid email or password");
  }

  const isPasswordValid = await verifyPassword(
    input.password,
    record.auth.password
  ).catch(() => false);

  if (!isPasswordValid) {
    throw new AppHttpError(401, "Invalid email or password");
  }

  assertActiveAdminRecord(record);

  if (
    process.env.MFX_VERIFY_EMAIL_STATUS === "true" &&
    !record.auth.isEmailVerified
  ) {
    throw new AppHttpError(403, "Admin email is not verified");
  }

  return issueAdminAuthResponse(record);
};

export const adminRefreshService = async (refreshToken: string) => {
  const payload = await verifyAdminRefreshToken(refreshToken);
  if (!payload) {
    throw new AppHttpError(401, "Invalid or expired admin refresh token");
  }

  if (payload.source === ENV_ADMIN_SOURCE) {
    requireEnvAdminCredentials();
    return issueEnvAdminAuthResponse();
  }

  const record = await AdminAuthRepository.findAdminByUserAndAuthId(
    payload.userId,
    payload.authId
  );
  if (!record) {
    throw new AppHttpError(401, "Admin account no longer exists");
  }

  assertActiveAdminRecord(record);
  return issueAdminAuthResponse(record);
};

export const getAdminAuthProfileService = async (admin: AdminContext) => {
  if (admin.source === ENV_ADMIN_SOURCE) {
    if (!getEnvAdminCredentials()) {
      throw new AppHttpError(401, "Environment admin account is not configured");
    }
    return formatEnvAdminProfile();
  }

  const record = await AdminAuthRepository.findAdminByAuthId(admin.authId);
  if (!record) {
    throw new AppHttpError(401, "Admin account no longer exists");
  }
  assertActiveAdminRecord(record);
  return formatAdminProfile(record);
};

export const changeAdminPasswordService = async (
  admin: AdminContext,
  input: AdminChangePasswordBody
) => {
  if (admin.source === ENV_ADMIN_SOURCE) {
    throw new AppHttpError(
      400,
      "Password change is not supported for environment admin; update ADMIN_PASSWORD in .env"
    );
  }

  const record = await AdminAuthRepository.findAdminByAuthId(admin.authId);
  if (!record || !record.auth.password) {
    throw new AppHttpError(404, "Admin account not found");
  }
  assertActiveAdminRecord(record);

  const isCurrentValid = await verifyPassword(
    input.currentPassword,
    record.auth.password
  ).catch(() => false);
  if (!isCurrentValid) {
    throw new AppHttpError(400, "Current password is incorrect");
  }

  if (!validatePassword(input.newPassword)) {
    throw new AppHttpError(
      400,
      "New password must be at least 8 characters and include uppercase, lowercase, number and symbol"
    );
  }

  const isSamePassword = await verifyPassword(
    input.newPassword,
    record.auth.password
  ).catch(() => false);
  if (isSamePassword) {
    throw new AppHttpError(
      400,
      "New password must be different from the current password"
    );
  }

  const hashedPassword = await hashPassword(input.newPassword);
  const updated = await AdminAuthRepository.updatePassword(
    record.auth.id,
    hashedPassword
  );
  if (!updated) {
    throw new AppHttpError(500, "Failed to update admin password");
  }

  return {
    authId: record.auth.id,
    passwordChangedAt: new Date().toISOString(),
  };
};
