import { createRemoteJWKSet, jwtVerify } from "jose";
import { AppHttpError } from "../../course/helpers";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3/";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

export const GOOGLE_OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.force-ssl",
] as const;

export const YOUTUBE_PRIVATE_EMBED_REASON =
  "Private YouTube videos can only be viewed by the channel owner and explicitly invited Google accounts. They cannot be embedded in a third-party player for enrolled students.";

export const YOUTUBE_EMBED_DISABLED_REASON =
  "Embedding is disabled for this YouTube video.";

const readEnv = (name: string): string => {
  const bunEnv = (Bun.env as Record<string, string | undefined>)[name];
  const processEnv = process.env[name];
  return (bunEnv ?? processEnv ?? "").trim();
};

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export const getGoogleOAuthConfig = (): Partial<GoogleOAuthConfig> => ({
  clientId: readEnv("GOOGLE_OAUTH_CLIENT_ID") || readEnv("GOOGLE_CLIENT_ID"),
  clientSecret:
    readEnv("GOOGLE_OAUTH_CLIENT_SECRET") || readEnv("GOOGLE_CLIENT_SECRET"),
  redirectUri:
    readEnv("GOOGLE_OAUTH_REDIRECT_URI") || readEnv("GOOGLE_REDIRECT_URI"),
});

export const requireGoogleOAuthConfig = (): GoogleOAuthConfig => {
  const config = getGoogleOAuthConfig();
  if (!config.clientId || !config.clientSecret || !config.redirectUri) {
    throw new AppHttpError(
      503,
      "Google OAuth is not configured on the server"
    );
  }
  return config as GoogleOAuthConfig;
};

export const isGoogleOAuthConfigured = (): boolean => {
  const config = getGoogleOAuthConfig();
  return Boolean(config.clientId && config.clientSecret && config.redirectUri);
};

export const getYoutubeApiKey = (): string => readEnv("GOOGLE_YOUTUBE_API_KEY");

export const buildGoogleAuthorizationUrl = (
  config: GoogleOAuthConfig,
  state: string
): string => {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_OAUTH_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  /// Force consent so Google reliably returns a refresh token.
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
};

const googleJwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string;
  picture: string;
}

/**
 * Verifies a Google-issued ID token locally against Google's published JWKS,
 * validating issuer, audience (our OAuth client id), expiry and signature.
 */
export const verifyGoogleIdToken = async (
  idToken: string
): Promise<VerifiedGoogleIdentity> => {
  const config = requireGoogleOAuthConfig();
  if (!idToken) {
    throw new AppHttpError(400, "Google ID token is required");
  }

  try {
    const { payload } = await jwtVerify(idToken, googleJwks, {
      issuer: ["accounts.google.com", "https://accounts.google.com"],
      audience: config.clientId,
      algorithms: ["RS256"],
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      throw new Error("Google ID token is missing subject");
    }
    const email = typeof payload.email === "string" ? payload.email.trim() : "";
    if (!email) {
      throw new Error("Google ID token is missing email");
    }
    const emailVerified =
      payload.email_verified === true || payload.email_verified === "true";
    if (!emailVerified) {
      throw new AppHttpError(400, "Google account email is not verified");
    }

    return {
      sub: payload.sub,
      email: email.toLowerCase(),
      name: typeof payload.name === "string" ? payload.name.trim() : "",
      picture: typeof payload.picture === "string" ? payload.picture.trim() : "",
    };
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    throw new AppHttpError(401, "Invalid or expired Google ID token");
  }
};

const fetchWithTimeout = async (
  url: string,
  init: RequestInit,
  timeoutMs = 15_000
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw new AppHttpError(504, "Google/YouTube request timed out");
  } finally {
    clearTimeout(timer);
  }
};

export interface GoogleTokenSet {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  scope: string[];
  expiresAt: Date;
}

const parseGoogleTokenResponse = async (
  response: Response,
  failureMessage: string
): Promise<GoogleTokenSet> => {
  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errorCode =
      payload && typeof payload.error === "string" ? payload.error : "";
    if (errorCode === "invalid_grant") {
      throw new AppHttpError(
        409,
        "Google authorization expired or was revoked; re-link the Google account"
      );
    }
    if (errorCode === "invalid_request" || errorCode === "invalid_client") {
      throw new AppHttpError(
        400,
        "Google rejected the authorization request; verify the OAuth configuration"
      );
    }
    throw new AppHttpError(502, failureMessage);
  }

  const accessToken =
    payload && typeof payload.access_token === "string"
      ? payload.access_token
      : "";
  if (!accessToken) {
    throw new AppHttpError(502, failureMessage);
  }

  const expiresIn =
    payload && typeof payload.expires_in === "number"
      ? payload.expires_in
      : 3600;
  const scopeValue =
    payload && typeof payload.scope === "string" ? payload.scope : "";

  return {
    accessToken,
    refreshToken:
      payload && typeof payload.refresh_token === "string"
        ? payload.refresh_token
        : undefined,
    idToken:
      payload && typeof payload.id_token === "string"
        ? payload.id_token
        : undefined,
    scope: scopeValue ? scopeValue.split(/\s+/).filter(Boolean) : [],
    expiresAt: new Date(Date.now() + expiresIn * 1000),
  };
};

export const exchangeGoogleAuthorizationCode = async (
  code: string
): Promise<GoogleTokenSet> => {
  const config = requireGoogleOAuthConfig();
  const trimmed = code.trim();
  if (!trimmed) {
    throw new AppHttpError(400, "Google authorization code is required");
  }

  const body = new URLSearchParams({
    code: trimmed,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });

  const response = await fetchWithTimeout(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });

  return parseGoogleTokenResponse(
    response,
    "Google authorization code exchange failed"
  );
};

export const refreshGoogleAccessToken = async (
  refreshToken: string
): Promise<GoogleTokenSet> => {
  const config = requireGoogleOAuthConfig();
  if (!refreshToken) {
    throw new AppHttpError(
      409,
      "Google refresh token is missing; re-link the Google account"
    );
  }

  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "refresh_token",
  });

  const response = await fetchWithTimeout(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });

  return parseGoogleTokenResponse(response, "Google token refresh failed");
};

export const revokeGoogleToken = async (token: string): Promise<void> => {
  if (!token) return;
  try {
    await fetchWithTimeout(
      GOOGLE_REVOKE_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ token }).toString(),
      },
      10_000
    );
  } catch {
    /// Local unlinking still proceeds if Google revocation is unreachable.
  }
};

interface YoutubeErrorPayload {
  error?: {
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

const sanitizeApiMessage = (value: string): string =>
  value.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 240).trim();

const handleYoutubeError = async (response: Response): Promise<never> => {
  let payload: YoutubeErrorPayload | null = null;
  try {
    payload = (await response.json()) as YoutubeErrorPayload;
  } catch {
    payload = null;
  }

  const message = sanitizeApiMessage(payload?.error?.message ?? "");
  const reasons = (payload?.error?.errors ?? [])
    .map((item) => item.reason)
    .filter((reason): reason is string => Boolean(reason));
  const lowerMessage = message.toLowerCase();

  if (response.status === 401) {
    throw new AppHttpError(
      409,
      "YouTube authorization has expired or is invalid; re-link the Google account"
    );
  }
  if (response.status === 403) {
    if (
      reasons.includes("quotaExceeded") ||
      lowerMessage.includes("quota")
    ) {
      throw new AppHttpError(503, "YouTube API quota has been exceeded");
    }
    if (
      reasons.includes("insufficientPermissions") ||
      reasons.includes("youtubeSignupRequired") ||
      lowerMessage.includes("live streaming")
    ) {
      throw new AppHttpError(
        409,
        "The YouTube channel is not enabled for live streaming or lacks the required permissions"
      );
    }
    throw new AppHttpError(
      409,
      `YouTube denied the request${message ? `: ${message}` : ""}`
    );
  }
  if (response.status === 404) {
    throw new AppHttpError(404, "YouTube resource not found");
  }
  if (response.status === 400) {
    throw new AppHttpError(
      409,
      `YouTube rejected the request${message ? `: ${message}` : ""}`
    );
  }
  throw new AppHttpError(
    502,
    `YouTube API request failed (${response.status})${
      message ? `: ${message}` : ""
    }`
  );
};

interface YoutubeRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  query?: Record<string, string | undefined>;
  body?: unknown;
  accessToken?: string;
  apiKey?: string;
}

const youtubeRequest = async <T>(
  path: string,
  options: YoutubeRequestOptions
): Promise<T> => {
  const url = new URL(path, YOUTUBE_API_BASE);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  } else if (options.apiKey) {
    url.searchParams.set("key", options.apiKey);
  } else {
    throw new AppHttpError(
      503,
      "No YouTube API credentials are available. Link a Google account or configure GOOGLE_YOUTUBE_API_KEY"
    );
  }

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetchWithTimeout(url.toString(), {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    return handleYoutubeError(response);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new AppHttpError(502, "YouTube API returned an invalid response");
  }
};

export interface YoutubeChannelInfo {
  channelId: string;
  channelTitle: string;
}

export const fetchMyYoutubeChannel = async (
  accessToken: string
): Promise<YoutubeChannelInfo> => {
  const response = await youtubeRequest<{
    items?: Array<{
      id?: string;
      snippet?: { title?: string };
    }>;
  }>("channels", {
    query: { part: "snippet", mine: "true" },
    accessToken,
  });

  const item = response.items?.[0];
  if (!item?.id) {
    throw new AppHttpError(
      400,
      "No YouTube channel is associated with this Google account"
    );
  }
  return {
    channelId: item.id,
    channelTitle: item.snippet?.title?.trim() || "",
  };
};

export interface YoutubeIngestionInfo {
  ingestionAddress: string;
  backupIngestionAddress: string;
  rtmpsIngestionAddress: string;
  rtmpsBackupIngestionAddress: string;
  streamName: string;
}

export interface CreatedYoutubeBroadcast {
  broadcastId: string;
  streamId: string;
  channelId: string;
  ingestion: YoutubeIngestionInfo;
  lifeCycleStatus: string;
  privacyStatus: string;
  enableEmbed: boolean;
}

const mapPrivacyToApi = (
  privacyStatus: "PUBLIC" | "UNLISTED" | "PRIVATE"
): "public" | "unlisted" | "private" =>
  privacyStatus === "PUBLIC"
    ? "public"
    : privacyStatus === "PRIVATE"
    ? "private"
    : "unlisted";

export const createYoutubeLiveBroadcast = async (input: {
  accessToken: string;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date | null;
  privacyStatus: "PUBLIC" | "UNLISTED" | "PRIVATE";
}): Promise<CreatedYoutubeBroadcast> => {
  const streamResponse = await youtubeRequest<{
    id?: string;
    cdn?: {
      ingestionInfo?: {
        ingestionAddress?: string;
        backupIngestionAddress?: string;
        rtmpsIngestionAddress?: string;
        rtmpsBackupIngestionAddress?: string;
        streamName?: string;
      };
    };
  }>("liveStreams", {
    method: "POST",
    query: { part: "snippet,cdn,contentDetails" },
    accessToken: input.accessToken,
    body: {
      snippet: {
        title: input.title.slice(0, 100),
        description: input.description.slice(0, 5000),
      },
      cdn: {
        frameRate: "30fps",
        ingestionType: "rtmp",
        resolution: "1080p",
      },
      contentDetails: { isReusable: false },
    },
  });

  if (!streamResponse.id) {
    throw new AppHttpError(502, "YouTube did not return a live stream id");
  }

  const broadcastResponse = await youtubeRequest<{
    id?: string;
    snippet?: { channelId?: string };
    status?: { lifeCycleStatus?: string; privacyStatus?: string };
    contentDetails?: { enableEmbed?: boolean };
  }>("liveBroadcasts", {
    method: "POST",
    query: { part: "snippet,status,contentDetails" },
    accessToken: input.accessToken,
    body: {
      snippet: {
        title: input.title.slice(0, 100),
        description: input.description.slice(0, 5000),
        scheduledStartTime: input.startsAt.toISOString(),
        ...(input.endsAt
          ? { scheduledEndTime: input.endsAt.toISOString() }
          : {}),
      },
      status: {
        privacyStatus: mapPrivacyToApi(input.privacyStatus),
        selfDeclaredMadeForKids: false,
      },
      contentDetails: {
        enableEmbed: true,
        enableDvr: true,
        recordFromStart: true,
        monitorStream: { enableMonitorStream: false },
      },
    },
  });

  if (!broadcastResponse.id) {
    throw new AppHttpError(502, "YouTube did not return a broadcast id");
  }

  await youtubeRequest<{ id?: string }>("liveBroadcasts/bind", {
    method: "POST",
    query: {
      part: "id,contentDetails",
      id: broadcastResponse.id,
      streamId: streamResponse.id,
    },
    accessToken: input.accessToken,
  });

  const info = streamResponse.cdn?.ingestionInfo;
  if (!info?.streamName || !info.ingestionAddress) {
    throw new AppHttpError(
      502,
      "YouTube did not return RTMP ingestion details for the live stream"
    );
  }

  return {
    broadcastId: broadcastResponse.id,
    streamId: streamResponse.id,
    channelId: broadcastResponse.snippet?.channelId ?? "",
    ingestion: {
      ingestionAddress: info.ingestionAddress ?? "",
      backupIngestionAddress: info.backupIngestionAddress ?? "",
      rtmpsIngestionAddress: info.rtmpsIngestionAddress ?? "",
      rtmpsBackupIngestionAddress: info.rtmpsBackupIngestionAddress ?? "",
      streamName: info.streamName,
    },
    lifeCycleStatus: broadcastResponse.status?.lifeCycleStatus ?? "created",
    privacyStatus: broadcastResponse.status?.privacyStatus ?? "unlisted",
    enableEmbed: broadcastResponse.contentDetails?.enableEmbed === true,
  };
};

export const updateYoutubeLiveBroadcast = async (input: {
  accessToken: string;
  broadcastId: string;
  title: string;
  description: string;
  startsAt: Date;
  endsAt: Date | null;
  privacyStatus: "PUBLIC" | "UNLISTED" | "PRIVATE";
}): Promise<{ lifeCycleStatus: string; privacyStatus: string }> => {
  const response = await youtubeRequest<{
    status?: { lifeCycleStatus?: string; privacyStatus?: string };
  }>("liveBroadcasts", {
    method: "PUT",
    query: { part: "snippet,status" },
    accessToken: input.accessToken,
    body: {
      id: input.broadcastId,
      snippet: {
        title: input.title.slice(0, 100),
        description: input.description.slice(0, 5000),
        scheduledStartTime: input.startsAt.toISOString(),
        ...(input.endsAt
          ? { scheduledEndTime: input.endsAt.toISOString() }
          : {}),
      },
      status: {
        privacyStatus: mapPrivacyToApi(input.privacyStatus),
        selfDeclaredMadeForKids: false,
      },
    },
  });
  return {
    lifeCycleStatus: response.status?.lifeCycleStatus ?? "created",
    privacyStatus: response.status?.privacyStatus ?? "unlisted",
  };
};

export const deleteYoutubeLiveBroadcast = async (input: {
  accessToken: string;
  broadcastId: string;
}): Promise<void> => {
  await youtubeRequest<Record<string, never>>("liveBroadcasts", {
    method: "DELETE",
    query: { id: input.broadcastId },
    accessToken: input.accessToken,
  });
};

export const deleteYoutubeLiveStream = async (input: {
  accessToken: string;
  streamId: string;
}): Promise<void> => {
  await youtubeRequest<Record<string, never>>("liveStreams", {
    method: "DELETE",
    query: { id: input.streamId },
    accessToken: input.accessToken,
  });
};

export const transitionYoutubeBroadcast = async (input: {
  accessToken: string;
  broadcastId: string;
  status: "testing" | "live" | "complete";
}): Promise<{ lifeCycleStatus: string }> => {
  const response = await youtubeRequest<{
    status?: { lifeCycleStatus?: string };
  }>("liveBroadcasts/transition", {
    method: "POST",
    query: {
      part: "status",
      broadcastStatus: input.status,
      id: input.broadcastId,
    },
    accessToken: input.accessToken,
  });
  return {
    lifeCycleStatus: response.status?.lifeCycleStatus ?? input.status,
  };
};

export interface YoutubeBroadcastStatus {
  id: string;
  lifeCycleStatus: string;
  privacyStatus: "PUBLIC" | "UNLISTED" | "PRIVATE";
  recordingStatus: string;
  boundStreamId: string;
  actualStartTime: string | null;
  actualEndTime: string | null;
  enableEmbed: boolean;
}

const normalizePrivacy = (value: unknown): "PUBLIC" | "UNLISTED" | "PRIVATE" => {
  const upper = typeof value === "string" ? value.toUpperCase() : "";
  if (upper === "PUBLIC" || upper === "UNLISTED" || upper === "PRIVATE") {
    return upper;
  }
  return "UNLISTED";
};

export const fetchYoutubeBroadcast = async (input: {
  accessToken: string;
  broadcastId: string;
}): Promise<YoutubeBroadcastStatus | null> => {
  const response = await youtubeRequest<{
    items?: Array<{
      id?: string;
      snippet?: { actualStartTime?: string; actualEndTime?: string };
      status?: {
        lifeCycleStatus?: string;
        privacyStatus?: string;
        recordingStatus?: string;
      };
      contentDetails?: {
        boundStreamId?: string;
        enableEmbed?: boolean;
      };
    }>;
  }>("liveBroadcasts", {
    query: {
      part: "snippet,status,contentDetails",
      id: input.broadcastId,
    },
    accessToken: input.accessToken,
  });

  const item = response.items?.[0];
  if (!item?.id) return null;
  return {
    id: item.id,
    lifeCycleStatus: item.status?.lifeCycleStatus ?? "created",
    privacyStatus: normalizePrivacy(item.status?.privacyStatus),
    recordingStatus: item.status?.recordingStatus ?? "notRecording",
    boundStreamId: item.contentDetails?.boundStreamId ?? "",
    actualStartTime: item.snippet?.actualStartTime ?? null,
    actualEndTime: item.snippet?.actualEndTime ?? null,
    enableEmbed: item.contentDetails?.enableEmbed === true,
  };
};

export interface YoutubeVideoMetadata {
  videoId: string;
  title: string;
  description: string;
  channelId: string;
  privacyStatus: "PUBLIC" | "UNLISTED" | "PRIVATE";
  embeddable: boolean;
  playbackSupported: boolean;
  playbackUnavailableReason: string;
  thumbnailUrl: string;
  durationSec: number;
  liveBroadcastContent: string;
  actualStartTime: string | null;
  actualEndTime: string | null;
}

export const parseIso8601DurationSeconds = (value: unknown): number => {
  if (typeof value !== "string") return 0;
  const match = value.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/
  );
  if (!match) return 0;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
};

export const fetchYoutubeVideoMetadata = async (input: {
  videoId: string;
  accessToken?: string;
  apiKey?: string;
}): Promise<YoutubeVideoMetadata> => {
  const response = await youtubeRequest<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        description?: string;
        channelId?: string;
        liveBroadcastContent?: string;
        thumbnails?: Record<string, { url?: string }>;
      };
      status?: {
        privacyStatus?: string;
        embeddable?: boolean;
      };
      contentDetails?: { duration?: string };
      liveStreamingDetails?: {
        actualStartTime?: string;
        actualEndTime?: string;
      };
    }>;
  }>("videos", {
    query: {
      part: "snippet,status,contentDetails,liveStreamingDetails",
      id: input.videoId,
    },
    accessToken: input.accessToken,
    apiKey: input.apiKey,
  });

  const item = response.items?.[0];
  if (!item?.id) {
    throw new AppHttpError(
      404,
      "YouTube video was not found or is not accessible with the configured credentials"
    );
  }

  const privacyStatus = normalizePrivacy(item.status?.privacyStatus);
  const embeddable = item.status?.embeddable === true;
  const playbackSupported = privacyStatus !== "PRIVATE" && embeddable;
  let playbackUnavailableReason = "";
  if (privacyStatus === "PRIVATE") {
    playbackUnavailableReason = YOUTUBE_PRIVATE_EMBED_REASON;
  } else if (!embeddable) {
    playbackUnavailableReason = YOUTUBE_EMBED_DISABLED_REASON;
  }

  const thumbnails = item.snippet?.thumbnails ?? {};
  const thumbnailUrl =
    thumbnails.maxres?.url ||
    thumbnails.high?.url ||
    thumbnails.medium?.url ||
    thumbnails.default?.url ||
    "";

  return {
    videoId: item.id,
    title: item.snippet?.title?.trim() || "",
    description: item.snippet?.description?.trim() || "",
    channelId: item.snippet?.channelId ?? "",
    privacyStatus,
    embeddable,
    playbackSupported,
    playbackUnavailableReason,
    thumbnailUrl,
    durationSec: parseIso8601DurationSeconds(item.contentDetails?.duration),
    liveBroadcastContent: item.snippet?.liveBroadcastContent ?? "none",
    actualStartTime: item.liveStreamingDetails?.actualStartTime ?? null,
    actualEndTime: item.liveStreamingDetails?.actualEndTime ?? null,
  };
};
