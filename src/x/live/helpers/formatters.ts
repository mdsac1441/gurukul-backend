import {
  resolveQuizWindow,
  summarizeQuizAttempts,
  type QuizWindowShape,
} from "./quiz";

export const buildYoutubeEmbedUrl = (videoId: string): string =>
  `https://www.youtube.com/embed/${encodeURIComponent(
    videoId
  )}?autoplay=1&rel=0&enablejsapi=1`;

const iso = (value: Date | null | undefined): string | null =>
  value ? value.toISOString() : null;

export interface GoogleAccountRowShape {
  id: string;
  userId: string;
  googleSub: string;
  email: string;
  name: string;
  pictureUrl: string;
  scopes: string[];
  tokenExpiresAt: Date | null;
  youtubeChannelId: string;
  youtubeChannelTitle: string;
  revokedAt: Date | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export const formatGoogleStatus = (row: GoogleAccountRowShape | null) => {
  if (!row) {
    return { linked: false as const };
  }
  return {
    linked: true as const,
    id: row.id,
    email: row.email,
    name: row.name,
    pictureUrl: row.pictureUrl,
    scopes: row.scopes,
    youtubeChannelId: row.youtubeChannelId,
    youtubeChannelTitle: row.youtubeChannelTitle,
    tokenExpiresAt: iso(row.tokenExpiresAt),
    revokedAt: iso(row.revokedAt),
    needsRelink: Boolean(row.revokedAt),
    lastSyncedAt: iso(row.lastSyncedAt),
    linkedAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
};

export interface SessionRowShape {
  id: string;
  courseId: string;
  subjectId: string | null;
  title: string;
  description: string;
  provider: string;
  status: string;
  privacyStatus: string;
  youtubeVideoId: string | null;
  youtubeBroadcastId: string | null;
  youtubeStreamId: string | null;
  youtubeChannelId: string | null;
  youtubeOwnerUserId: string | null;
  playbackSupported: boolean;
  playbackUnavailableReason: string;
  startsAt: Date;
  endsAt: Date | null;
  actualStartedAt: Date | null;
  actualEndedAt: Date | null;
  createdByUserId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date | null;
  deletedAt: Date | null;
}

export interface YoutubeIngestionShape {
  ingestionAddress: string;
  backupIngestionAddress: string;
  rtmpsIngestionAddress: string;
  rtmpsBackupIngestionAddress: string;
  streamName: string;
}

export const extractYoutubeIngestion = (
  metadata: Record<string, unknown> | null
): YoutubeIngestionShape | null => {
  const candidate = metadata?.youtubeIngestion;
  if (!candidate || typeof candidate !== "object") return null;
  const value = candidate as Record<string, unknown>;
  if (typeof value.streamName !== "string" || !value.streamName) return null;
  return {
    ingestionAddress:
      typeof value.ingestionAddress === "string" ? value.ingestionAddress : "",
    backupIngestionAddress:
      typeof value.backupIngestionAddress === "string"
        ? value.backupIngestionAddress
        : "",
    rtmpsIngestionAddress:
      typeof value.rtmpsIngestionAddress === "string"
        ? value.rtmpsIngestionAddress
        : "",
    rtmpsBackupIngestionAddress:
      typeof value.rtmpsBackupIngestionAddress === "string"
        ? value.rtmpsBackupIngestionAddress
        : "",
    streamName: value.streamName,
  };
};

export const formatSessionAdmin = (
  session: SessionRowShape,
  extras: Record<string, unknown> = {}
) => ({
  id: session.id,
  courseId: session.courseId,
  subjectId: session.subjectId,
  title: session.title,
  description: session.description,
  provider: session.provider,
  status: session.status,
  privacyStatus: session.privacyStatus,
  youtubeVideoId: session.youtubeVideoId,
  youtubeBroadcastId: session.youtubeBroadcastId,
  youtubeStreamId: session.youtubeStreamId,
  youtubeChannelId: session.youtubeChannelId,
  youtubeOwnerUserId: session.youtubeOwnerUserId,
  playbackSupported: session.playbackSupported,
  playbackUnavailableReason: session.playbackUnavailableReason,
  playbackEmbedUrl:
    session.playbackSupported && session.youtubeVideoId
      ? buildYoutubeEmbedUrl(session.youtubeVideoId)
      : null,
  youtubeIngestion: extractYoutubeIngestion(session.metadata),
  startsAt: iso(session.startsAt),
  endsAt: iso(session.endsAt),
  actualStartedAt: iso(session.actualStartedAt),
  actualEndedAt: iso(session.actualEndedAt),
  createdByUserId: session.createdByUserId,
  createdAt: iso(session.createdAt),
  updatedAt: iso(session.updatedAt),
  deletedAt: iso(session.deletedAt),
  ...extras,
});

export const formatSessionStudent = (session: SessionRowShape) => ({
  id: session.id,
  courseId: session.courseId,
  subjectId: session.subjectId,
  title: session.title,
  description: session.description,
  provider: session.provider,
  status: session.status,
  privacyStatus: session.privacyStatus,
  playbackSupported: session.playbackSupported,
  playbackUnavailableReason: session.playbackUnavailableReason,
  canJoinNow:
    session.status === "LIVE" &&
    session.playbackSupported &&
    Boolean(session.youtubeVideoId),
  startsAt: iso(session.startsAt),
  endsAt: iso(session.endsAt),
  actualStartedAt: iso(session.actualStartedAt),
  actualEndedAt: iso(session.actualEndedAt),
  createdAt: iso(session.createdAt),
  updatedAt: iso(session.updatedAt),
});

export interface RecordingRowShape {
  id: string;
  sessionId: string;
  courseId: string;
  title: string;
  description: string;
  provider: string;
  youtubeVideoId: string;
  thumbnailUrl: string;
  durationSec: number;
  privacyStatus: string;
  embeddingEnabled: boolean;
  status: string;
  availableFrom: Date | null;
  availableUntil: Date | null;
  submittedByUserId: string | null;
  approvedByUserId: string | null;
  approvedAt: Date | null;
  rejectedByUserId: string | null;
  rejectedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  deletedAt: Date | null;
}

export const formatRecordingAdmin = (recording: RecordingRowShape) => ({
  id: recording.id,
  sessionId: recording.sessionId,
  courseId: recording.courseId,
  title: recording.title,
  description: recording.description,
  provider: recording.provider,
  youtubeVideoId: recording.youtubeVideoId,
  thumbnailUrl: recording.thumbnailUrl,
  durationSec: recording.durationSec,
  privacyStatus: recording.privacyStatus,
  embeddingEnabled: recording.embeddingEnabled,
  status: recording.status,
  availableFrom: iso(recording.availableFrom),
  availableUntil: iso(recording.availableUntil),
  submittedByUserId: recording.submittedByUserId,
  approvedByUserId: recording.approvedByUserId,
  approvedAt: iso(recording.approvedAt),
  rejectedByUserId: recording.rejectedByUserId,
  rejectedAt: iso(recording.rejectedAt),
  rejectionReason: recording.rejectionReason,
  createdAt: iso(recording.createdAt),
  updatedAt: iso(recording.updatedAt),
  deletedAt: iso(recording.deletedAt),
});

export const formatRecordingStudent = (recording: RecordingRowShape) => ({
  id: recording.id,
  sessionId: recording.sessionId,
  courseId: recording.courseId,
  title: recording.title,
  description: recording.description,
  provider: recording.provider,
  thumbnailUrl: recording.thumbnailUrl,
  durationSec: recording.durationSec,
  availableFrom: iso(recording.availableFrom),
  availableUntil: iso(recording.availableUntil),
  createdAt: iso(recording.createdAt),
});

export interface ChatMessageRowShape {
  id: string;
  sessionId: string;
  userId: string;
  message: string;
  type: string;
  isPinned: boolean;
  isDeleted: boolean;
  deletedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export const formatChatMessage = (
  message: ChatMessageRowShape,
  options: { currentUserId?: string; includeModeration?: boolean } = {}
) => ({
  id: message.id,
  sessionId: message.sessionId,
  userId: options.includeModeration ? message.userId : undefined,
  message: message.message,
  type: message.type,
  isPinned: message.isPinned,
  isOwn: options.currentUserId
    ? message.userId === options.currentUserId
    : undefined,
  createdAt: iso(message.createdAt),
  updatedAt: iso(message.updatedAt),
  ...(options.includeModeration
    ? {
        isDeleted: message.isDeleted,
        deletedByUserId: message.deletedByUserId,
      }
    : {}),
});

export interface DoubtRowShape {
  id: string;
  sessionId: string;
  courseId: string;
  userId: string;
  enrollmentId: string | null;
  question: string;
  status: string;
  isPinned: boolean;
  moderatedByUserId: string | null;
  moderatedAt: Date | null;
  moderationNote: string | null;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface DoubtReplyRowShape {
  id: string;
  doubtId: string;
  authorUserId: string | null;
  authorRole: string;
  message: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date | null;
}

export const formatDoubtReplyStudent = (
  reply: DoubtReplyRowShape,
  currentUserId?: string
) => ({
  id: reply.id,
  doubtId: reply.doubtId,
  authorRole: reply.authorRole,
  message: reply.message,
  isOwn: currentUserId
    ? reply.authorUserId === currentUserId
    : undefined,
  createdAt: iso(reply.createdAt),
  updatedAt: iso(reply.updatedAt),
});

export const formatDoubtReplyAdmin = (reply: DoubtReplyRowShape) => ({
  id: reply.id,
  doubtId: reply.doubtId,
  authorUserId: reply.authorUserId,
  authorRole: reply.authorRole,
  message: reply.message,
  createdAt: iso(reply.createdAt),
  updatedAt: iso(reply.updatedAt),
});

export const formatDoubtStudent = (
  doubt: DoubtRowShape,
  replies: DoubtReplyRowShape[],
  currentUserId?: string
) => ({
  id: doubt.id,
  sessionId: doubt.sessionId,
  question: doubt.question,
  status: doubt.status,
  isPinned: doubt.isPinned,
  isOwn: currentUserId ? doubt.userId === currentUserId : undefined,
  createdAt: iso(doubt.createdAt),
  updatedAt: iso(doubt.updatedAt),
  replies: replies.map((reply) =>
    formatDoubtReplyStudent(reply, currentUserId)
  ),
});

export const formatDoubtAdmin = (
  doubt: DoubtRowShape,
  replies: DoubtReplyRowShape[]
) => ({
  id: doubt.id,
  sessionId: doubt.sessionId,
  courseId: doubt.courseId,
  userId: doubt.userId,
  enrollmentId: doubt.enrollmentId,
  question: doubt.question,
  status: doubt.status,
  isPinned: doubt.isPinned,
  moderatedByUserId: doubt.moderatedByUserId,
  moderatedAt: iso(doubt.moderatedAt),
  moderationNote: doubt.moderationNote,
  createdAt: iso(doubt.createdAt),
  updatedAt: iso(doubt.updatedAt),
  replies: replies.map(formatDoubtReplyAdmin),
});

export interface QuizRowShape extends QuizWindowShape {
  id: string;
  sessionId: string;
  courseId: string;
  title: string;
  description: string;
  createdByUserId: string | null;
  updatedAt: Date | null;
  deletedAt: Date | null;
}

export interface QuizQuestionRowShape {
  id: string;
  quizId: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  marks: number;
  negativeMarks: number;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date | null;
}

export interface QuizAttemptRowShape {
  id: string;
  quizId: string;
  questionId: string;
  sessionId: string;
  userId: string;
  enrollmentId: string | null;
  selectedOptionIndex: number;
  isCorrect: boolean;
  marksAwarded: number;
  timeTakenSec: number;
  submittedAt: Date;
  createdAt: Date;
}

export const formatQuizQuestionAdmin = (question: QuizQuestionRowShape) => ({
  id: question.id,
  quizId: question.quizId,
  question: question.question,
  options: question.options,
  correctIndex: question.correctIndex,
  explanation: question.explanation,
  marks: question.marks,
  negativeMarks: question.negativeMarks,
  displayOrder: question.displayOrder,
  createdAt: iso(question.createdAt),
  updatedAt: iso(question.updatedAt),
});

export const formatQuizAdmin = (
  quiz: QuizRowShape,
  questions: QuizQuestionRowShape[],
  extras: Record<string, unknown> = {}
) => {
  const window = resolveQuizWindow(quiz);
  return {
    id: quiz.id,
    sessionId: quiz.sessionId,
    courseId: quiz.courseId,
    title: quiz.title,
    description: quiz.description,
    status: quiz.status,
    effectiveStatus: window.effectiveStatus,
    startsAt: iso(quiz.startsAt),
    endsAt: iso(quiz.endsAt),
    durationSeconds: quiz.durationSeconds,
    activatedAt: iso(quiz.activatedAt),
    endedAt: iso(quiz.endedAt),
    effectiveStartsAt: iso(window.startAt),
    effectiveEndsAt: iso(window.endAt),
    remainingSeconds: window.remainingSeconds,
    createdByUserId: quiz.createdByUserId,
    createdAt: iso(quiz.createdAt),
    updatedAt: iso(quiz.updatedAt),
    questions: questions.map(formatQuizQuestionAdmin),
    totalQuestions: questions.length,
    totalMarks: questions.reduce((sum, question) => sum + question.marks, 0),
    ...extras,
  };
};

export const formatStudentQuizBase = (
  quiz: QuizRowShape,
  questions: QuizQuestionRowShape[],
  now: Date = new Date()
) => {
  const window = resolveQuizWindow(quiz, now);
  return {
    id: quiz.id,
    sessionId: quiz.sessionId,
    courseId: quiz.courseId,
    title: quiz.title,
    description: quiz.description,
    status: window.effectiveStatus,
    startsAt: iso(window.startAt),
    endsAt: iso(window.endAt),
    durationSeconds: quiz.durationSeconds,
    activatedAt: iso(quiz.activatedAt),
    endedAt: iso(quiz.endedAt),
    serverTime: now.toISOString(),
    remainingSeconds: window.remainingSeconds,
    totalQuestions: questions.length,
    totalMarks: questions.reduce((sum, question) => sum + question.marks, 0),
  };
};

export const formatStudentQuiz = (
  quiz: QuizRowShape,
  questions: QuizQuestionRowShape[],
  attempts: QuizAttemptRowShape[],
  now: Date = new Date()
) => {
  const attemptByQuestion = new Map(
    attempts.map((attempt) => [attempt.questionId, attempt])
  );
  return {
    ...formatStudentQuizBase(quiz, questions, now),
    answeredCount: attempts.length,
    questions: questions.map((question) => {
      const attempt = attemptByQuestion.get(question.id);
      return {
        id: question.id,
        question: question.question,
        options: question.options,
        marks: question.marks,
        negativeMarks: question.negativeMarks,
        displayOrder: question.displayOrder,
        selectedOptionIndex: attempt?.selectedOptionIndex ?? null,
        answeredAt: attempt ? iso(attempt.submittedAt) : null,
      };
    }),
  };
};

export const formatStudentQuizResult = (
  quiz: QuizRowShape,
  questions: QuizQuestionRowShape[],
  attempts: QuizAttemptRowShape[],
  now: Date = new Date()
) => {
  const window = resolveQuizWindow(quiz, now);
  const summary = summarizeQuizAttempts(questions, attempts);

  if (window.effectiveStatus !== "ENDED") {
    return {
      quiz: formatStudentQuizBase(quiz, questions, now),
      resultAvailable: false as const,
      answeredCount: summary.answeredCount,
      totalQuestions: summary.totalQuestions,
    };
  }

  const attemptByQuestion = new Map(
    attempts.map((attempt) => [attempt.questionId, attempt])
  );
  return {
    quiz: formatStudentQuizBase(quiz, questions, now),
    resultAvailable: true as const,
    result: {
      ...summary,
      submittedAt: attempts.length
        ? iso(
            attempts.reduce(
              (latest, attempt) =>
                attempt.submittedAt.getTime() > latest.getTime()
                  ? attempt.submittedAt
                  : latest,
              attempts[0].submittedAt
            )
          )
        : null,
      questions: questions.map((question) => {
        const attempt = attemptByQuestion.get(question.id);
        return {
          id: question.id,
          question: question.question,
          options: question.options,
          correctIndex: question.correctIndex,
          explanation: question.explanation,
          marks: question.marks,
          negativeMarks: question.negativeMarks,
          displayOrder: question.displayOrder,
          selectedOptionIndex: attempt?.selectedOptionIndex ?? null,
          isCorrect: attempt?.isCorrect ?? null,
          marksAwarded: attempt?.marksAwarded ?? 0,
          timeTakenSec: attempt?.timeTakenSec ?? null,
          submittedAt: attempt ? iso(attempt.submittedAt) : null,
        };
      }),
    },
  };
};

export interface FeedbackRowShape {
  id: string;
  sessionId: string;
  userId: string;
  enrollmentId: string | null;
  rating: number;
  comment: string;
  isAnonymous: boolean;
  createdAt: Date;
  updatedAt: Date | null;
}

export const formatFeedbackStudent = (feedback: FeedbackRowShape) => ({
  id: feedback.id,
  sessionId: feedback.sessionId,
  rating: feedback.rating,
  comment: feedback.comment,
  isAnonymous: feedback.isAnonymous,
  createdAt: iso(feedback.createdAt),
  updatedAt: iso(feedback.updatedAt),
});

export const formatFeedbackAdmin = (feedback: FeedbackRowShape) => ({
  id: feedback.id,
  sessionId: feedback.sessionId,
  userId: feedback.isAnonymous ? null : feedback.userId,
  rating: feedback.rating,
  comment: feedback.comment,
  isAnonymous: feedback.isAnonymous,
  createdAt: iso(feedback.createdAt),
  updatedAt: iso(feedback.updatedAt),
});

export interface AttendanceRowShape {
  id: string;
  sessionId: string;
  userId: string;
  enrollmentId: string | null;
  firstJoinedAt: Date;
  lastHeartbeatAt: Date | null;
  leftAt: Date | null;
  totalWatchSeconds: number;
  heartbeatCount: number;
  joinCount: number;
  status: string;
  createdAt: Date;
  updatedAt: Date | null;
}

export const formatAttendanceRow = (
  row: AttendanceRowShape,
  extras: Record<string, unknown> = {}
) => ({
  id: row.id,
  sessionId: row.sessionId,
  userId: row.userId,
  enrollmentId: row.enrollmentId,
  firstJoinedAt: iso(row.firstJoinedAt),
  lastHeartbeatAt: iso(row.lastHeartbeatAt),
  leftAt: iso(row.leftAt),
  totalWatchSeconds: row.totalWatchSeconds,
  heartbeatCount: row.heartbeatCount,
  joinCount: row.joinCount,
  status: row.status,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
  ...extras,
});
