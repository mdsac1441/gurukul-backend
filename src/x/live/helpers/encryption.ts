import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { AppHttpError } from "../../course/helpers";

const ENCRYPTION_VERSION = "v1";
const TOKEN_KEY_SALT = "gurukul-live-google-token-v1";
const AAD_PREFIX = "gurukul-live:google-token:";

const readEnv = (name: string): string => {
  const bunEnv = (Bun.env as Record<string, string | undefined>)[name];
  const processEnv = process.env[name];
  return (bunEnv ?? processEnv ?? "").trim();
};

const deriveKey = (): Buffer => {
  const configured = readEnv("LIVE_TOKEN_ENCRYPTION_KEY");
  if (configured) {
    if (/^[0-9a-fA-F]{64}$/.test(configured)) {
      return Buffer.from(configured, "hex");
    }
    const normalized = configured.replace(/-/g, "+").replace(/_/g, "/");
    const base64Key = Buffer.from(normalized, "base64");
    if (base64Key.length === 32) {
      return base64Key;
    }
    return scryptSync(configured, TOKEN_KEY_SALT, 32);
  }

  /// Backwards-compatible fallback to the existing server passphrase. A
  /// dedicated LIVE_TOKEN_ENCRYPTION_KEY is strongly recommended in production.
  const fallback = readEnv("MFX_SECURE__KEYPAIR_PASSPHRASE");
  if (fallback) {
    return scryptSync(fallback, TOKEN_KEY_SALT, 32);
  }

  throw new AppHttpError(
    503,
    "Live token encryption key is not configured on the server"
  );
};

const buildAad = (userId: string): Buffer =>
  Buffer.from(`${AAD_PREFIX}${userId}`, "utf8");

/**
 * Encrypts a Google OAuth token using AES-256-GCM. The platform user id is
 * bound as additional authenticated data so ciphertext cannot be moved between
 * linked accounts.
 */
export const encryptLiveSecret = (plaintext: string, userId: string): string => {
  if (!plaintext) {
    throw new AppHttpError(500, "Cannot encrypt an empty secret");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(), iv, {
    authTagLength: 16,
  });
  cipher.setAAD(buildAad(userId));
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    ENCRYPTION_VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
};

export const decryptLiveSecret = (encrypted: string, userId: string): string => {
  if (!encrypted) {
    throw new AppHttpError(
      409,
      "Stored Google credentials are missing; re-link the Google account"
    );
  }

  try {
    const [version, ivPart, tagPart, cipherPart] = encrypted.split(".");
    if (version !== ENCRYPTION_VERSION || !ivPart || !tagPart || !cipherPart) {
      throw new Error("Unsupported encrypted token format");
    }
    const iv = Buffer.from(ivPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    const ciphertext = Buffer.from(cipherPart, "base64url");
    if (iv.length !== 12 || tag.length !== 16) {
      throw new Error("Invalid encrypted token metadata");
    }
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(), iv, {
      authTagLength: 16,
    });
    decipher.setAAD(buildAad(userId));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    throw new AppHttpError(
      409,
      "Stored Google credentials could not be decrypted; re-link the Google account"
    );
  }
};
