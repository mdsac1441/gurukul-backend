import { randomUUID } from "node:crypto";
import { DBClient as DBClientTransaction } from "../../../databases/postgres/schema";
import {
  AppHttpError,
  assertActiveEnrollment,
  buildYoutubeEmbedUrl,
  classifyAttendanceStatus,
  computeSessionExpectedDurationSeconds,
  enforceRateLimit,
  ensureUuid,
  extractRequestMeta,
  formatAttendanceRow,
  formatRecordingStudent,
  formatSessionStudent,
  hashPlaybackToken,
  resolveCourseByIdOrSlug,
  signLivePlaybackToken,
  verifyLivePlaybackToken,
  YOUTUBE_EMBED_DISABLED_REASON,
  YOUTUBE_PRIVATE_EMBED_REASON,
  type ResolvedStudentContext,
} from "../helpers";
import type { LivePlaybackTokenClaims } from "../helpers/playbackToken";
import {
  LiveCoreRepository,
  LiveEngagementRepository,
  LiveRecordingRepository,
} from "../repositories";

const MAX_HEARTBEAT_GAP_SECONDS = 90;
const MIN_HEARTBEAT_INTERVAL_MS = 3_000;
const HEARTBEAT_INTERVAL_SECONDS = 30;

type SessionRow = NonNullable<
  Awaited<ReturnType<typeof LiveCoreRepository.findSessionById>>
>;
type RecordingRow = NonNullable<
  Awaited<ReturnType<typeof LiveRecordingRepository.findRecordingById>>
>;
type PlaybackRow = NonNullable<
  Awaited<ReturnType<typeof LiveCoreRepository.findPlaybackSessionByTokenHash>>
>;
type AttendanceRow = NonNullable<
  Awaited<ReturnType<typeof LiveEngagementRepository.findAttendance>>
>;

export const isRecordingWindowOpen = (
  recording: RecordingRow,
  now: Date = new Date()
): boolean => {
  if (recording.status !== "APPROVED") return false;
  if (!recording.embeddingEnabled || recording.privacyStatus === "PRIVATE") {
    return false;
  }
  if (
    recording.availableFrom &&
    recording.availableFrom.getTime() > now.getTime()
  ) {
    return false;
  }
  if (
    recording.availableUntil &&
    recording.availableUntil.getTime() < now.getTime()
  ) {
    return false;
  }
  return true;
};

export const recordingUnavailableReason = (
  recording: RecordingRow,
  now: Date = new Date()
): string => {
  if (recording.privacyStatus === "PRIVATE") {
    return YOUTUBE_PRIVATE_EMBED_REASON;
  }
  if (!recording.embeddingEnabled) return YOUTUBE_EMBED_DISABLED_REASON;
  if (recording.status !== "APPROVED") {
    return "This recording has not been approved for student playback";
  }
  if (
    recording.availableFrom &&
    recording.availableFrom.getTime() > now.getTime()
  ) {
    return "This recording is not available yet";
  }
  if (
    recording.availableUntil &&
    recording.availableUntil.getTime() < now.getTime()
  ) {
    return "This recording is no longer available";
  }
  return "This recording is not available for playback";
};

const requirePlaybackCoverage = (session: SessionRow) => {
  if (session.status !== "LIVE") {
    throw new AppHttpError(409, "Live session is not currently live");
  }
  if (session.privacyStatus === "PRIVATE") {
    throw new AppHttpError(409, YOUTUBE_PRIVATE_EMBED_REASON);
  }
  if (!session.playbackSupported || !session.youtubeVideoId) {
    throw new AppHttpError(
      409,
      session.playbackUnavailableReason ||
        "Playback is not supported for this live session"
    );
  }
};

const requireRecordingPlayable = (
  recording: RecordingRow,
  now: Date = new Date()
) => {
  if (!isRecordingWindowOpen(recording, now)) {
    throw new AppHttpError(
      409,
      recordingUnavailableReason(recording, now)
    );
  }
};

const readPlaybackClaims = async (
  token: string
): Promise<LivePlaybackTokenClaims> => {
  const claims = await verifyLivePlaybackToken(token);
  if (!claims) {
    throw new AppHttpError(401, "Invalid or expired playback token");
  }
  return claims;
};

const assertClaimsMatchContext = (
  claims: LivePlaybackTokenClaims,
  ctx: ResolvedStudentContext
) => {
  if (
    claims.userId !== ctx.userId ||
    claims.enrollmentId !== ctx.enrollment.id
  ) {
    throw new AppHttpError(
      403,
      "Playback token does not belong to the active enrollment"
    );
  }
};

const assertPlaybackRowMatches = (
  row: PlaybackRow | null,
  claims: LivePlaybackTokenClaims,
  ctx: ResolvedStudentContext,
  expected:
    | { kind: "session"; sessionId: string }
    | { kind: "recording"; recordingId: string },
  now: Date,
  options: { allowEnded?: boolean } = {}
): PlaybackRow => {
  if (!row || row.deletedAt) {
    throw new AppHttpError(401, "Playback session not found");
  }
  if (
    row.id !== claims.playbackSessionId ||
    row.userId !== ctx.userId ||
    row.enrollmentId !== ctx.enrollment.id
  ) {
    throw new AppHttpError(401, "Playback session does not match token");
  }
  if (expected.kind === "session") {
    if (
      claims.kind !== "session" ||
      claims.sessionId !== expected.sessionId ||
      row.sessionId !== expected.sessionId ||
      row.recordingId !== null
    ) {
      throw new AppHttpError(401, "Playback token is for a different session");
    }
  } else if (
    claims.kind !== "recording" ||
    claims.recordingId !== expected.recordingId ||
    row.recordingId !== expected.recordingId ||
    row.sessionId !== null
  ) {
    throw new AppHttpError(401, "Playback token is for a different recording");
  }
  if (row.expiresAt.getTime() <= now.getTime()) {
    throw new AppHttpError(401, "Playback session has expired");
  }
  if (!options.allowEnded && row.endedAt) {
    throw new AppHttpError(409, "Playback session has already ended");
  }
  return row;
};

const buildSessionPlaybackInfo = (session: SessionRow) => ({
  provider: session.provider,
  embedUrl: buildYoutubeEmbedUrl(session.youtubeVideoId as string),
  privacyStatus: session.privacyStatus,
  sessionStatus: session.status,
  heartbeatIntervalSeconds: HEARTBEAT_INTERVAL_SECONDS,
});

const buildRecordingPlaybackInfo = (recording: RecordingRow) => ({
  provider: recording.provider,
  embedUrl: buildYoutubeEmbedUrl(recording.youtubeVideoId),
  privacyStatus: recording.privacyStatus,
  heartbeatIntervalSeconds: HEARTBEAT_INTERVAL_SECONDS,
});

const computeElapsedWatchSeconds = (
  row: PlaybackRow,
  now: Date
): number => {
  const last = row.lastHeartbeatAt ?? row.joinedAt ?? row.startedAt;
  const elapsedMs = now.getTime() - last.getTime();
  if (elapsedMs <= 0) return 0;
  return Math.min(
    Math.floor(elapsedMs / 1000),
    MAX_HEARTBEAT_GAP_SECONDS
  );
};

/**
 * Attendance watch time is accrued from a single server-side clock per
 * session/student (the attendance row), not per playback token. Opening
 * multiple tabs/tokens therefore cannot multiply attendance watch time.
 */
const computeAttendanceWatchDelta = (
  attendance: AttendanceRow,
  now: Date
): number => {
  const baseline = attendance.lastHeartbeatAt ?? attendance.firstJoinedAt;
  const elapsedMs = now.getTime() - baseline.getTime();
  if (elapsedMs <= 0) return 0;
  return Math.min(
    Math.floor(elapsedMs / 1000),
    MAX_HEARTBEAT_GAP_SECONDS
  );
};

export const authorizeSessionPlaybackService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  request: Request;
}) => {
  enforceRateLimit("live:playback-authorize", input.authUserId, 30, 60_000);
  const course = await resolveCourseByIdOrSlug(input.courseIdOrSlug);
  const ctx = await assertActiveEnrollment(input.authUserId, course.id);
  const sessionId = ensureUuid(input.sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(sessionId);
  if (!session || session.courseId !== course.id) {
    throw new AppHttpError(404, "Live session not found");
  }
  requirePlaybackCoverage(session);

  const playbackSessionId = randomUUID();
  const { token, expiresAt } = await signLivePlaybackToken({
    userId: ctx.userId,
    playbackSessionId,
    enrollmentId: ctx.enrollment.id,
    kind: "session",
    sessionId: session.id,
    recordingId: null,
  });
  const meta = extractRequestMeta(input.request);
  const now = new Date();
  await LiveCoreRepository.createPlaybackSession({
    id: playbackSessionId,
    userId: ctx.userId,
    enrollmentId: ctx.enrollment.id,
    sessionId: session.id,
    recordingId: null,
    tokenHash: hashPlaybackToken(token),
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    startedAt: now,
    expiresAt,
  });

  return {
    playbackToken: token,
    expiresAt: expiresAt.toISOString(),
    playbackSessionId,
    session: formatSessionStudent(session),
    playback: buildSessionPlaybackInfo(session),
    serverTime: now.toISOString(),
  };
};

export const authorizeRecordingPlaybackService = async (input: {
  authUserId: string;
  recordingId: string;
  request: Request;
}) => {
  enforceRateLimit("live:playback-authorize", input.authUserId, 30, 60_000);
  const recordingId = ensureUuid(input.recordingId, "recordingId");
  const recording = await LiveRecordingRepository.findRecordingById(
    recordingId
  );
  if (!recording) throw new AppHttpError(404, "Recording not found");
  const ctx = await assertActiveEnrollment(
    input.authUserId,
    recording.courseId
  );
  requireRecordingPlayable(recording);

  const playbackSessionId = randomUUID();
  const now = new Date();
  const { token, expiresAt } = await signLivePlaybackToken({
    userId: ctx.userId,
    playbackSessionId,
    enrollmentId: ctx.enrollment.id,
    kind: "recording",
    sessionId: null,
    recordingId: recording.id,
  });
  const meta = extractRequestMeta(input.request);
  await LiveCoreRepository.createPlaybackSession({
    id: playbackSessionId,
    userId: ctx.userId,
    enrollmentId: ctx.enrollment.id,
    sessionId: null,
    recordingId: recording.id,
    tokenHash: hashPlaybackToken(token),
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    startedAt: now,
    joinedAt: now,
    expiresAt,
  });

  return {
    playbackToken: token,
    expiresAt: expiresAt.toISOString(),
    playbackSessionId,
    recording: formatRecordingStudent(recording),
    playback: buildRecordingPlaybackInfo(recording),
    serverTime: now.toISOString(),
  };
};

const resolveSessionPlaybackContext = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  playbackToken: string;
}) => {
  const course = await resolveCourseByIdOrSlug(input.courseIdOrSlug);
  const ctx = await assertActiveEnrollment(input.authUserId, course.id);
  const sessionId = ensureUuid(input.sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(sessionId);
  if (!session || session.courseId !== course.id) {
    throw new AppHttpError(404, "Live session not found");
  }
  const claims = await readPlaybackClaims(input.playbackToken);
  assertClaimsMatchContext(claims, ctx);
  return { course, ctx, session, claims };
};

export const joinSessionPlaybackService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  playbackToken: string;
  request: Request;
}) => {
  enforceRateLimit("live:playback-join", input.authUserId, 30, 60_000);
  const { ctx, session, claims } = await resolveSessionPlaybackContext(input);
  requirePlaybackCoverage(session);
  const tokenHash = hashPlaybackToken(input.playbackToken);
  const meta = extractRequestMeta(input.request);
  const now = new Date();

  return DBClientTransaction.transaction(async (tx) => {
    const row = await LiveCoreRepository.findPlaybackSessionForUpdate(
      tx,
      tokenHash
    );
    const playback = assertPlaybackRowMatches(
      row,
      claims,
      ctx,
      { kind: "session", sessionId: session.id },
      now
    );

    const existingAttendance =
      await LiveEngagementRepository.findAttendanceForUpdate(
        tx,
        session.id,
        ctx.userId
      );

    if (playback.joinedAt) {
      if (!existingAttendance) {
        throw new AppHttpError(
          409,
          "Attendance record is missing for this playback session"
        );
      }
      return {
        joined: true,
        alreadyJoined: true,
        session: formatSessionStudent(session),
        playback: buildSessionPlaybackInfo(session),
        attendance: formatAttendanceRow(existingAttendance),
        serverTime: now.toISOString(),
      };
    }

    await LiveCoreRepository.updatePlaybackSession(
      playback.id,
      { joinedAt: now },
      tx
    );

    let attendance: AttendanceRow;
    if (!existingAttendance) {
      const inserted = await LiveEngagementRepository.insertAttendanceIfAbsent(
        tx,
        {
          sessionId: session.id,
          userId: ctx.userId,
          enrollmentId: ctx.enrollment.id,
          firstJoinedAt: now,
          lastHeartbeatAt: now,
          joinCount: 1,
          totalWatchSeconds: 0,
          heartbeatCount: 0,
          status: "JOINED",
          firstIpAddress: meta.ipAddress,
          firstUserAgent: meta.userAgent,
        }
      );
      if (inserted) {
        attendance = inserted;
      } else {
        const concurrent =
          await LiveEngagementRepository.findAttendanceForUpdate(
            tx,
            session.id,
            ctx.userId
          );
        if (!concurrent) {
          throw new AppHttpError(500, "Unable to create attendance record");
        }
        attendance =
          (await LiveEngagementRepository.updateAttendance(
            tx,
            concurrent.id,
            {
              enrollmentId: ctx.enrollment.id,
              joinCount: concurrent.joinCount + 1,
              leftAt: null,
              lastHeartbeatAt: now,
            }
          )) ?? concurrent;
      }
    } else {
      attendance =
        (await LiveEngagementRepository.updateAttendance(
          tx,
          existingAttendance.id,
          {
            enrollmentId: ctx.enrollment.id,
            joinCount: existingAttendance.joinCount + 1,
            leftAt: null,
            lastHeartbeatAt: now,
          }
        )) ?? existingAttendance;
    }

    return {
      joined: true,
      alreadyJoined: false,
      rejoined: Boolean(existingAttendance),
      session: formatSessionStudent(session),
      playback: buildSessionPlaybackInfo(session),
      attendance: formatAttendanceRow(attendance),
      serverTime: now.toISOString(),
    };
  });
};

export const heartbeatSessionPlaybackService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  playbackToken: string;
}) => {
  enforceRateLimit("live:playback-heartbeat", input.authUserId, 240, 60_000);
  const { ctx, session, claims } = await resolveSessionPlaybackContext(input);
  requirePlaybackCoverage(session);
  const tokenHash = hashPlaybackToken(input.playbackToken);
  const now = new Date();

  return DBClientTransaction.transaction(async (tx) => {
    const row = await LiveCoreRepository.findPlaybackSessionForUpdate(
      tx,
      tokenHash
    );
    const playback = assertPlaybackRowMatches(
      row,
      claims,
      ctx,
      { kind: "session", sessionId: session.id },
      now
    );
    if (!playback.joinedAt) {
      throw new AppHttpError(
        409,
        "Join the live session before sending heartbeats"
      );
    }
    if (playback.lastHeartbeatAt) {
      const sinceLast = now.getTime() - playback.lastHeartbeatAt.getTime();
      if (sinceLast >= 0 && sinceLast < MIN_HEARTBEAT_INTERVAL_MS) {
        throw new AppHttpError(429, "Heartbeat received too frequently");
      }
    }

    const attendanceBefore =
      await LiveEngagementRepository.findAttendanceForUpdate(
        tx,
        session.id,
        ctx.userId
      );
    if (!attendanceBefore) {
      throw new AppHttpError(409, "Join the live session before sending heartbeats");
    }
    if (attendanceBefore.leftAt) {
      throw new AppHttpError(
        409,
        "Attendance session has ended; join again with a new playback token"
      );
    }

    const deltaSeconds = computeAttendanceWatchDelta(attendanceBefore, now);
    const nextPlaybackTotal = playback.totalWatchSeconds + deltaSeconds;
    const updatedPlayback = await LiveCoreRepository.updatePlaybackSession(
      playback.id,
      {
        totalWatchSeconds: nextPlaybackTotal,
        heartbeatCount: playback.heartbeatCount + 1,
        lastHeartbeatAt: now,
      },
      tx
    );

    const nextAttendanceTotal =
      attendanceBefore.totalWatchSeconds + deltaSeconds;
    const expectedDuration = computeSessionExpectedDurationSeconds(
      session,
      now
    );
    const status = classifyAttendanceStatus(
      nextAttendanceTotal,
      expectedDuration
    );
    const updatedAttendance =
      await LiveEngagementRepository.updateAttendance(tx, attendanceBefore.id, {
        totalWatchSeconds: nextAttendanceTotal,
        heartbeatCount: attendanceBefore.heartbeatCount + 1,
        lastHeartbeatAt: now,
        status,
      });

    return {
      serverTime: now.toISOString(),
      deltaSeconds,
      totalWatchSeconds: updatedPlayback?.totalWatchSeconds ?? nextPlaybackTotal,
      heartbeatCount:
        updatedPlayback?.heartbeatCount ?? playback.heartbeatCount + 1,
      attendance: formatAttendanceRow(updatedAttendance ?? attendanceBefore),
      session: formatSessionStudent(session),
      playback: buildSessionPlaybackInfo(session),
    };
  });
};

export const leaveSessionPlaybackService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  playbackToken: string;
}) => {
  enforceRateLimit("live:playback-leave", input.authUserId, 60, 60_000);
  const { ctx, session, claims } = await resolveSessionPlaybackContext(input);
  const tokenHash = hashPlaybackToken(input.playbackToken);
  const now = new Date();

  return DBClientTransaction.transaction(async (tx) => {
    const row = await LiveCoreRepository.findPlaybackSessionForUpdate(
      tx,
      tokenHash
    );
    const playback = assertPlaybackRowMatches(
      row,
      claims,
      ctx,
      { kind: "session", sessionId: session.id },
      now,
      { allowEnded: true }
    );

    const attendanceBefore =
      await LiveEngagementRepository.findAttendanceForUpdate(
        tx,
        session.id,
        ctx.userId
      );

    if (playback.endedAt) {
      return {
        left: true,
        alreadyEnded: true,
        totalWatchSeconds: playback.totalWatchSeconds,
        session: formatSessionStudent(session),
        attendance: attendanceBefore
          ? formatAttendanceRow(attendanceBefore)
          : null,
        serverTime: now.toISOString(),
      };
    }

    const joinedAttendance =
      playback.joinedAt && attendanceBefore && !attendanceBefore.leftAt
        ? attendanceBefore
        : null;
    const attendanceDelta = joinedAttendance
      ? computeAttendanceWatchDelta(joinedAttendance, now)
      : 0;
    const deltaSeconds = playback.joinedAt
      ? joinedAttendance
        ? attendanceDelta
        : computeElapsedWatchSeconds(playback, now)
      : 0;
    const nextPlaybackTotal = playback.totalWatchSeconds + deltaSeconds;
    const updatedPlayback = await LiveCoreRepository.updatePlaybackSession(
      playback.id,
      {
        totalWatchSeconds: nextPlaybackTotal,
        endedAt: now,
      },
      tx
    );

    let updatedAttendance = attendanceBefore;
    if (joinedAttendance) {
      const otherOpenSessions =
        await LiveCoreRepository.countOtherOpenPlaybackSessionsForSessionUser(
          tx,
          {
            sessionId: session.id,
            userId: ctx.userId,
            excludePlaybackSessionId: playback.id,
            now,
          }
        );
      const nextAttendanceTotal =
        joinedAttendance.totalWatchSeconds + attendanceDelta;
      const expectedDuration = computeSessionExpectedDurationSeconds(
        session,
        now
      );
      updatedAttendance = await LiveEngagementRepository.updateAttendance(
        tx,
        joinedAttendance.id,
        {
          totalWatchSeconds: nextAttendanceTotal,
          lastHeartbeatAt: now,
          ...(otherOpenSessions === 0 ? { leftAt: now } : {}),
          status: classifyAttendanceStatus(
            nextAttendanceTotal,
            expectedDuration
          ),
        }
      );
    }

    return {
      left: true,
      alreadyEnded: false,
      totalWatchSeconds: updatedPlayback?.totalWatchSeconds ?? nextPlaybackTotal,
      session: formatSessionStudent(session),
      attendance: updatedAttendance
        ? formatAttendanceRow(updatedAttendance)
        : null,
      serverTime: now.toISOString(),
    };
  });
};

const resolveRecordingPlaybackContext = async (input: {
  authUserId: string;
  recordingId: string;
  playbackToken: string;
  requirePlayable: boolean;
}) => {
  const recordingId = ensureUuid(input.recordingId, "recordingId");
  const recording = await LiveRecordingRepository.findRecordingById(
    recordingId
  );
  if (!recording) throw new AppHttpError(404, "Recording not found");
  const ctx = await assertActiveEnrollment(
    input.authUserId,
    recording.courseId
  );
  const claims = await readPlaybackClaims(input.playbackToken);
  assertClaimsMatchContext(claims, ctx);
  if (input.requirePlayable) requireRecordingPlayable(recording);
  return { ctx, recording, claims };
};

export const heartbeatRecordingPlaybackService = async (input: {
  authUserId: string;
  recordingId: string;
  playbackToken: string;
}) => {
  enforceRateLimit("live:playback-heartbeat", input.authUserId, 240, 60_000);
  const { ctx, recording, claims } = await resolveRecordingPlaybackContext({
    ...input,
    requirePlayable: true,
  });
  const tokenHash = hashPlaybackToken(input.playbackToken);
  const now = new Date();

  return DBClientTransaction.transaction(async (tx) => {
    const row = await LiveCoreRepository.findPlaybackSessionForUpdate(
      tx,
      tokenHash
    );
    const playback = assertPlaybackRowMatches(
      row,
      claims,
      ctx,
      { kind: "recording", recordingId: recording.id },
      now
    );
    if (playback.lastHeartbeatAt) {
      const sinceLast = now.getTime() - playback.lastHeartbeatAt.getTime();
      if (sinceLast >= 0 && sinceLast < MIN_HEARTBEAT_INTERVAL_MS) {
        throw new AppHttpError(429, "Heartbeat received too frequently");
      }
    }

    const deltaSeconds = computeElapsedWatchSeconds(playback, now);
    const nextTotal = playback.totalWatchSeconds + deltaSeconds;
    const updated = await LiveCoreRepository.updatePlaybackSession(
      playback.id,
      {
        totalWatchSeconds: nextTotal,
        heartbeatCount: playback.heartbeatCount + 1,
        lastHeartbeatAt: now,
      },
      tx
    );

    return {
      serverTime: now.toISOString(),
      deltaSeconds,
      totalWatchSeconds: updated?.totalWatchSeconds ?? nextTotal,
      heartbeatCount: updated?.heartbeatCount ?? playback.heartbeatCount + 1,
      recording: formatRecordingStudent(recording),
      playback: buildRecordingPlaybackInfo(recording),
    };
  });
};

export const leaveRecordingPlaybackService = async (input: {
  authUserId: string;
  recordingId: string;
  playbackToken: string;
}) => {
  enforceRateLimit("live:playback-leave", input.authUserId, 60, 60_000);
  const { ctx, recording, claims } = await resolveRecordingPlaybackContext({
    ...input,
    requirePlayable: false,
  });
  const tokenHash = hashPlaybackToken(input.playbackToken);
  const now = new Date();

  return DBClientTransaction.transaction(async (tx) => {
    const row = await LiveCoreRepository.findPlaybackSessionForUpdate(
      tx,
      tokenHash
    );
    const playback = assertPlaybackRowMatches(
      row,
      claims,
      ctx,
      { kind: "recording", recordingId: recording.id },
      now,
      { allowEnded: true }
    );

    if (playback.endedAt) {
      return {
        left: true,
        alreadyEnded: true,
        totalWatchSeconds: playback.totalWatchSeconds,
        recording: formatRecordingStudent(recording),
        serverTime: now.toISOString(),
      };
    }

    const deltaSeconds = computeElapsedWatchSeconds(playback, now);
    const nextTotal = playback.totalWatchSeconds + deltaSeconds;
    const updated = await LiveCoreRepository.updatePlaybackSession(
      playback.id,
      {
        totalWatchSeconds: nextTotal,
        endedAt: now,
      },
      tx
    );

    return {
      left: true,
      alreadyEnded: false,
      totalWatchSeconds: updated?.totalWatchSeconds ?? nextTotal,
      recording: formatRecordingStudent(recording),
      serverTime: now.toISOString(),
    };
  });
};
