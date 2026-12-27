import { createHash } from "node:crypto";
import { randomUUIDv7 } from "bun";
import { SignJWT, jwtVerify } from "jose";
import { loadAndConvertKeyPair } from "../../../libs";

export const LIVE_PLAYBACK_TOKEN_TYPE = "live_playback";
export const LIVE_PLAYBACK_TOKEN_ISSUER = "GurukulCC Live Playback";

export const LIVE_OAUTH_STATE_TYPE = "live_google_oauth_state";
export const LIVE_OAUTH_STATE_ISSUER = "GurukulCC Live Google OAuth";

const DEFAULT_PLAYBACK_TTL_SECONDS = 7200;
const MIN_PLAYBACK_TTL_SECONDS = 300;
const MAX_PLAYBACK_TTL_SECONDS = 86_400;
const OAUTH_STATE_TTL_SECONDS = 600;

const readEnv = (name: string): string => {
  const bunEnv = (Bun.env as Record<string, string | undefined>)[name];
  const processEnv = process.env[name];
  return (bunEnv ?? processEnv ?? "").trim();
};

export const getPlaybackTokenTtlSeconds = (): number => {
  const configured = Number(readEnv("LIVE_PLAYBACK_TOKEN_TTL_SEC"));
  if (!Number.isInteger(configured)) return DEFAULT_PLAYBACK_TTL_SECONDS;
  if (configured < MIN_PLAYBACK_TTL_SECONDS) return MIN_PLAYBACK_TTL_SECONDS;
  if (configured > MAX_PLAYBACK_TTL_SECONDS) return MAX_PLAYBACK_TTL_SECONDS;
  return configured;
};

export type PlaybackTargetKind = "session" | "recording";

export interface LivePlaybackTokenClaims {
  userId: string;
  playbackSessionId: string;
  enrollmentId: string;
  kind: PlaybackTargetKind;
  sessionId: string | null;
  recordingId: string | null;
}

export const hashPlaybackToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export const signLivePlaybackToken = async (
  claims: LivePlaybackTokenClaims
): Promise<{ token: string; expiresAt: Date }> => {
  const { privateKey } = loadAndConvertKeyPair("Access");
  const ttlSeconds = getPlaybackTokenTtlSeconds();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const expiresAtSeconds = nowSeconds + ttlSeconds;

  const token = await new SignJWT({
    typ: LIVE_PLAYBACK_TOKEN_TYPE,
    psid: claims.playbackSessionId,
    eid: claims.enrollmentId,
    kind: claims.kind,
    sid: claims.sessionId,
    rid: claims.recordingId,
  })
    .setProtectedHeader({ alg: "EdDSA" })
    .setSubject(claims.userId)
    .setIssuer(LIVE_PLAYBACK_TOKEN_ISSUER)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(expiresAtSeconds)
    .setJti(randomUUIDv7())
    .sign(privateKey);

  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
};

export const verifyLivePlaybackToken = async (
  token: string
): Promise<LivePlaybackTokenClaims | null> => {
  if (!token) return null;
  try {
    const { pubKey } = loadAndConvertKeyPair("Access");
    const { payload } = await jwtVerify(token, pubKey, {
      issuer: LIVE_PLAYBACK_TOKEN_ISSUER,
      algorithms: ["EdDSA"],
    });

    if (
      payload.typ !== LIVE_PLAYBACK_TOKEN_TYPE ||
      typeof payload.sub !== "string" ||
      typeof payload.psid !== "string" ||
      typeof payload.eid !== "string" ||
      (payload.kind !== "session" && payload.kind !== "recording")
    ) {
      return null;
    }

    const sessionId =
      typeof payload.sid === "string" && payload.sid ? payload.sid : null;
    const recordingId =
      typeof payload.rid === "string" && payload.rid ? payload.rid : null;

    if (payload.kind === "session" && (!sessionId || recordingId)) return null;
    if (payload.kind === "recording" && (!recordingId || sessionId)) return null;

    return {
      userId: payload.sub,
      playbackSessionId: payload.psid,
      enrollmentId: payload.eid,
      kind: payload.kind,
      sessionId,
      recordingId,
    };
  } catch {
    return null;
  }
};

export type OAuthActorType = "admin" | "faculty";

export const signGoogleOAuthState = async (input: {
  userId: string;
  actorType: OAuthActorType;
}): Promise<string> => {
  const { privateKey } = loadAndConvertKeyPair("Access");
  const nowSeconds = Math.floor(Date.now() / 1000);
  return new SignJWT({
    typ: LIVE_OAUTH_STATE_TYPE,
    actorType: input.actorType,
  })
    .setProtectedHeader({ alg: "EdDSA" })
    .setSubject(input.userId)
    .setIssuer(LIVE_OAUTH_STATE_ISSUER)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + OAUTH_STATE_TTL_SECONDS)
    .setJti(randomUUIDv7())
    .sign(privateKey);
};

export const verifyGoogleOAuthState = async (
  state: string,
  expected: { userId: string; actorType: OAuthActorType }
): Promise<boolean> => {
  if (!state) return false;
  try {
    const { pubKey } = loadAndConvertKeyPair("Access");
    const { payload } = await jwtVerify(state, pubKey, {
      issuer: LIVE_OAUTH_STATE_ISSUER,
      algorithms: ["EdDSA"],
    });
    return (
      payload.typ === LIVE_OAUTH_STATE_TYPE &&
      payload.actorType === expected.actorType &&
      payload.sub === expected.userId
    );
  } catch {
    return false;
  }
};
