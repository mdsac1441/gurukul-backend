import { randomUUIDv7 } from "bun";
import { SignJWT, jwtVerify } from "jose";
import { loadAndConvertKeyPair } from "../../../libs";
import { issuerKey } from "../../../middlewares/helpers/accessToken";
import type { AdminRole } from "../helpers";
import {
  DB_ADMIN_SOURCE,
  ENV_ADMIN_SOURCE,
  type AdminTokenSource,
} from "./envAdmin";

export const ADMIN_TOKEN_SCOPE = "admin";
export const ADMIN_TOKEN_ISSUER = `${issuerKey} Admin`;
export const ADMIN_ACCESS_TOKEN_TYPE = "admin_access";
export const ADMIN_REFRESH_TOKEN_TYPE = "admin_refresh";

const ADMIN_ACCESS_EXPIRY =
  Bun.env.ADMIN_JWT_EXPIRY ||
  process.env.ADMIN_JWT_EXPIRY ||
  Bun.env.JWT_EXPIRY ||
  process.env.JWT_EXPIRY ||
  "15m";

const ADMIN_REFRESH_EXPIRY =
  Bun.env.ADMIN_JWT_REFRESH_EXPIRY ||
  process.env.ADMIN_JWT_REFRESH_EXPIRY ||
  Bun.env.JWT_REFRESH_EXPIRY ||
  process.env.JWT_REFRESH_EXPIRY ||
  "11d";

export interface AdminTokenInput {
  authId: string;
  userId: string;
  role: AdminRole;
  source?: AdminTokenSource;
}

export interface AdminTokenPayload {
  authId: string;
  userId: string;
  role: AdminRole;
  source: AdminTokenSource;
}

const signAdminToken = async (
  input: AdminTokenInput,
  tokenType: typeof ADMIN_ACCESS_TOKEN_TYPE | typeof ADMIN_REFRESH_TOKEN_TYPE,
  expiry: string
): Promise<string> => {
  const { privateKey } = loadAndConvertKeyPair(
    tokenType === ADMIN_ACCESS_TOKEN_TYPE ? "Access" : "Refresh"
  );

  return new SignJWT({
    uid: input.userId,
    role: input.role,
    source: input.source ?? DB_ADMIN_SOURCE,
    scope: ADMIN_TOKEN_SCOPE,
    tokenType,
    iss: ADMIN_TOKEN_ISSUER,
    jti: randomUUIDv7(),
  })
    .setProtectedHeader({ alg: "EdDSA" })
    .setSubject(input.authId)
    .setIssuedAt()
    .setExpirationTime(expiry)
    .sign(privateKey);
};

export const generateAdminTokens = async (input: AdminTokenInput) => {
  const [accessToken, refreshToken] = await Promise.all([
    signAdminToken(input, ADMIN_ACCESS_TOKEN_TYPE, ADMIN_ACCESS_EXPIRY),
    signAdminToken(input, ADMIN_REFRESH_TOKEN_TYPE, ADMIN_REFRESH_EXPIRY),
  ]);

  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer" as const,
    accessExpiresIn: ADMIN_ACCESS_EXPIRY,
    refreshExpiresIn: ADMIN_REFRESH_EXPIRY,
  };
};

const verifyAdminToken = async (
  token: string,
  expectedType: typeof ADMIN_ACCESS_TOKEN_TYPE | typeof ADMIN_REFRESH_TOKEN_TYPE
): Promise<AdminTokenPayload | null> => {
  if (!token) return null;

  try {
    const { pubKey } = loadAndConvertKeyPair(
      expectedType === ADMIN_ACCESS_TOKEN_TYPE ? "Access" : "Refresh"
    );
    const { payload } = await jwtVerify(token, pubKey, {
      issuer: ADMIN_TOKEN_ISSUER,
      algorithms: ["EdDSA"],
    });

    if (
      payload.scope !== ADMIN_TOKEN_SCOPE ||
      payload.tokenType !== expectedType ||
      typeof payload.sub !== "string" ||
      typeof payload.uid !== "string" ||
      (payload.role !== "ADMIN" && payload.role !== "SUPER_ADMIN")
    ) {
      return null;
    }

    const source =
      payload.source === ENV_ADMIN_SOURCE
        ? ENV_ADMIN_SOURCE
        : payload.source === DB_ADMIN_SOURCE || payload.source === undefined
        ? DB_ADMIN_SOURCE
        : null;
    if (!source) return null;

    return {
      authId: payload.sub,
      userId: payload.uid,
      role: payload.role,
      source,
    };
  } catch {
    return null;
  }
};

export const verifyAdminAccessToken = (token: string) =>
  verifyAdminToken(token, ADMIN_ACCESS_TOKEN_TYPE);

export const verifyAdminRefreshToken = (token: string) =>
  verifyAdminToken(token, ADMIN_REFRESH_TOKEN_TYPE);
