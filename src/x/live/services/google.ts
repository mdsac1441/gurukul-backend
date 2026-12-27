import {
  AppHttpError,
  enforceRateLimit,
  formatGoogleStatus,
  isUniqueViolation,
} from "../helpers";
import { LiveCoreRepository } from "../repositories";
import { encryptLiveSecret, decryptLiveSecret } from "../helpers/encryption";
import {
  signGoogleOAuthState,
  verifyGoogleOAuthState,
  type OAuthActorType,
} from "../helpers/playbackToken";
import {
  buildGoogleAuthorizationUrl,
  exchangeGoogleAuthorizationCode,
  fetchMyYoutubeChannel,
  getGoogleOAuthConfig,
  isGoogleOAuthConfigured,
  refreshGoogleAccessToken,
  requireGoogleOAuthConfig,
  revokeGoogleToken,
  verifyGoogleIdToken,
  GOOGLE_OAUTH_SCOPES,
} from "../helpers/youtube";

const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";

const assertDatabaseBackedUser = async (userId: string) => {
  const user = await LiveCoreRepository.findUserById(userId);
  if (!user) {
    throw new AppHttpError(
      409,
      "Google account linking requires a database-backed user account. The shared environment admin cannot link Google accounts."
    );
  }
  if (user.status && user.status !== "ACTIVE") {
    throw new AppHttpError(403, "User account is not active");
  }
  return user;
};

export const getGoogleStatusService = async (userId: string) => {
  const [row, user] = await Promise.all([
    LiveCoreRepository.findGoogleAccountByUserId(userId),
    LiveCoreRepository.findUserById(userId),
  ]);
  return {
    ...formatGoogleStatus(row),
    canLink: Boolean(user),
    oauthConfigured: isGoogleOAuthConfigured(),
  };
};

export const getGoogleConnectUrlService = async (input: {
  userId: string;
  actorType: OAuthActorType;
}) => {
  enforceRateLimit("live:google-connect", input.userId, 20, 60_000);
  await assertDatabaseBackedUser(input.userId);
  if (!isGoogleOAuthConfigured()) {
    throw new AppHttpError(
      503,
      "Google OAuth is not configured on the server"
    );
  }
  const config = requireGoogleOAuthConfig();
  const state = await signGoogleOAuthState({
    userId: input.userId,
    actorType: input.actorType,
  });
  return {
    authUrl: buildGoogleAuthorizationUrl(config, state),
    state,
    redirectUri: config.redirectUri,
    scopes: [...GOOGLE_OAUTH_SCOPES],
    expiresInSeconds: 600,
  };
};

export const linkGoogleAccountService = async (input: {
  userId: string;
  actorType: OAuthActorType;
  code: string;
  state: string;
}) => {
  enforceRateLimit("live:google-link", input.userId, 20, 60_000);
  await assertDatabaseBackedUser(input.userId);

  const validState = await verifyGoogleOAuthState(input.state, {
    userId: input.userId,
    actorType: input.actorType,
  });
  if (!validState) {
    throw new AppHttpError(
      400,
      "Invalid or expired Google OAuth state; start the linking flow again"
    );
  }

  const tokens = await exchangeGoogleAuthorizationCode(input.code);
  if (!tokens.idToken) {
    throw new AppHttpError(
      400,
      "Google did not return an ID token. Ensure the openid scope is allowed."
    );
  }
  const identity = await verifyGoogleIdToken(tokens.idToken);

  if (!tokens.scope.includes(YOUTUBE_SCOPE)) {
    throw new AppHttpError(
      400,
      "YouTube permission was not granted. Reconnect and allow YouTube access."
    );
  }

  const [existingBySub, existingForUser] = await Promise.all([
    LiveCoreRepository.findGoogleAccountBySub(identity.sub),
    LiveCoreRepository.findGoogleAccountByUserId(input.userId),
  ]);

  if (existingBySub && existingBySub.userId !== input.userId) {
    throw new AppHttpError(
      409,
      "This Google account is already linked to another user"
    );
  }

  const channel = await fetchMyYoutubeChannel(tokens.accessToken);

  let refreshTokenEncrypted: string | null = null;
  if (tokens.refreshToken) {
    refreshTokenEncrypted = encryptLiveSecret(
      tokens.refreshToken,
      input.userId
    );
  } else if (
    existingForUser &&
    existingForUser.googleSub === identity.sub &&
    existingForUser.refreshTokenEncrypted &&
    !existingForUser.revokedAt
  ) {
    refreshTokenEncrypted = existingForUser.refreshTokenEncrypted;
  } else {
    throw new AppHttpError(
      400,
      "Google did not return a refresh token. Remove Gurukul's access in your Google account permissions and link again."
    );
  }

  let account: Awaited<ReturnType<typeof LiveCoreRepository.upsertGoogleAccount>>;
  try {
    account = await LiveCoreRepository.upsertGoogleAccount(input.userId, {
      userId: input.userId,
      googleSub: identity.sub,
      email: identity.email,
      name: identity.name,
      pictureUrl: identity.picture,
      scopes: tokens.scope,
      accessTokenEncrypted: encryptLiveSecret(tokens.accessToken, input.userId),
      refreshTokenEncrypted,
      tokenExpiresAt: tokens.expiresAt,
      youtubeChannelId: channel.channelId,
      youtubeChannelTitle: channel.channelTitle,
      revokedAt: null,
      lastSyncedAt: new Date(),
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppHttpError(
        409,
        "This Google account is already linked to another user"
      );
    }
    throw error;
  }

  return formatGoogleStatus(account);
};

export const unlinkGoogleAccountService = async (userId: string) => {
  enforceRateLimit("live:google-unlink", userId, 20, 60_000);
  const account = await LiveCoreRepository.findGoogleAccountByUserId(userId);
  if (!account) return { linked: false as const };

  const tokensToRevoke: string[] = [];
  if (account.refreshTokenEncrypted) {
    try {
      tokensToRevoke.push(
        decryptLiveSecret(account.refreshTokenEncrypted, userId)
      );
    } catch {
      /// Ignore decryption failures during local unlink.
    }
  }
  if (tokensToRevoke.length === 0) {
    try {
      tokensToRevoke.push(
        decryptLiveSecret(account.accessTokenEncrypted, userId)
      );
    } catch {
      /// Ignore decryption failures during local unlink.
    }
  }

  for (const token of tokensToRevoke) {
    await revokeGoogleToken(token);
  }

  await LiveCoreRepository.deleteGoogleAccountByUserId(userId);
  return { linked: false as const };
};

export const requireGoogleAccessToken = async (
  userId: string
): Promise<{ accessToken: string; account: Awaited<ReturnType<typeof LiveCoreRepository.findGoogleAccountByUserId>> }> => {
  const account = await LiveCoreRepository.findGoogleAccountByUserId(userId);
  if (!account) {
    throw new AppHttpError(
      409,
      "No linked Google/YouTube account found for this user"
    );
  }
  if (account.revokedAt) {
    throw new AppHttpError(
      409,
      "The linked Google account was revoked; re-link the Google account"
    );
  }

  const needsRefresh =
    !account.tokenExpiresAt ||
    account.tokenExpiresAt.getTime() - 60_000 <= Date.now();

  if (!needsRefresh) {
    return {
      accessToken: decryptLiveSecret(account.accessTokenEncrypted, userId),
      account,
    };
  }

  if (!account.refreshTokenEncrypted) {
    throw new AppHttpError(
      409,
      "The Google connection cannot be refreshed; re-link the Google account"
    );
  }

  try {
    const refreshToken = decryptLiveSecret(
      account.refreshTokenEncrypted,
      userId
    );
    const refreshed = await refreshGoogleAccessToken(refreshToken);
    const updated = await LiveCoreRepository.updateGoogleTokens(userId, {
      accessTokenEncrypted: encryptLiveSecret(
        refreshed.accessToken,
        userId
      ),
      ...(refreshed.refreshToken
        ? {
            refreshTokenEncrypted: encryptLiveSecret(
              refreshed.refreshToken,
              userId
            ),
          }
        : {}),
      tokenExpiresAt: refreshed.expiresAt,
      ...(refreshed.scope.length > 0 ? { scopes: refreshed.scope } : {}),
      revokedAt: null,
    });
    return {
      accessToken: refreshed.accessToken,
      account: updated ?? account,
    };
  } catch (error) {
    try {
      await LiveCoreRepository.markGoogleAccountRevoked(userId);
    } catch {
      /// Best-effort status update.
    }
    if (error instanceof AppHttpError) throw error;
    throw new AppHttpError(
      409,
      "Google account authorization expired or was revoked; re-link the account"
    );
  }
};

export const getGoogleOAuthConfigForStatus = () => getGoogleOAuthConfig();
