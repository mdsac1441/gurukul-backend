import {
  assertAdminPermission,
  adminActorUserId,
  AppHttpError,
  assertDateRange,
  ensurePatchNotEmpty,
  ensureUuid,
  formatSessionAdmin,
  isUniqueViolation,
  normalizePrivacyStatus,
  normalizeYouTubeVideoId,
  optionalCleanText,
  parseCursorDate,
  parseOptionalDateField,
  parsePaginationQuery,
  requiredCleanText,
  formatPagination,
  YOUTUBE_EMBED_DISABLED_REASON,
  YOUTUBE_PRIVATE_EMBED_REASON,
  type AdminContext,
} from "../helpers";
import type {
  SessionListQuery,
  SessionCreateBody,
  SessionPatchBody,
  FacultyAssignmentCreateBody,
  FacultyAssignmentPatchBody,
} from "../types";
import {
  createYoutubeLiveBroadcast,
  deleteYoutubeLiveBroadcast,
  deleteYoutubeLiveStream,
  fetchYoutubeBroadcast,
  fetchYoutubeVideoMetadata,
  transitionYoutubeBroadcast,
  updateYoutubeLiveBroadcast,
  type YoutubeVideoMetadata,
} from "../helpers/youtube";
import {
  LiveCoreRepository,
  LiveEngagementRepository,
} from "../repositories";
import { requireGoogleAccessToken } from "./google";
import {
  requireYoutubeOwnerAccessToken,
  resolveYoutubeReadAuth,
} from "./youtubeAccess";

const manage = (admin: AdminContext) =>
  assertAdminPermission(admin, "live:manage");

const ensureSession = async (sessionId: string) => {
  const id = ensureUuid(sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(id);
  if (!session) throw new AppHttpError(404, "Live session not found");
  return session;
};

const formatAssignment = (row: Awaited<ReturnType<typeof LiveCoreRepository.listSessionFaculty>>[number]) => ({
  id: row.assignment.id,
  sessionId: row.assignment.sessionId,
  facultyId: row.assignment.facultyId,
  userId: row.assignment.userId,
  role: row.assignment.role,
  isPrimary: row.assignment.isPrimary,
  assignedByUserId: row.assignment.assignedByUserId,
  assignedAt: row.assignment.assignedAt.toISOString(),
  faculty: row.faculty?.id
    ? {
        id: row.faculty.id,
        name: row.faculty.name,
        title: row.faculty.title,
        avatarUrl: row.faculty.avatarUrl,
      }
    : null,
  user: row.user?.id
    ? {
        id: row.user.id,
        nickName: row.user.nickName,
        email: row.user.email,
      }
    : null,
});

export const listAdminSessionsService = async (
  admin: AdminContext,
  query: SessionListQuery
) => {
  manage(admin);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const from = parseCursorDate(query.from ?? null);
  const to = parseCursorDate(query.to ?? null);
  if (from && to && from.getTime() > to.getTime()) {
    throw new AppHttpError(400, "from must be before or equal to to");
  }
  const filter = {
    courseId: query.courseId ? ensureUuid(query.courseId, "courseId") : undefined,
    status: query.status,
    search: query.search,
    from: from ?? undefined,
    to: to ?? undefined,
    page,
    limit,
  };
  const { rows, total } = await LiveCoreRepository.listAdminSessions(filter);
  return {
    sessions: rows.map((row) => formatSessionAdmin(row)),
    pagination: formatPagination(page, limit, total),
  };
};

export const getAdminSessionService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  const facultyRows = await LiveCoreRepository.listSessionFaculty(session.id);
  return formatSessionAdmin(session, {
    faculty: facultyRows.map(formatAssignment),
  });
};

const buildVideoMetadataSnapshot = (metadata: YoutubeVideoMetadata) => ({
  videoId: metadata.videoId,
  title: metadata.title,
  description: metadata.description,
  channelId: metadata.channelId,
  privacyStatus: metadata.privacyStatus,
  embeddable: metadata.embeddable,
  durationSec: metadata.durationSec,
  liveBroadcastContent: metadata.liveBroadcastContent,
  verifiedAt: new Date().toISOString(),
});

const mergeMetadata = (
  existing: Record<string, unknown> | null,
  patch: Record<string, unknown>
): Record<string, unknown> => ({ ...(existing ?? {}), ...patch });

const playbackFieldsFromVideo = (
  metadata: YoutubeVideoMetadata,
  existingMetadata: Record<string, unknown> | null
) => ({
  youtubeVideoId: metadata.videoId,
  privacyStatus: metadata.privacyStatus,
  youtubeChannelId: metadata.channelId || null,
  playbackSupported: metadata.playbackSupported,
  playbackUnavailableReason: metadata.playbackSupported
    ? ""
    : metadata.playbackUnavailableReason,
  metadata: mergeMetadata(existingMetadata, {
    youtubeVideo: buildVideoMetadataSnapshot(metadata),
  }),
});

export const createAdminSessionService = async (
  admin: AdminContext,
  input: SessionCreateBody
) => {
  manage(admin);

  const courseId = ensureUuid(input.courseId, "courseId");
  const course = await LiveCoreRepository.findCourseById(courseId);
  if (!course) throw new AppHttpError(404, "Course not found");

  let subjectId: string | null = null;
  if (input.subjectId !== undefined && input.subjectId !== null) {
    subjectId = ensureUuid(input.subjectId, "subjectId");
    const subject = await LiveCoreRepository.findSubjectById(subjectId);
    if (!subject || subject.courseId !== courseId) {
      throw new AppHttpError(400, "Subject does not belong to the selected course");
    }
  }

  const title = requiredCleanText(input.title, "title", 255, {
    allowNewlines: false,
  });
  const description = optionalCleanText(input.description, "description", 20_000);
  const privacyStatus = normalizePrivacyStatus(input.privacyStatus) ?? "UNLISTED";
  const startsAt = parseOptionalDateField(input.startsAt, "startsAt");
  if (!startsAt) throw new AppHttpError(400, "startsAt is required");
  const endsAt = parseOptionalDateField(input.endsAt, "endsAt");
  assertDateRange(startsAt, endsAt, "startsAt", "endsAt");
  if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw new AppHttpError(400, "endsAt must be after startsAt");
  }

  let youtubeFields: Record<string, unknown> = {
    youtubeVideoId: null,
    playbackSupported: false,
    playbackUnavailableReason:
      "No YouTube video or broadcast is attached yet",
    metadata: null,
  };

  if (input.youtubeVideoId !== undefined && input.youtubeVideoId !== null) {
    const videoId = normalizeYouTubeVideoId(input.youtubeVideoId);
    if (
      input.privacyStatus !== undefined &&
      normalizePrivacyStatus(input.privacyStatus) !== undefined
    ) {
      const requested = normalizePrivacyStatus(input.privacyStatus);
      const auth = await resolveYoutubeReadAuth([adminActorUserId(admin)]);
      const metadata = await fetchYoutubeVideoMetadata({ videoId, ...auth });
      if (requested !== metadata.privacyStatus) {
        throw new AppHttpError(
          400,
          "privacyStatus must match the attached YouTube video's actual privacy status"
        );
      }
      youtubeFields = playbackFieldsFromVideo(metadata, {
        youtubeVideo: buildVideoMetadataSnapshot(metadata),
      });
    } else {
      const auth = await resolveYoutubeReadAuth([adminActorUserId(admin)]);
      const metadata = await fetchYoutubeVideoMetadata({ videoId, ...auth });
      /// Private/non-embeddable videos are persisted with playbackSupported
      /// false and an explicit reason; they stay in DRAFT and cannot be started.
      youtubeFields = playbackFieldsFromVideo(metadata, {
        youtubeVideo: buildVideoMetadataSnapshot(metadata),
      });
    }
  }

  const session = await LiveCoreRepository.createSession({
    courseId,
    subjectId,
    title,
    description,
    privacyStatus:
      input.youtubeVideoId !== undefined && input.youtubeVideoId !== null
        ? (youtubeFields.privacyStatus as "PUBLIC" | "UNLISTED" | "PRIVATE")
        : privacyStatus,
    status: "DRAFT",
    startsAt,
    endsAt: endsAt ?? null,
    createdByUserId: adminActorUserId(admin),
    ...youtubeFields,
  });

  return formatSessionAdmin(session, { faculty: [] });
};

export const updateAdminSessionService = async (
  admin: AdminContext,
  sessionId: string,
  input: SessionPatchBody
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status !== "DRAFT" && session.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      "Only draft or scheduled sessions can be updated"
    );
  }

  ensurePatchNotEmpty(input as Record<string, unknown>);
  const values: Record<string, unknown> = {};

  if (input.subjectId !== undefined) {
    if (input.subjectId === null) {
      values.subjectId = null;
    } else {
      const subjectId = ensureUuid(input.subjectId, "subjectId");
      const subject = await LiveCoreRepository.findSubjectById(subjectId);
      if (!subject || subject.courseId !== session.courseId) {
        throw new AppHttpError(
          400,
          "Subject does not belong to the session's course"
        );
      }
      values.subjectId = subjectId;
    }
  }
  if (input.title !== undefined) {
    values.title = requiredCleanText(input.title, "title", 255, {
      allowNewlines: false,
    });
  }
  if (input.description !== undefined) {
    values.description = optionalCleanText(
      input.description,
      "description",
      20_000
    );
  }
  if (input.startsAt !== undefined) {
    const startsAt = parseOptionalDateField(input.startsAt, "startsAt");
    if (!startsAt) throw new AppHttpError(400, "startsAt cannot be null");
    values.startsAt = startsAt;
  }
  if (input.endsAt !== undefined) {
    values.endsAt = parseOptionalDateField(input.endsAt, "endsAt");
  }
  if (input.privacyStatus !== undefined) {
    const normalized = normalizePrivacyStatus(input.privacyStatus);
    if (!normalized) {
      throw new AppHttpError(400, "Invalid privacyStatus");
    }
    if (
      (session.youtubeBroadcastId || session.youtubeVideoId) &&
      normalized !== session.privacyStatus
    ) {
      throw new AppHttpError(
        409,
        "privacyStatus is controlled by the attached YouTube video or broadcast"
      );
    }
    values.privacyStatus = normalized;
  }

  const finalStartsAt =
    (values.startsAt as Date | undefined) ?? session.startsAt;
  const finalEndsAt =
    values.endsAt !== undefined ? (values.endsAt as Date | null) : session.endsAt;
  if (finalEndsAt && finalEndsAt.getTime() <= finalStartsAt.getTime()) {
    throw new AppHttpError(400, "endsAt must be after startsAt");
  }

  const finalTitle = (values.title as string | undefined) ?? session.title;
  const finalDescription =
    (values.description as string | undefined) ?? session.description;
  const shouldSyncYoutubeBroadcast =
    Boolean(session.youtubeBroadcastId) &&
    (values.title !== undefined ||
      values.description !== undefined ||
      values.startsAt !== undefined ||
      values.endsAt !== undefined);

  if (shouldSyncYoutubeBroadcast) {
    const { accessToken } = await requireYoutubeOwnerAccessToken(
      session.youtubeOwnerUserId
    );
    await updateYoutubeLiveBroadcast({
      accessToken,
      broadcastId: session.youtubeBroadcastId!,
      title: finalTitle,
      description: finalDescription,
      startsAt: finalStartsAt,
      endsAt: finalEndsAt,
      privacyStatus: session.privacyStatus as
        | "PUBLIC"
        | "UNLISTED"
        | "PRIVATE",
    });
  }

  const updated = await LiveCoreRepository.updateSession(session.id, values);
  if (!updated) throw new AppHttpError(404, "Live session not found");
  const facultyRows = await LiveCoreRepository.listSessionFaculty(session.id);
  return formatSessionAdmin(updated, {
    faculty: facultyRows.map(formatAssignment),
  });
};

export const syncAdminSessionVideoService = async (
  admin: AdminContext,
  sessionId: string,
  youtubeVideoId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status !== "DRAFT" && session.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      "Only draft or scheduled sessions can have their YouTube video changed"
    );
  }
  if (session.youtubeBroadcastId) {
    throw new AppHttpError(
      409,
      "This session already has an app-managed YouTube broadcast"
    );
  }

  const videoId = normalizeYouTubeVideoId(youtubeVideoId);
  const auth = await resolveYoutubeReadAuth([
    session.youtubeOwnerUserId,
    adminActorUserId(admin),
  ]);
  const metadata = await fetchYoutubeVideoMetadata({ videoId, ...auth });
  const fields = playbackFieldsFromVideo(metadata, session.metadata);

  if (session.status === "SCHEDULED" && !metadata.playbackSupported) {
    throw new AppHttpError(
      409,
      metadata.playbackUnavailableReason ||
        "This YouTube video cannot be embedded for students"
    );
  }

  const updated = await LiveCoreRepository.updateSession(session.id, fields);
  if (!updated) throw new AppHttpError(404, "Live session not found");
  return formatSessionAdmin(updated);
};

export const createAdminSessionBroadcastService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status !== "DRAFT" && session.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      "Only draft or scheduled sessions can create a YouTube broadcast"
    );
  }
  if (session.youtubeBroadcastId) {
    throw new AppHttpError(
      409,
      "This session already has an associated YouTube broadcast"
    );
  }
  if (admin.source !== "db") {
    throw new AppHttpError(
      409,
      "YouTube broadcasts must be created by a database-backed admin account with a linked Google/YouTube account"
    );
  }
  if (session.privacyStatus === "PRIVATE") {
    throw new AppHttpError(
      409,
      `Private YouTube live broadcasts are not supported for student playback. ${YOUTUBE_PRIVATE_EMBED_REASON}`
    );
  }

  const { accessToken } = await requireGoogleAccessToken(admin.userId);
  const account = await LiveCoreRepository.findGoogleAccountByUserId(
    admin.userId
  );
  const created = await createYoutubeLiveBroadcast({
    accessToken,
    title: session.title,
    description: session.description,
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    privacyStatus: session.privacyStatus,
  });

  const privacyStatus =
    created.privacyStatus.toLowerCase() === "private"
      ? "PRIVATE"
      : created.privacyStatus.toLowerCase() === "public"
      ? "PUBLIC"
      : "UNLISTED";
  const playbackSupported = privacyStatus !== "PRIVATE" && created.enableEmbed;
  const playbackUnavailableReason = playbackSupported
    ? ""
    : privacyStatus === "PRIVATE"
    ? YOUTUBE_PRIVATE_EMBED_REASON
    : YOUTUBE_EMBED_DISABLED_REASON;

  const broadcastMetadata = {
    broadcastId: created.broadcastId,
    streamId: created.streamId,
    channelId: created.channelId || account?.youtubeChannelId || "",
    lifeCycleStatus: created.lifeCycleStatus,
    privacyStatus,
    enableEmbed: created.enableEmbed,
    createdAt: new Date().toISOString(),
  };

  const updated = await LiveCoreRepository.updateSession(session.id, {
    youtubeVideoId: created.broadcastId,
    youtubeBroadcastId: created.broadcastId,
    youtubeStreamId: created.streamId,
    youtubeChannelId:
      created.channelId || account?.youtubeChannelId || session.youtubeChannelId,
    youtubeOwnerUserId: admin.userId,
    privacyStatus,
    playbackSupported,
    playbackUnavailableReason,
    metadata: mergeMetadata(session.metadata, {
      youtubeIngestion: created.ingestion,
      youtubeBroadcast: broadcastMetadata,
    }),
  });
  if (!updated) throw new AppHttpError(404, "Live session not found");

  return formatSessionAdmin(updated, {
    youtubeBroadcast: broadcastMetadata,
  });
};

export const scheduleAdminSessionService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status !== "DRAFT" && session.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      "Only draft or scheduled sessions can be scheduled"
    );
  }

  const values: Record<string, unknown> = {};

  if (session.youtubeBroadcastId) {
    const { accessToken } = await requireYoutubeOwnerAccessToken(
      session.youtubeOwnerUserId
    );
    const broadcast = await fetchYoutubeBroadcast({
      accessToken,
      broadcastId: session.youtubeBroadcastId,
    });
    if (!broadcast) {
      throw new AppHttpError(
        404,
        "YouTube broadcast not found or not accessible with the linked owner account"
      );
    }
    if (
      broadcast.lifeCycleStatus === "complete" ||
      broadcast.lifeCycleStatus === "revoked"
    ) {
      throw new AppHttpError(409, "YouTube broadcast has already ended");
    }
    const supported =
      broadcast.privacyStatus !== "PRIVATE" && broadcast.enableEmbed;
    const reason = supported
      ? ""
      : broadcast.privacyStatus === "PRIVATE"
      ? YOUTUBE_PRIVATE_EMBED_REASON
      : YOUTUBE_EMBED_DISABLED_REASON;
    if (!supported) {
      await LiveCoreRepository.updateSession(session.id, {
        privacyStatus: broadcast.privacyStatus,
        playbackSupported: false,
        playbackUnavailableReason: reason,
      });
      throw new AppHttpError(409, reason);
    }
    values.privacyStatus = broadcast.privacyStatus;
    values.playbackSupported = true;
    values.playbackUnavailableReason = "";
  } else if (session.youtubeVideoId) {
    const auth = await resolveYoutubeReadAuth([
      session.youtubeOwnerUserId,
      adminActorUserId(admin),
    ]);
    const metadata = await fetchYoutubeVideoMetadata({
      videoId: session.youtubeVideoId,
      ...auth,
    });
    const fields = playbackFieldsFromVideo(metadata, session.metadata);
    if (!metadata.playbackSupported) {
      await LiveCoreRepository.updateSession(session.id, fields);
      throw new AppHttpError(
        409,
        metadata.playbackUnavailableReason ||
          "This YouTube video cannot be embedded for students"
      );
    }
    Object.assign(values, fields);
  } else {
    throw new AppHttpError(
      409,
      "Attach a verified YouTube video or create a YouTube broadcast before scheduling"
    );
  }

  const updated = await LiveCoreRepository.updateSessionWithStatus(
    session.id,
    session.status,
    { ...values, status: "SCHEDULED" }
  );
  if (!updated) {
    throw new AppHttpError(
      409,
      "Session status changed concurrently; refresh and try again"
    );
  }
  return formatSessionAdmin(updated);
};

export const startAdminSessionService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      session.status === "LIVE"
        ? "Session is already live"
        : "Session must be scheduled before it can be started"
    );
  }

  const values: Record<string, unknown> = {
    status: "LIVE",
    actualStartedAt: new Date(),
    actualEndedAt: null,
  };
  const now = new Date();

  if (session.youtubeBroadcastId) {
    const { accessToken } = await requireYoutubeOwnerAccessToken(
      session.youtubeOwnerUserId
    );
    const broadcast = await fetchYoutubeBroadcast({
      accessToken,
      broadcastId: session.youtubeBroadcastId,
    });
    if (!broadcast) {
      throw new AppHttpError(
        404,
        "YouTube broadcast not found or not accessible with the linked owner account"
      );
    }
    if (
      broadcast.lifeCycleStatus === "complete" ||
      broadcast.lifeCycleStatus === "revoked"
    ) {
      throw new AppHttpError(409, "YouTube broadcast has already ended");
    }
    if (broadcast.privacyStatus === "PRIVATE" || !broadcast.enableEmbed) {
      const reason =
        broadcast.privacyStatus === "PRIVATE"
          ? YOUTUBE_PRIVATE_EMBED_REASON
          : YOUTUBE_EMBED_DISABLED_REASON;
      await LiveCoreRepository.updateSession(session.id, {
        privacyStatus: broadcast.privacyStatus,
        playbackSupported: false,
        playbackUnavailableReason: reason,
      });
      throw new AppHttpError(409, reason);
    }

    const metadata = await fetchYoutubeVideoMetadata({
      videoId: session.youtubeVideoId ?? broadcast.id,
      accessToken,
    });
    if (!metadata.playbackSupported) {
      const fields = playbackFieldsFromVideo(metadata, session.metadata);
      await LiveCoreRepository.updateSession(session.id, fields);
      throw new AppHttpError(
        409,
        metadata.playbackUnavailableReason ||
          "This YouTube video cannot be embedded for students"
      );
    }

    if (broadcast.lifeCycleStatus !== "live") {
      await transitionYoutubeBroadcast({
        accessToken,
        broadcastId: session.youtubeBroadcastId,
        status: "live",
      });
    }
    Object.assign(values, playbackFieldsFromVideo(metadata, session.metadata));
    values.privacyStatus = metadata.privacyStatus;
    values.playbackSupported = true;
    values.playbackUnavailableReason = "";
  } else if (session.youtubeVideoId) {
    const auth = await resolveYoutubeReadAuth([
      session.youtubeOwnerUserId,
      adminActorUserId(admin),
    ]);
    const metadata = await fetchYoutubeVideoMetadata({
      videoId: session.youtubeVideoId,
      ...auth,
    });
    const fields = playbackFieldsFromVideo(metadata, session.metadata);
    if (!metadata.playbackSupported) {
      await LiveCoreRepository.updateSession(session.id, fields);
      throw new AppHttpError(
        409,
        metadata.playbackUnavailableReason ||
          "This YouTube video cannot be embedded for students"
      );
    }
    if (metadata.liveBroadcastContent !== "live") {
      await LiveCoreRepository.updateSession(session.id, fields);
      throw new AppHttpError(
        409,
        "The attached YouTube video is not currently live. Start the broadcast on YouTube and retry."
      );
    }
    Object.assign(values, fields);
    values.privacyStatus = metadata.privacyStatus;
    values.playbackSupported = true;
    values.playbackUnavailableReason = "";
  } else {
    throw new AppHttpError(
      409,
      "Attach a verified YouTube video or create a YouTube broadcast before starting"
    );
  }

  values.actualStartedAt = now;
  const updated = await LiveCoreRepository.updateSessionWithStatus(
    session.id,
    "SCHEDULED",
    values
  );
  if (!updated) {
    throw new AppHttpError(
      409,
      "Session status changed concurrently; refresh and try again"
    );
  }
  return formatSessionAdmin(updated);
};

export const endAdminSessionService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status === "ENDED") {
    return formatSessionAdmin(session, { alreadyEnded: true });
  }
  if (session.status !== "LIVE") {
    throw new AppHttpError(409, "Only live sessions can be ended");
  }

  let youtubeBroadcastCompleted = false;
  if (session.youtubeBroadcastId) {
    const { accessToken } = await requireYoutubeOwnerAccessToken(
      session.youtubeOwnerUserId
    );
    const broadcast = await fetchYoutubeBroadcast({
      accessToken,
      broadcastId: session.youtubeBroadcastId,
    });
    if (broadcast) {
      if (
        broadcast.lifeCycleStatus !== "complete" &&
        broadcast.lifeCycleStatus !== "revoked"
      ) {
        await transitionYoutubeBroadcast({
          accessToken,
          broadcastId: session.youtubeBroadcastId,
          status: "complete",
        });
      }
      youtubeBroadcastCompleted = true;
    }
  }

  const now = new Date();
  const updated = await LiveCoreRepository.updateSessionWithStatus(
    session.id,
    "LIVE",
    {
      status: "ENDED",
      actualEndedAt: now,
    }
  );
  if (!updated) {
    throw new AppHttpError(
      409,
      "Session status changed concurrently; refresh and try again"
    );
  }

  await Promise.all([
    LiveCoreRepository.closeOpenPlaybackSessionsForSession(session.id, now),
    LiveEngagementRepository.closeOpenAttendanceForSession(session.id, now),
  ]);

  return formatSessionAdmin(updated, { youtubeBroadcastCompleted });
};

export const deleteAdminSessionService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (
    session.status === "LIVE" ||
    session.status === "ENDED"
  ) {
    throw new AppHttpError(
      409,
      "Only draft, scheduled or cancelled sessions can be deleted"
    );
  }

  if (session.youtubeBroadcastId) {
    const { accessToken } = await requireYoutubeOwnerAccessToken(
      session.youtubeOwnerUserId
    );
    await deleteYoutubeLiveBroadcast({
      accessToken,
      broadcastId: session.youtubeBroadcastId,
    });
    if (session.youtubeStreamId) {
      await deleteYoutubeLiveStream({
        accessToken,
        streamId: session.youtubeStreamId,
      });
    }
  }

  const deleted = await LiveCoreRepository.softDeleteSession(session.id);
  if (!deleted) throw new AppHttpError(404, "Live session not found");
  return { id: deleted.id, deleted: true as const };
};

/// Faculty assignment

export const listAdminSessionFacultyService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  const rows = await LiveCoreRepository.listSessionFaculty(session.id);
  return { faculty: rows.map(formatAssignment) };
};

export const createAdminSessionFacultyService = async (
  admin: AdminContext,
  sessionId: string,
  input: FacultyAssignmentCreateBody
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  if (session.status === "ENDED" || session.status === "CANCELLED") {
    throw new AppHttpError(
      409,
      "Faculty cannot be assigned to an ended or cancelled session"
    );
  }
  if (!input.facultyId && !input.userId) {
    throw new AppHttpError(400, "Provide facultyId and/or userId");
  }

  let facultyId: string | null = null;
  if (input.facultyId) {
    facultyId = ensureUuid(input.facultyId, "facultyId");
    const faculty = await LiveCoreRepository.findFacultyById(facultyId);
    if (!faculty) throw new AppHttpError(404, "Faculty profile not found");
  }
  let userId: string | null = null;
  if (input.userId) {
    userId = ensureUuid(input.userId, "userId");
    const user = await LiveCoreRepository.findUserById(userId);
    if (!user) throw new AppHttpError(404, "User not found");
    if (user.status && user.status !== "ACTIVE") {
      throw new AppHttpError(400, "User account is not active");
    }
  }

  const existing = await LiveCoreRepository.listSessionFaculty(session.id);
  if (facultyId) {
    const duplicate = await LiveCoreRepository.findSessionFacultyForSessionFaculty(
      session.id,
      facultyId
    );
    if (duplicate) {
      throw new AppHttpError(409, "Faculty is already assigned to this session");
    }
  }
  if (userId) {
    const duplicate = await LiveCoreRepository.findSessionFacultyForSessionUser(
      session.id,
      userId
    );
    if (duplicate) {
      throw new AppHttpError(409, "User is already assigned to this session");
    }
  }

  const role =
    optionalCleanText(input.role, "role", 100, {
      allowNewlines: false,
      fallback: "Faculty",
    }) || "Faculty";
  const isPrimary =
    input.isPrimary !== undefined ? input.isPrimary : existing.length === 0;

  let created;
  try {
    created = await LiveCoreRepository.createSessionFaculty({
      sessionId: session.id,
      facultyId,
      userId,
      role,
      isPrimary,
      assignedByUserId: adminActorUserId(admin),
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppHttpError(409, "Faculty assignment already exists");
    }
    throw error;
  }

  if (created.isPrimary) {
    await LiveCoreRepository.clearPrimarySessionFaculty(
      session.id,
      created.id
    );
  }

  const rows = await LiveCoreRepository.listSessionFaculty(session.id);
  const matched = rows.find((row) => row.assignment.id === created.id);
  return matched ? formatAssignment(matched) : { id: created.id };
};

export const updateAdminSessionFacultyService = async (
  admin: AdminContext,
  sessionId: string,
  assignmentId: string,
  input: FacultyAssignmentPatchBody
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  const id = ensureUuid(assignmentId, "assignmentId");
  const assignment = await LiveCoreRepository.findSessionFacultyById(id);
  if (!assignment || assignment.sessionId !== session.id) {
    throw new AppHttpError(404, "Faculty assignment not found");
  }
  ensurePatchNotEmpty(input as Record<string, unknown>);
  const values: Record<string, unknown> = {};
  if (input.role !== undefined) {
    values.role = requiredCleanText(input.role, "role", 100, {
      allowNewlines: false,
    });
  }
  if (input.isPrimary !== undefined) {
    values.isPrimary = input.isPrimary;
  }

  const updated = await LiveCoreRepository.updateSessionFaculty(
    assignment.id,
    values
  );
  if (!updated) throw new AppHttpError(404, "Faculty assignment not found");
  if (updated.isPrimary) {
    await LiveCoreRepository.clearPrimarySessionFaculty(
      session.id,
      updated.id
    );
  }
  const rows = await LiveCoreRepository.listSessionFaculty(session.id);
  const matched = rows.find((row) => row.assignment.id === updated.id);
  return matched ? formatAssignment(matched) : { id: updated.id };
};

export const deleteAdminSessionFacultyService = async (
  admin: AdminContext,
  sessionId: string,
  assignmentId: string
) => {
  manage(admin);
  const session = await ensureSession(sessionId);
  const id = ensureUuid(assignmentId, "assignmentId");
  const assignment = await LiveCoreRepository.findSessionFacultyById(id);
  if (!assignment || assignment.sessionId !== session.id) {
    throw new AppHttpError(404, "Faculty assignment not found");
  }
  await LiveCoreRepository.deleteSessionFaculty(assignment.id);
  return { id: assignment.id, deleted: true as const };
};
