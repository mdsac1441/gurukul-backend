import {
  AppHttpError,
  adminActorUserId,
  assertAdminPermission,
  buildYoutubeEmbedUrl,
  ensurePatchNotEmpty,
  ensureUuid,
  formatPagination,
  formatRecordingAdmin,
  isUniqueViolation,
  normalizeYouTubeVideoId,
  optionalCleanText,
  parseOptionalDateField,
  parsePaginationQuery,
  requiredCleanText,
  YOUTUBE_EMBED_DISABLED_REASON,
  YOUTUBE_PRIVATE_EMBED_REASON,
  type AdminContext,
} from "../helpers";
import {
  fetchYoutubeVideoMetadata,
  type YoutubeVideoMetadata,
} from "../helpers/youtube";
import type {
  AdminRecordingListQuery,
  RecordingCreateBody,
  RecordingPatchBody,
  RecordingRejectBody,
} from "../types";
import {
  LiveCoreRepository,
  LiveRecordingRepository,
} from "../repositories";
import { resolveYoutubeReadAuth } from "./youtubeAccess";

const manage = (admin: AdminContext) =>
  assertAdminPermission(admin, "live:manage");

type RecordingRow = NonNullable<
  Awaited<ReturnType<typeof LiveRecordingRepository.findRecordingById>>
>;

const requireRecording = async (recordingId: string): Promise<RecordingRow> => {
  const id = ensureUuid(recordingId, "recordingId");
  const recording = await LiveRecordingRepository.findRecordingById(id);
  if (!recording) throw new AppHttpError(404, "Recording not found");
  return recording;
};

const recordingUnsupportedReason = (metadata: YoutubeVideoMetadata): string => {
  if (metadata.privacyStatus === "PRIVATE") {
    return YOUTUBE_PRIVATE_EMBED_REASON;
  }
  return (
    metadata.playbackUnavailableReason || YOUTUBE_EMBED_DISABLED_REASON
  );
};

const formatAdminRecording = (recording: RecordingRow) => {
  const supported =
    recording.status === "APPROVED" &&
    recording.privacyStatus !== "PRIVATE" &&
    recording.embeddingEnabled;
  return {
    ...formatRecordingAdmin(recording),
    playbackSupported: supported,
    playbackUnavailableReason:
      recording.privacyStatus === "PRIVATE"
        ? YOUTUBE_PRIVATE_EMBED_REASON
        : !recording.embeddingEnabled
        ? YOUTUBE_EMBED_DISABLED_REASON
        : recording.status !== "APPROVED"
        ? "Recording is not approved for student playback yet"
        : "",
    playbackEmbedUrl:
      recording.privacyStatus !== "PRIVATE" && recording.embeddingEnabled
        ? buildYoutubeEmbedUrl(recording.youtubeVideoId)
        : null,
  };
};

const metadataFields = (metadata: YoutubeVideoMetadata) => ({
  thumbnailUrl: metadata.thumbnailUrl.slice(0, 1000),
  durationSec: Math.max(0, metadata.durationSec),
  privacyStatus: metadata.privacyStatus,
  embeddingEnabled: metadata.embeddable,
});

const readVideoMetadata = async (
  admin: AdminContext,
  videoId: string,
  sessionId: string | null
) => {
  const session = sessionId
    ? await LiveCoreRepository.findSessionById(sessionId)
    : null;
  const auth = await resolveYoutubeReadAuth([
    session?.youtubeOwnerUserId,
    adminActorUserId(admin),
  ]);
  return fetchYoutubeVideoMetadata({ videoId, ...auth });
};

export const listAdminRecordingsService = async (
  admin: AdminContext,
  query: AdminRecordingListQuery
) => {
  manage(admin);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } = await LiveRecordingRepository.listAdminRecordings({
    courseId: query.courseId
      ? ensureUuid(query.courseId, "courseId")
      : undefined,
    sessionId: query.sessionId
      ? ensureUuid(query.sessionId, "sessionId")
      : undefined,
    status: query.status,
    page,
    limit,
  });
  return {
    recordings: rows.map(formatAdminRecording),
    pagination: formatPagination(page, limit, total),
  };
};

export const getAdminRecordingService = async (
  admin: AdminContext,
  recordingId: string
) => {
  manage(admin);
  const recording = await requireRecording(recordingId);
  return formatAdminRecording(recording);
};

export const createAdminRecordingService = async (
  admin: AdminContext,
  body: RecordingCreateBody
) => {
  manage(admin);
  const sessionId = ensureUuid(body.sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(sessionId);
  if (!session) throw new AppHttpError(404, "Live session not found");
  const youtubeVideoId = normalizeYouTubeVideoId(body.youtubeVideoId);

  const duplicate =
    await LiveRecordingRepository.findRecordingBySessionAndVideo(
      session.id,
      youtubeVideoId
    );
  if (duplicate) {
    throw new AppHttpError(
      409,
      "This YouTube video is already attached as a recording for the session"
    );
  }

  const metadata = await readVideoMetadata(admin, youtubeVideoId, session.id);
  const title =
    body.title !== undefined
      ? requiredCleanText(body.title, "title", 255, { allowNewlines: false })
      : (metadata.title.trim().slice(0, 255) ||
        session.title.slice(0, 255) ||
        "Live class recording");
  const description =
    body.description !== undefined
      ? optionalCleanText(body.description, "description", 20_000)
      : optionalCleanText(
          metadata.description.slice(0, 20_000),
          "description",
          20_000
        );
  const availableFrom =
    parseOptionalDateField(body.availableFrom, "availableFrom") ?? null;
  const availableUntil =
    parseOptionalDateField(body.availableUntil, "availableUntil") ?? null;
  if (
    availableFrom &&
    availableUntil &&
    availableUntil.getTime() <= availableFrom.getTime()
  ) {
    throw new AppHttpError(400, "availableUntil must be after availableFrom");
  }
  if (availableUntil && availableUntil.getTime() <= Date.now()) {
    throw new AppHttpError(400, "availableUntil must be in the future");
  }

  let recording: RecordingRow;
  try {
    recording = await LiveRecordingRepository.createRecording({
      sessionId: session.id,
      courseId: session.courseId,
      title,
      description,
      provider: "YOUTUBE",
      youtubeVideoId,
      ...metadataFields(metadata),
      status: "PENDING",
      availableFrom,
      availableUntil,
      submittedByUserId: adminActorUserId(admin),
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppHttpError(
        409,
        "This YouTube video is already attached as a recording for the session"
      );
    }
    throw error;
  }
  return {
    ...formatAdminRecording(recording),
    youtubeVerified: true,
    verifyWarning: metadata.playbackSupported
      ? null
      : recordingUnsupportedReason(metadata),
  };
};

export const updateAdminRecordingService = async (
  admin: AdminContext,
  recordingId: string,
  body: RecordingPatchBody
) => {
  manage(admin);
  const recording = await requireRecording(recordingId);
  ensurePatchNotEmpty(body as Record<string, unknown>);

  const values: Record<string, unknown> = {};
  if (body.title !== undefined) {
    values.title = requiredCleanText(body.title, "title", 255, {
      allowNewlines: false,
    });
  }
  if (body.description !== undefined) {
    values.description = optionalCleanText(
      body.description,
      "description",
      20_000
    );
  }
  if (body.availableFrom !== undefined) {
    values.availableFrom =
      parseOptionalDateField(body.availableFrom, "availableFrom") ?? null;
  }
  if (body.availableUntil !== undefined) {
    values.availableUntil =
      parseOptionalDateField(body.availableUntil, "availableUntil") ?? null;
  }

  const finalFrom =
    values.availableFrom !== undefined
      ? (values.availableFrom as Date | null)
      : recording.availableFrom;
  const finalUntil =
    values.availableUntil !== undefined
      ? (values.availableUntil as Date | null)
      : recording.availableUntil;
  if (
    finalFrom &&
    finalUntil &&
    finalUntil.getTime() <= finalFrom.getTime()
  ) {
    throw new AppHttpError(400, "availableUntil must be after availableFrom");
  }
  if (
    body.availableUntil !== undefined &&
    finalUntil &&
    finalUntil.getTime() <= Date.now()
  ) {
    throw new AppHttpError(400, "availableUntil must be in the future");
  }

  const availabilityChanged =
    body.availableFrom !== undefined || body.availableUntil !== undefined;
  const updated = await LiveRecordingRepository.updateRecording(
    recording.id,
    values
  );
  if (!updated) throw new AppHttpError(404, "Recording not found");
  if (availabilityChanged && updated.status === "APPROVED") {
    await LiveCoreRepository.closeOpenPlaybackSessionsForRecording(
      updated.id
    );
  }
  return formatAdminRecording(updated);
};

export const verifyAdminRecordingService = async (
  admin: AdminContext,
  recordingId: string
) => {
  manage(admin);
  const recording = await requireRecording(recordingId);
  const metadata = await readVideoMetadata(
    admin,
    recording.youtubeVideoId,
    recording.sessionId
  );
  const fields: Record<string, unknown> = metadataFields(metadata);
  let resetToPending = false;
  if (!metadata.playbackSupported && recording.status === "APPROVED") {
    fields.status = "PENDING";
    fields.approvedByUserId = null;
    fields.approvedAt = null;
    fields.rejectedByUserId = null;
    fields.rejectedAt = null;
    fields.rejectionReason = null;
    resetToPending = true;
  }
  const updated = await LiveRecordingRepository.updateRecording(
    recording.id,
    fields
  );
  if (!updated) throw new AppHttpError(404, "Recording not found");
  if (resetToPending) {
    await LiveCoreRepository.closeOpenPlaybackSessionsForRecording(updated.id);
  }
  return {
    ...formatAdminRecording(updated),
    verifiedAt: new Date().toISOString(),
    youtubePlaybackSupported: metadata.playbackSupported,
    youtubePlaybackUnavailableReason: metadata.playbackSupported
      ? ""
      : recordingUnsupportedReason(metadata),
    approvalRevoked: resetToPending,
  };
};

export const approveAdminRecordingService = async (
  admin: AdminContext,
  recordingId: string
) => {
  manage(admin);
  const recording = await requireRecording(recordingId);
  const metadata = await readVideoMetadata(
    admin,
    recording.youtubeVideoId,
    recording.sessionId
  );

  if (!metadata.playbackSupported) {
    const fields: Record<string, unknown> = metadataFields(metadata);
    const wasApproved = recording.status === "APPROVED";
    if (wasApproved) {
      fields.status = "PENDING";
      fields.approvedByUserId = null;
      fields.approvedAt = null;
      fields.rejectedByUserId = null;
      fields.rejectedAt = null;
      fields.rejectionReason = null;
    }
    const refreshed = await LiveRecordingRepository.updateRecording(
      recording.id,
      fields
    );
    if (wasApproved) {
      await LiveCoreRepository.closeOpenPlaybackSessionsForRecording(
        recording.id
      );
    }
    if (refreshed && refreshed.status === "APPROVED") {
      throw new AppHttpError(409, "Recording could not be approved");
    }
    throw new AppHttpError(
      409,
      recordingUnsupportedReason(metadata)
    );
  }

  if (
    recording.availableUntil &&
    recording.availableUntil.getTime() <= Date.now()
  ) {
    throw new AppHttpError(
      400,
      "Recording availability window has ended; update availableUntil before approving"
    );
  }

  const updated = await LiveRecordingRepository.updateRecording(
    recording.id,
    {
      ...metadataFields(metadata),
      embeddingEnabled: true,
      status: "APPROVED",
      approvedByUserId: adminActorUserId(admin),
      approvedAt: new Date(),
      rejectedByUserId: null,
      rejectedAt: null,
      rejectionReason: null,
    }
  );
  if (!updated) throw new AppHttpError(404, "Recording not found");
  return formatAdminRecording(updated);
};

export const rejectAdminRecordingService = async (
  admin: AdminContext,
  recordingId: string,
  body: RecordingRejectBody
) => {
  manage(admin);
  const recording = await requireRecording(recordingId);
  const reason = requiredCleanText(body.reason, "reason", 500);
  const updated = await LiveRecordingRepository.updateRecording(
    recording.id,
    {
      status: "REJECTED",
      rejectedByUserId: adminActorUserId(admin),
      rejectedAt: new Date(),
      rejectionReason: reason,
      approvedByUserId: null,
      approvedAt: null,
    }
  );
  if (!updated) throw new AppHttpError(404, "Recording not found");
  await LiveCoreRepository.closeOpenPlaybackSessionsForRecording(updated.id);
  return formatAdminRecording(updated);
};

export const deleteAdminRecordingService = async (
  admin: AdminContext,
  recordingId: string
) => {
  manage(admin);
  const recording = await requireRecording(recordingId);
  const now = new Date();
  await LiveRecordingRepository.updateRecording(recording.id, {
    deletedAt: now,
    approvedByUserId: null,
    approvedAt: null,
  });
  await LiveCoreRepository.closeOpenPlaybackSessionsForRecording(
    recording.id,
    now
  );
  return { id: recording.id, deleted: true as const };
};
