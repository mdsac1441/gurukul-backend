import { Elysia, t } from "elysia";
import { uuidParam } from "../../admin/helpers";
import { integer } from "../../admin/types";

const DATE_STRING = (description: string) =>
  t.String({ minLength: 1, maxLength: 40, description });

const nullableDate = (description: string) =>
  t.Optional(t.Union([DATE_STRING(description), t.Null()]));

const nullableUuid = (description: string) =>
  t.Optional(t.Union([uuidParam(description), t.Null()]));

const nullableString = (maxLength: number) =>
  t.Optional(t.Union([t.String({ maxLength }), t.Null()]));

const optionalUuid = (description: string) => t.Optional(uuidParam(description));

const page = t.Optional(t.Integer({ minimum: 1, maximum: 10_000 }));
const limit = t.Optional(t.Integer({ minimum: 1, maximum: 100 }));

const liveProviderSchema = t.Literal("YOUTUBE");
const privacySchema = t.Union([
  t.Literal("PUBLIC"),
  t.Literal("UNLISTED"),
  t.Literal("PRIVATE"),
]);
const sessionStatusSchema = t.Union([
  t.Literal("DRAFT"),
  t.Literal("SCHEDULED"),
  t.Literal("LIVE"),
  t.Literal("ENDED"),
  t.Literal("CANCELLED"),
]);
const quizStatusSchema = t.Union([
  t.Literal("DRAFT"),
  t.Literal("SCHEDULED"),
  t.Literal("ACTIVE"),
  t.Literal("ENDED"),
  t.Literal("CANCELLED"),
]);
const doubtStatusSchema = t.Union([
  t.Literal("OPEN"),
  t.Literal("ANSWERED"),
  t.Literal("RESOLVED"),
  t.Literal("HIDDEN"),
]);
const studentDoubtStatusSchema = t.Union([
  t.Literal("OPEN"),
  t.Literal("ANSWERED"),
  t.Literal("RESOLVED"),
]);
const recordingStatusSchema = t.Union([
  t.Literal("PENDING"),
  t.Literal("APPROVED"),
  t.Literal("REJECTED"),
]);

const youtubeVideoIdField = (required: boolean) =>
  required
    ? t.String({ minLength: 6, maxLength: 20 })
    : t.Optional(t.Union([t.String({ minLength: 6, maxLength: 20 }), t.Null()]));

const googleLinkBodySchema = t.Object({
  code: t.String({ minLength: 1, maxLength: 4096 }),
  state: t.String({ minLength: 1, maxLength: 4096 }),
});

const playbackTokenBodySchema = t.Object({
  playbackToken: t.String({ minLength: 20, maxLength: 4096 }),
});

/// Admin schemas

export const sessionCreateBodySchema = t.Object({
  courseId: uuidParam("Course id"),
  subjectId: nullableUuid("Subject id"),
  title: t.String({ minLength: 1, maxLength: 255 }),
  description: t.Optional(t.String({ maxLength: 20_000 })),
  privacyStatus: t.Optional(privacySchema),
  startsAt: DATE_STRING("Session start time"),
  endsAt: nullableDate("Session end time"),
  youtubeVideoId: youtubeVideoIdField(false),
});

export const sessionPatchBodySchema = t.Object({
  subjectId: nullableUuid("Subject id"),
  title: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
  description: t.Optional(t.String({ maxLength: 20_000 })),
  privacyStatus: t.Optional(privacySchema),
  startsAt: t.Optional(DATE_STRING("Session start time")),
  endsAt: nullableDate("Session end time"),
});

export const sessionParamsSchema = t.Object({
  sessionId: uuidParam("Live session id"),
});

export const sessionListQuerySchema = t.Object({
  courseId: optionalUuid("Course id"),
  status: t.Optional(sessionStatusSchema),
  search: t.Optional(t.String({ maxLength: 100 })),
  from: t.Optional(DATE_STRING("Filter start date")),
  to: t.Optional(DATE_STRING("Filter end date")),
  page,
  limit,
});

export const sessionYoutubeVideoBodySchema = t.Object({
  youtubeVideoId: youtubeVideoIdField(true) as ReturnType<typeof t.String>,
});

export const facultyAssignmentCreateBodySchema = t.Object({
  facultyId: optionalUuid("Faculty id"),
  userId: optionalUuid("User id"),
  role: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  isPrimary: t.Optional(t.Boolean()),
});

export const facultyAssignmentPatchBodySchema = t.Object({
  role: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  isPrimary: t.Optional(t.Boolean()),
});

export const facultyAssignmentParamsSchema = t.Object({
  sessionId: uuidParam("Live session id"),
  assignmentId: uuidParam("Faculty assignment id"),
});

export const quizCreateBodySchema = t.Object({
  sessionId: uuidParam("Live session id"),
  title: t.String({ minLength: 1, maxLength: 255 }),
  description: t.Optional(t.String({ maxLength: 20_000 })),
  startsAt: nullableDate("Quiz start time"),
  endsAt: nullableDate("Quiz end time"),
  durationSeconds: t.Optional(
    t.Union([integer({ minimum: 1, maximum: 86_400 }), t.Null()])
  ),
});

export const quizPatchBodySchema = t.Object({
  title: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
  description: t.Optional(t.String({ maxLength: 20_000 })),
  startsAt: nullableDate("Quiz start time"),
  endsAt: nullableDate("Quiz end time"),
  durationSeconds: t.Optional(
    t.Union([integer({ minimum: 1, maximum: 86_400 }), t.Null()])
  ),
});

export const quizParamsSchema = t.Object({
  quizId: uuidParam("Quiz id"),
});

export const quizListQuerySchema = t.Object({
  sessionId: optionalUuid("Live session id"),
  courseId: optionalUuid("Course id"),
  status: t.Optional(quizStatusSchema),
  page,
  limit,
});

export const quizQuestionCreateBodySchema = t.Object({
  question: t.String({ minLength: 1, maxLength: 10_000 }),
  options: t.Array(t.String({ minLength: 1, maxLength: 2000 }), {
    minItems: 2,
    maxItems: 6,
  }),
  correctIndex: integer({ minimum: 0, maximum: 5 }),
  explanation: t.Optional(t.String({ maxLength: 20_000 })),
  marks: t.Optional(integer({ minimum: 1, maximum: 100_000 })),
  negativeMarks: t.Optional(integer({ minimum: 0, maximum: 100_000 })),
  displayOrder: t.Optional(integer({ minimum: 0, maximum: 2_147_483_647 })),
});

export const quizQuestionPatchBodySchema = t.Partial(
  quizQuestionCreateBodySchema
);

export const quizQuestionParamsSchema = t.Object({
  quizId: uuidParam("Quiz id"),
  questionId: uuidParam("Quiz question id"),
});

export const quizScheduleBodySchema = t.Object({
  startsAt: DATE_STRING("Quiz start time"),
  endsAt: nullableDate("Quiz end time"),
  durationSeconds: t.Optional(
    t.Union([integer({ minimum: 1, maximum: 86_400 }), t.Null()])
  ),
});

export const reportPaginationQuerySchema = t.Object({
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
});

export const adminDoubtListQuerySchema = t.Object({
  sessionId: optionalUuid("Live session id"),
  courseId: optionalUuid("Course id"),
  status: t.Optional(doubtStatusSchema),
  page,
  limit,
});

export const doubtParamsSchema = t.Object({
  doubtId: uuidParam("Doubt id"),
});

export const adminDoubtPatchBodySchema = t.Object({
  status: t.Optional(doubtStatusSchema),
  isPinned: t.Optional(t.Boolean()),
  moderationNote: nullableString(500),
});

export const doubtReplyCreateBodySchema = t.Object({
  message: t.String({ minLength: 1, maxLength: 2000 }),
});

export const doubtReplyParamsSchema = t.Object({
  doubtId: uuidParam("Doubt id"),
  replyId: uuidParam("Doubt reply id"),
});

export const adminRecordingListQuerySchema = t.Object({
  courseId: optionalUuid("Course id"),
  sessionId: optionalUuid("Live session id"),
  status: t.Optional(recordingStatusSchema),
  page,
  limit,
});

export const recordingCreateBodySchema = t.Object({
  sessionId: uuidParam("Live session id"),
  youtubeVideoId: youtubeVideoIdField(true) as ReturnType<typeof t.String>,
  title: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
  description: t.Optional(t.String({ maxLength: 20_000 })),
  availableFrom: nullableDate("Recording availability start"),
  availableUntil: nullableDate("Recording availability end"),
});

export const recordingPatchBodySchema = t.Object({
  title: t.Optional(t.String({ minLength: 1, maxLength: 255 })),
  description: t.Optional(t.String({ maxLength: 20_000 })),
  availableFrom: nullableDate("Recording availability start"),
  availableUntil: nullableDate("Recording availability end"),
});

export const recordingParamsSchema = t.Object({
  recordingId: uuidParam("Recording id"),
});

export const recordingRejectBodySchema = t.Object({
  reason: t.String({ minLength: 1, maxLength: 500 }),
});

export const chatListQuerySchema = t.Object({
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
  before: t.Optional(DATE_STRING("Chat cursor")),
});

export const adminChatMessageParamsSchema = t.Object({
  sessionId: uuidParam("Live session id"),
  messageId: uuidParam("Chat message id"),
});

export const adminChatMessagePatchBodySchema = t.Object({
  isPinned: t.Boolean(),
});

/// Student schemas

export const courseLookupParamsSchema = t.Object({
  courseIdOrSlug: t.String({ minLength: 1, maxLength: 160 }),
});

export const studentSessionListQuerySchema = t.Object({
  status: t.Optional(
    t.Union([t.Literal("upcoming"), t.Literal("live"), t.Literal("ended")])
  ),
  page,
  limit,
});

export const studentDoubtListQuerySchema = t.Object({
  status: t.Optional(studentDoubtStatusSchema),
  mine: t.Optional(t.BooleanString()),
  page,
  limit,
});

export const studentDoubtCreateBodySchema = t.Object({
  question: t.String({ minLength: 1, maxLength: 2000 }),
});

export const studentChatCreateBodySchema = t.Object({
  message: t.String({ minLength: 1, maxLength: 1000 }),
});

export const studentQuizAnswerBodySchema = t.Object({
  questionId: uuidParam("Quiz question id"),
  selectedOptionIndex: integer({ minimum: 0, maximum: 5 }),
});

export const studentFeedbackBodySchema = t.Object({
  rating: integer({ minimum: 1, maximum: 5 }),
  comment: t.Optional(t.String({ maxLength: 2000 })),
  isAnonymous: t.Optional(t.Boolean()),
});

export const courseRecordingsQuerySchema = t.Object({
  page,
  limit,
});

/// Faculty schemas

export const facultySessionListQuerySchema = t.Object({
  status: t.Optional(sessionStatusSchema),
  page,
  limit,
});

export const facultyDoubtsQuerySchema = t.Object({
  status: t.Optional(doubtStatusSchema),
  page,
  limit,
});

export const facultySessionDoubtParamsSchema = t.Object({
  sessionId: uuidParam("Live session id"),
  doubtId: uuidParam("Doubt id"),
});

export const facultySessionReplyParamsSchema = t.Object({
  sessionId: uuidParam("Live session id"),
  doubtId: uuidParam("Doubt id"),
  replyId: uuidParam("Doubt reply id"),
});

/// Static types

export type SessionCreateBody = typeof sessionCreateBodySchema.static;
export type SessionPatchBody = typeof sessionPatchBodySchema.static;
export type SessionListQuery = typeof sessionListQuerySchema.static;
export type FacultyAssignmentCreateBody =
  typeof facultyAssignmentCreateBodySchema.static;
export type FacultyAssignmentPatchBody =
  typeof facultyAssignmentPatchBodySchema.static;
export type QuizCreateBody = typeof quizCreateBodySchema.static;
export type QuizPatchBody = typeof quizPatchBodySchema.static;
export type QuizListQuery = typeof quizListQuerySchema.static;
export type QuizQuestionCreateBody =
  typeof quizQuestionCreateBodySchema.static;
export type QuizQuestionPatchBody = typeof quizQuestionPatchBodySchema.static;
export type QuizScheduleBody = typeof quizScheduleBodySchema.static;
export type AdminDoubtListQuery = typeof adminDoubtListQuerySchema.static;
export type AdminDoubtPatchBody = typeof adminDoubtPatchBodySchema.static;
export type DoubtReplyCreateBody = typeof doubtReplyCreateBodySchema.static;
export type AdminRecordingListQuery =
  typeof adminRecordingListQuerySchema.static;
export type RecordingCreateBody = typeof recordingCreateBodySchema.static;
export type RecordingPatchBody = typeof recordingPatchBodySchema.static;
export type RecordingRejectBody = typeof recordingRejectBodySchema.static;
export type ChatListQuery = typeof chatListQuerySchema.static;
export type StudentSessionListQuery =
  typeof studentSessionListQuerySchema.static;
export type StudentDoubtListQuery = typeof studentDoubtListQuerySchema.static;
export type StudentDoubtCreateBody =
  typeof studentDoubtCreateBodySchema.static;
export type StudentChatCreateBody =
  typeof studentChatCreateBodySchema.static;
export type StudentQuizAnswerBody =
  typeof studentQuizAnswerBodySchema.static;
export type StudentFeedbackBody = typeof studentFeedbackBodySchema.static;
export type CourseRecordingsQuery = typeof courseRecordingsQuerySchema.static;
export type FacultySessionListQuery =
  typeof facultySessionListQuerySchema.static;
export type FacultyDoubtsQuery = typeof facultyDoubtsQuerySchema.static;
export type GoogleLinkBody = typeof googleLinkBodySchema.static;
export type PlaybackTokenBody = typeof playbackTokenBodySchema.static;

/// Elysia model registries

export const adminLiveModelType = new Elysia().model({
  "admin.live.session.create": sessionCreateBodySchema,
  "admin.live.session.patch": sessionPatchBodySchema,
  "admin.live.session.params": sessionParamsSchema,
  "admin.live.session.list.query": sessionListQuerySchema,
  "admin.live.session.youtubeVideo": sessionYoutubeVideoBodySchema,
  "admin.live.faculty.create": facultyAssignmentCreateBodySchema,
  "admin.live.faculty.patch": facultyAssignmentPatchBodySchema,
  "admin.live.faculty.params": facultyAssignmentParamsSchema,
  "admin.live.quiz.create": quizCreateBodySchema,
  "admin.live.quiz.patch": quizPatchBodySchema,
  "admin.live.quiz.params": quizParamsSchema,
  "admin.live.quiz.list.query": quizListQuerySchema,
  "admin.live.quiz.question.create": quizQuestionCreateBodySchema,
  "admin.live.quiz.question.patch": quizQuestionPatchBodySchema,
  "admin.live.quiz.question.params": quizQuestionParamsSchema,
  "admin.live.quiz.schedule": quizScheduleBodySchema,
  "admin.live.doubt.list.query": adminDoubtListQuerySchema,
  "admin.live.doubt.params": doubtParamsSchema,
  "admin.live.doubt.patch": adminDoubtPatchBodySchema,
  "admin.live.doubt.reply.create": doubtReplyCreateBodySchema,
  "admin.live.doubt.reply.params": doubtReplyParamsSchema,
  "admin.live.recording.list.query": adminRecordingListQuerySchema,
  "admin.live.recording.create": recordingCreateBodySchema,
  "admin.live.recording.patch": recordingPatchBodySchema,
  "admin.live.recording.params": recordingParamsSchema,
  "admin.live.recording.reject": recordingRejectBodySchema,
  "admin.live.chat.list.query": chatListQuerySchema,
  "admin.live.chat.message.params": adminChatMessageParamsSchema,
  "admin.live.chat.message.patch": adminChatMessagePatchBodySchema,
  "admin.live.report.query": reportPaginationQuerySchema,
  "admin.live.google.link": googleLinkBodySchema,
});

export const studentCourseSessionParamsSchema = t.Object({
  courseIdOrSlug: t.String({ minLength: 1, maxLength: 160 }),
  sessionId: uuidParam("Live session id"),
});

export const studentCourseSessionDoubtParamsSchema = t.Object({
  courseIdOrSlug: t.String({ minLength: 1, maxLength: 160 }),
  sessionId: uuidParam("Live session id"),
  doubtId: uuidParam("Doubt id"),
});

export const studentLiveModelType = new Elysia().model({
  "student.live.course.params": courseLookupParamsSchema,
  "student.live.courseSession.params": studentCourseSessionParamsSchema,
  "student.live.courseSessionDoubt.params": studentCourseSessionDoubtParamsSchema,
  "student.live.session.params": sessionParamsSchema,
  "student.live.session.list.query": studentSessionListQuerySchema,
  "student.live.playback.token": playbackTokenBodySchema,
  "student.live.chat.create": studentChatCreateBodySchema,
  "student.live.chat.list.query": chatListQuerySchema,
  "student.live.doubt.list.query": studentDoubtListQuerySchema,
  "student.live.doubt.create": studentDoubtCreateBodySchema,
  "student.live.doubt.params": doubtParamsSchema,
  "student.live.quiz.params": quizParamsSchema,
  "student.live.quiz.answer": studentQuizAnswerBodySchema,
  "student.live.feedback.create": studentFeedbackBodySchema,
  "student.live.recording.params": recordingParamsSchema,
  "student.live.recording.list.query": courseRecordingsQuerySchema,
});

export const facultyDoubtPatchBodySchema = t.Object({
  status: t.Optional(doubtStatusSchema),
  isPinned: t.Optional(t.Boolean()),
  moderationNote: nullableString(500),
});

export const facultyLiveModelType = new Elysia().model({
  "faculty.live.session.params": sessionParamsSchema,
  "faculty.live.session.list.query": facultySessionListQuerySchema,
  "faculty.live.report.query": reportPaginationQuerySchema,
  "faculty.live.doubts.query": facultyDoubtsQuerySchema,
  "faculty.live.doubt.params": facultySessionDoubtParamsSchema,
  "faculty.live.doubt.patch": facultyDoubtPatchBodySchema,
  "faculty.live.reply.params": facultySessionReplyParamsSchema,
  "faculty.live.reply.create": doubtReplyCreateBodySchema,
  "faculty.live.google.link": googleLinkBodySchema,
});

export type FacultyDoubtPatchBody = typeof facultyDoubtPatchBodySchema.static;
export type ReportPaginationQuery = typeof reportPaginationQuerySchema.static;
