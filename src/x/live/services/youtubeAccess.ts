import { AppHttpError } from "../helpers";
import { getYoutubeApiKey } from "../helpers/youtube";
import { LiveCoreRepository } from "../repositories";
import { requireGoogleAccessToken } from "./google";

export interface YoutubeReadAuth {
  accessToken?: string;
  apiKey?: string;
  ownerUserId?: string;
}

/**
 * Resolves credentials for reading YouTube video/broadcast metadata. A linked
 * channel owner's OAuth token is preferred because it can read unlisted/private
 * videos; a plain API key is only used as a fallback for public/unlisted data.
 */
export const resolveYoutubeReadAuth = async (
  preferredUserIds: Array<string | null | undefined>
): Promise<YoutubeReadAuth> => {
  const tried = new Set<string>();
  let lastCredentialError: AppHttpError | null = null;

  for (const userId of preferredUserIds) {
    if (!userId || tried.has(userId)) continue;
    tried.add(userId);

    const account = await LiveCoreRepository.findGoogleAccountByUserId(userId);
    if (!account || account.revokedAt || !account.youtubeChannelId) continue;

    try {
      const { accessToken } = await requireGoogleAccessToken(userId);
      return { accessToken, ownerUserId: userId };
    } catch (error) {
      if (error instanceof AppHttpError) {
        lastCredentialError = error;
        continue;
      }
      throw error;
    }
  }

  const apiKey = getYoutubeApiKey();
  if (apiKey) return { apiKey };

  if (lastCredentialError) throw lastCredentialError;

  throw new AppHttpError(
    503,
    "No YouTube credentials are available. Link a Google/YouTube owner account or configure GOOGLE_YOUTUBE_API_KEY"
  );
};

export const requireYoutubeOwnerAccessToken = async (
  ownerUserId: string | null | undefined
): Promise<{ accessToken: string; ownerUserId: string }> => {
  if (!ownerUserId) {
    throw new AppHttpError(
      409,
      "This session has no linked YouTube owner account"
    );
  }
  const { accessToken } = await requireGoogleAccessToken(ownerUserId);
  return { accessToken, ownerUserId };
};
