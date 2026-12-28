import { Elysia } from "elysia";
import { adminMiddleware } from "../../../admin/middleware";
import { AppHttpError, assertAdminPermission } from "../../helpers";
import {
  activateAdminQuizService,
  approveAdminRecordingService,
  cancelAdminQuizService,
  createAdminDoubtReplyService,
  createAdminQuizQuestionService,
  createAdminQuizService,
  createAdminRecordingService,
  createAdminSessionBroadcastService,
  createAdminSessionFacultyService,
  createAdminSessionService,
  deleteAdminChatMessageService,
  deleteAdminDoubtReplyService,
  deleteAdminQuizQuestionService,
  deleteAdminQuizService,
  deleteAdminRecordingService,
  deleteAdminSessionFacultyService,
  deleteAdminSessionService,
  endAdminQuizService,
  endAdminSessionService,
  getAdminDoubtService,
  getAdminQuizReportService,
  getAdminQuizService,
  getAdminRecordingService,
  getAdminSessionAttendanceReportService,
  getAdminSessionFeedbackReportService,
  getAdminSessionQuizReportService,
  getAdminSessionService,
  getGoogleConnectUrlService,
  getGoogleStatusService,
  linkGoogleAccountService,
  listAdminDoubtsService,
  listAdminQuizzesService,
  listAdminRecordingsService,
  listAdminSessionChatService,
  listAdminSessionFacultyService,
  listAdminSessionsService,
  rejectAdminRecordingService,
  scheduleAdminQuizService,
  scheduleAdminSessionService,
  startAdminSessionService,
  syncAdminSessionVideoService,
  unlinkGoogleAccountService,
  updateAdminChatMessageService,
  updateAdminDoubtService,
  updateAdminQuizQuestionService,
  updateAdminQuizService,
  updateAdminRecordingService,
  updateAdminSessionFacultyService,
  updateAdminSessionService,
  verifyAdminRecordingService,
} from "../../services";
import { adminLiveModelType } from "../../types";
import type {
  AdminDoubtListQuery,
  AdminDoubtPatchBody,
  AdminRecordingListQuery,
  ChatListQuery,
  DoubtReplyCreateBody,
  FacultyAssignmentCreateBody,
  FacultyAssignmentPatchBody,
  GoogleLinkBody,
  QuizCreateBody,
  QuizListQuery,
  QuizPatchBody,
  QuizQuestionCreateBody,
  QuizQuestionPatchBody,
  QuizScheduleBody,
  RecordingCreateBody,
  RecordingPatchBody,
  RecordingRejectBody,
  ReportPaginationQuery,
  SessionCreateBody,
  SessionListQuery,
  SessionPatchBody,
} from "../../types";

const tag = "Admin";

const ok = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 200;
  return { success: true, code: 200, msg, data };
};

const created = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 201;
  return { success: true, code: 201, msg, data };
};

const assertDbBackedAdmin = (admin: { source: "db" | "env" }) => {
  if (admin.source !== "db") {
    throw new AppHttpError(
      409,
      "The shared environment admin cannot link Google accounts because it has no database-backed user profile"
    );
  }
};

const xAdminLiveRoutes = new Elysia()
  .use(adminLiveModelType)
  .use(adminMiddleware)

  /// Sessions
  .get(
    "/live/sessions",
    async ({ query, admin, set }) => {
      const data = await listAdminSessionsService(
        admin,
        query as SessionListQuery
      );
      return ok(set, "Live sessions retrieved successfully", data);
    },
    {
      query: "admin.live.session.list.query",
      detail: {
        tags: [tag],
        summary: "List live sessions",
        description:
          "Lists live classroom sessions with filters for course, status, search and start-time window. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/sessions",
    async ({ body, admin, set }) => {
      const data = await createAdminSessionService(
        admin,
        body as SessionCreateBody
      );
      return created(set, "Live session created successfully", data);
    },
    {
      body: "admin.live.session.create",
      detail: {
        tags: [tag],
        summary: "Create a live session",
        description:
          "Creates a draft session for a course. Optionally verifies and attaches an existing YouTube video using the admin or channel owner credentials. Private or non-embeddable videos are stored with playbackSupported=false and an explicit reason. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/sessions/:sessionId",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await getAdminSessionService(admin, sessionId);
      return ok(set, "Live session retrieved successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "Get live session details",
        description:
          "Returns session state, verified YouTube playback capability, broadcast/ingestion details when app-managed, and assigned faculty. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/sessions/:sessionId",
    async ({ params, body, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await updateAdminSessionService(
        admin,
        sessionId,
        body as SessionPatchBody
      );
      return ok(set, "Live session updated successfully", data);
    },
    {
      params: "admin.live.session.params",
      body: "admin.live.session.patch",
      detail: {
        tags: [tag],
        summary: "Update a draft or scheduled session",
        description:
          "Updates session metadata and schedule. If the session has an app-managed YouTube broadcast, metadata updates are synced to YouTube. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/sessions/:sessionId",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await deleteAdminSessionService(admin, sessionId);
      return ok(set, "Live session deleted successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "Delete a live session",
        description:
          "Soft deletes draft, scheduled or cancelled sessions and removes any app-managed YouTube broadcast and stream first. Requires live:manage.",
      },
    }
  )
  .put(
    "/live/sessions/:sessionId/youtube-video",
    async ({ params, body, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const { youtubeVideoId } = body as { youtubeVideoId: string };
      const data = await syncAdminSessionVideoService(
        admin,
        sessionId,
        youtubeVideoId
      );
      return ok(set, "YouTube video attached successfully", data);
    },
    {
      params: "admin.live.session.params",
      body: "admin.live.session.youtubeVideo",
      detail: {
        tags: [tag],
        summary: "Attach or replace a session's YouTube video",
        description:
          "Fetches the video from YouTube Data API and stores verified privacy/embedding metadata. Private or embedding-disabled videos are never considered playable. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/sessions/:sessionId/youtube-broadcast",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await createAdminSessionBroadcastService(admin, sessionId);
      return created(set, "YouTube live broadcast created successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "Create and bind a YouTube live broadcast",
        description:
          "Creates a YouTube liveStream and liveBroadcast on the database-backed admin's linked YouTube channel, binds them, and stores RTMP ingestion details for the admin response only. Private broadcasts are rejected. Requires live:manage and a linked Google/YouTube account.",
      },
    }
  )
  .post(
    "/live/sessions/:sessionId/schedule",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await scheduleAdminSessionService(admin, sessionId);
      return ok(set, "Live session scheduled successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "Schedule a live session",
        description:
          "Re-verifies the attached YouTube video or broadcast with YouTube and schedules the session. Private or non-embeddable content is rejected. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/sessions/:sessionId/start",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await startAdminSessionService(admin, sessionId);
      return ok(set, "Live session started successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "Start a scheduled live session",
        description:
          "Verifies the YouTube video is live and embeddable, transitions an app-managed YouTube broadcast to live when needed, then marks the session live. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/sessions/:sessionId/end",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await endAdminSessionService(admin, sessionId);
      return ok(set, "Live session ended successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "End a live session",
        description:
          "Completes an app-managed YouTube broadcast, marks the session ended and closes open playback and attendance sessions. Requires live:manage.",
      },
    }
  )

  /// Faculty assignment
  .get(
    "/live/sessions/:sessionId/faculty",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await listAdminSessionFacultyService(admin, sessionId);
      return ok(set, "Session faculty retrieved successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "List session faculty assignments",
        description:
          "Returns faculty/profile and user links assigned to the session. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/sessions/:sessionId/faculty",
    async ({ params, body, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await createAdminSessionFacultyService(
        admin,
        sessionId,
        body as FacultyAssignmentCreateBody
      );
      return created(set, "Faculty assigned to session successfully", data);
    },
    {
      params: "admin.live.session.params",
      body: "admin.live.faculty.create",
      detail: {
        tags: [tag],
        summary: "Assign faculty or a faculty user to a session",
        description:
          "Links an existing faculty profile and/or active user account to the session. Assigning a userId grants faculty API access to that session. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/sessions/:sessionId/faculty/:assignmentId",
    async ({ params, body, admin, set }) => {
      const { sessionId, assignmentId } = params as {
        sessionId: string;
        assignmentId: string;
      };
      const data = await updateAdminSessionFacultyService(
        admin,
        sessionId,
        assignmentId,
        body as FacultyAssignmentPatchBody
      );
      return ok(set, "Faculty assignment updated successfully", data);
    },
    {
      params: "admin.live.faculty.params",
      body: "admin.live.faculty.patch",
      detail: {
        tags: [tag],
        summary: "Update a faculty assignment",
        description:
          "Updates the assignment role or primary faculty flag. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/sessions/:sessionId/faculty/:assignmentId",
    async ({ params, admin, set }) => {
      const { sessionId, assignmentId } = params as {
        sessionId: string;
        assignmentId: string;
      };
      const data = await deleteAdminSessionFacultyService(
        admin,
        sessionId,
        assignmentId
      );
      return ok(set, "Faculty assignment removed successfully", data);
    },
    {
      params: "admin.live.faculty.params",
      detail: {
        tags: [tag],
        summary: "Remove a faculty assignment",
        description:
          "Removes a faculty assignment and revokes that user's faculty access to the session. Requires live:manage.",
      },
    }
  )

  /// Reports, feedback and chat moderation
  .get(
    "/live/sessions/:sessionId/attendance",
    async ({ params, query, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await getAdminSessionAttendanceReportService(
        admin,
        sessionId,
        query as ReportPaginationQuery
      );
      return ok(set, "Attendance report retrieved successfully", data);
    },
    {
      params: "admin.live.session.params",
      query: "admin.live.report.query",
      detail: {
        tags: [tag],
        summary: "Get session attendance report",
        description:
          "Aggregates attendance and watch time computed from server-side join/heartbeat/leave events, including enrolled count and status breakdown. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/sessions/:sessionId/feedback",
    async ({ params, query, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await getAdminSessionFeedbackReportService(
        admin,
        sessionId,
        query as ReportPaginationQuery
      );
      return ok(set, "Feedback report retrieved successfully", data);
    },
    {
      params: "admin.live.session.params",
      query: "admin.live.report.query",
      detail: {
        tags: [tag],
        summary: "Get session feedback report",
        description:
          "Returns rating distribution, average rating and response list. Anonymous responses are not linked to user identity. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/sessions/:sessionId/quiz-report",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await getAdminSessionQuizReportService(admin, sessionId);
      return ok(set, "Session quiz report retrieved successfully", data);
    },
    {
      params: "admin.live.session.params",
      detail: {
        tags: [tag],
        summary: "Get all quiz reports for a session",
        description:
          "Returns per-quiz summaries, question statistics and student answer breakdowns for every quiz in the session. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/sessions/:sessionId/chat",
    async ({ params, query, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await listAdminSessionChatService(
        admin,
        sessionId,
        query as ChatListQuery
      );
      return ok(set, "Session chat retrieved successfully", data);
    },
    {
      params: "admin.live.session.params",
      query: "admin.live.chat.list.query",
      detail: {
        tags: [tag],
        summary: "List session chat messages for moderation",
        description:
          "Lists chat messages including deleted ones with user info. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/sessions/:sessionId/chat/:messageId",
    async ({ params, body, admin, set }) => {
      const { sessionId, messageId } = params as {
        sessionId: string;
        messageId: string;
      };
      const data = await updateAdminChatMessageService(
        admin,
        sessionId,
        messageId,
        body as { isPinned: boolean }
      );
      return ok(set, "Chat message updated successfully", data);
    },
    {
      params: "admin.live.chat.message.params",
      body: "admin.live.chat.message.patch",
      detail: {
        tags: [tag],
        summary: "Pin or unpin a chat message",
        description: "Updates the pinned flag of a non-deleted chat message. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/sessions/:sessionId/chat/:messageId",
    async ({ params, admin, set }) => {
      const { sessionId, messageId } = params as {
        sessionId: string;
        messageId: string;
      };
      const data = await deleteAdminChatMessageService(
        admin,
        sessionId,
        messageId
      );
      return ok(set, "Chat message deleted successfully", data);
    },
    {
      params: "admin.live.chat.message.params",
      detail: {
        tags: [tag],
        summary: "Delete a chat message",
        description: "Soft deletes a chat message during moderation. Requires live:manage.",
      },
    }
  )

  /// Quizzes
  .get(
    "/live/quizzes",
    async ({ query, admin, set }) => {
      const data = await listAdminQuizzesService(admin, query as QuizListQuery);
      return ok(set, "Quizzes retrieved successfully", data);
    },
    {
      query: "admin.live.quiz.list.query",
      detail: {
        tags: [tag],
        summary: "List live quizzes",
        description:
          "Lists quizzes with effective status computed from the server clock. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/quizzes",
    async ({ body, admin, set }) => {
      const data = await createAdminQuizService(admin, body as QuizCreateBody);
      return created(set, "Quiz created successfully", data);
    },
    {
      body: "admin.live.quiz.create",
      detail: {
        tags: [tag],
        summary: "Create a live quiz",
        description:
          "Creates a draft quiz attached to a live session's course. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/quizzes/:quizId",
    async ({ params, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await getAdminQuizService(admin, quizId);
      return ok(set, "Quiz retrieved successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Get a quiz with questions",
        description:
          "Returns quiz timing/effective status and all questions including correct answers and explanations. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/quizzes/:quizId",
    async ({ params, body, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await updateAdminQuizService(
        admin,
        quizId,
        body as QuizPatchBody
      );
      return ok(set, "Quiz updated successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      body: "admin.live.quiz.patch",
      detail: {
        tags: [tag],
        summary: "Update a draft or scheduled quiz",
        description:
          "Updates quiz metadata/timing before activation. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/quizzes/:quizId",
    async ({ params, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await deleteAdminQuizService(admin, quizId);
      return ok(set, "Quiz deleted successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Delete a quiz",
        description:
          "Soft deletes a non-active quiz that has no submitted answers. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/quizzes/:quizId/questions",
    async ({ params, body, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await createAdminQuizQuestionService(
        admin,
        quizId,
        body as QuizQuestionCreateBody
      );
      return created(set, "Quiz question created successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      body: "admin.live.quiz.question.create",
      detail: {
        tags: [tag],
        summary: "Add a question to a quiz",
        description:
          "Adds a multiple-choice question with server-stored correct option, marks and optional negative marks. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/quizzes/:quizId/questions/:questionId",
    async ({ params, body, admin, set }) => {
      const { quizId, questionId } = params as {
        quizId: string;
        questionId: string;
      };
      const data = await updateAdminQuizQuestionService(
        admin,
        quizId,
        questionId,
        body as QuizQuestionPatchBody
      );
      return ok(set, "Quiz question updated successfully", data);
    },
    {
      params: "admin.live.quiz.question.params",
      body: "admin.live.quiz.question.patch",
      detail: {
        tags: [tag],
        summary: "Update a quiz question",
        description:
          "Updates question content/options/scoring before the quiz is activated. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/quizzes/:quizId/questions/:questionId",
    async ({ params, admin, set }) => {
      const { quizId, questionId } = params as {
        quizId: string;
        questionId: string;
      };
      const data = await deleteAdminQuizQuestionService(
        admin,
        quizId,
        questionId
      );
      return ok(set, "Quiz question deleted successfully", data);
    },
    {
      params: "admin.live.quiz.question.params",
      detail: {
        tags: [tag],
        summary: "Delete a quiz question",
        description:
          "Removes a question before the quiz is activated. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/quizzes/:quizId/schedule",
    async ({ params, body, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await scheduleAdminQuizService(
        admin,
        quizId,
        body as QuizScheduleBody
      );
      return ok(set, "Quiz scheduled successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      body: "admin.live.quiz.schedule",
      detail: {
        tags: [tag],
        summary: "Schedule a quiz",
        description:
          "Schedules a quiz in the future with a server-enforced end time or duration. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/quizzes/:quizId/activate",
    async ({ params, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await activateAdminQuizService(admin, quizId);
      return ok(set, "Quiz activated successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Activate a quiz immediately",
        description:
          "Starts an eligible quiz now with a server-enforced timer. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/quizzes/:quizId/end",
    async ({ params, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await endAdminQuizService(admin, quizId);
      return ok(set, "Quiz ended successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "End an active quiz",
        description:
          "Ends an active quiz immediately and reveals results to students. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/quizzes/:quizId/cancel",
    async ({ params, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await cancelAdminQuizService(admin, quizId);
      return ok(set, "Quiz cancelled successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Cancel a draft or scheduled quiz",
        description:
          "Cancels a quiz before activation so it is hidden from students. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/quizzes/:quizId/report",
    async ({ params, admin, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await getAdminQuizReportService(admin, quizId);
      return ok(set, "Quiz report retrieved successfully", data);
    },
    {
      params: "admin.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Get a quiz report",
        description:
          "Returns participation summary, question statistics and per-student attempt breakdown. Requires live:manage.",
      },
    }
  )

  /// Doubts
  .get(
    "/live/doubts",
    async ({ query, admin, set }) => {
      const data = await listAdminDoubtsService(
        admin,
        query as AdminDoubtListQuery
      );
      return ok(set, "Doubts retrieved successfully", data);
    },
    {
      query: "admin.live.doubt.list.query",
      detail: {
        tags: [tag],
        summary: "List doubts for moderation",
        description:
          "Lists doubts with replies, user info and moderation state. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/doubts/:doubtId",
    async ({ params, admin, set }) => {
      const { doubtId } = params as { doubtId: string };
      const data = await getAdminDoubtService(admin, doubtId);
      return ok(set, "Doubt retrieved successfully", data);
    },
    {
      params: "admin.live.doubt.params",
      detail: {
        tags: [tag],
        summary: "Get a doubt with replies",
        description: "Returns one doubt and its replies. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/doubts/:doubtId",
    async ({ params, body, admin, set }) => {
      const { doubtId } = params as { doubtId: string };
      const data = await updateAdminDoubtService(
        admin,
        doubtId,
        body as AdminDoubtPatchBody
      );
      return ok(set, "Doubt updated successfully", data);
    },
    {
      params: "admin.live.doubt.params",
      body: "admin.live.doubt.patch",
      detail: {
        tags: [tag],
        summary: "Moderate a doubt",
        description:
          "Updates status (OPEN/ANSWERED/RESOLVED/HIDDEN), pinned flag and moderation note. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/doubts/:doubtId/replies",
    async ({ params, body, admin, set }) => {
      const { doubtId } = params as { doubtId: string };
      const data = await createAdminDoubtReplyService(
        admin,
        doubtId,
        body as DoubtReplyCreateBody
      );
      return created(set, "Doubt reply created successfully", data);
    },
    {
      params: "admin.live.doubt.params",
      body: "admin.live.doubt.reply.create",
      detail: {
        tags: [tag],
        summary: "Reply to a doubt",
        description:
          "Adds an admin reply and marks an open doubt as answered. Hidden doubts must be reopened first. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/doubts/:doubtId/replies/:replyId",
    async ({ params, admin, set }) => {
      const { doubtId, replyId } = params as {
        doubtId: string;
        replyId: string;
      };
      const data = await deleteAdminDoubtReplyService(admin, doubtId, replyId);
      return ok(set, "Doubt reply deleted successfully", data);
    },
    {
      params: "admin.live.doubt.reply.params",
      detail: {
        tags: [tag],
        summary: "Delete a doubt reply",
        description: "Soft deletes a reply from a doubt. Requires live:manage.",
      },
    }
  )

  /// Recordings
  .get(
    "/live/recordings",
    async ({ query, admin, set }) => {
      const data = await listAdminRecordingsService(
        admin,
        query as AdminRecordingListQuery
      );
      return ok(set, "Recordings retrieved successfully", data);
    },
    {
      query: "admin.live.recording.list.query",
      detail: {
        tags: [tag],
        summary: "List live class recordings",
        description:
          "Lists recording submissions in every moderation state. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/recordings",
    async ({ body, admin, set }) => {
      const data = await createAdminRecordingService(
        admin,
        body as RecordingCreateBody
      );
      return created(set, "Recording submitted successfully", data);
    },
    {
      body: "admin.live.recording.create",
      detail: {
        tags: [tag],
        summary: "Submit a YouTube recording for review",
        description:
          "Verifies the YouTube video via YouTube Data API and stores actual privacy/embedding metadata. Private or non-embeddable videos are kept pending and can never be approved. Requires live:manage.",
      },
    }
  )
  .get(
    "/live/recordings/:recordingId",
    async ({ params, admin, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await getAdminRecordingService(admin, recordingId);
      return ok(set, "Recording retrieved successfully", data);
    },
    {
      params: "admin.live.recording.params",
      detail: {
        tags: [tag],
        summary: "Get a recording",
        description:
          "Returns recording metadata, moderation state and playback support. Requires live:manage.",
      },
    }
  )
  .patch(
    "/live/recordings/:recordingId",
    async ({ params, body, admin, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await updateAdminRecordingService(
        admin,
        recordingId,
        body as RecordingPatchBody
      );
      return ok(set, "Recording updated successfully", data);
    },
    {
      params: "admin.live.recording.params",
      body: "admin.live.recording.patch",
      detail: {
        tags: [tag],
        summary: "Update recording metadata and availability",
        description:
          "Updates title, description and availability window. Changing availability for an approved recording closes existing playback sessions. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/recordings/:recordingId",
    async ({ params, admin, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await deleteAdminRecordingService(admin, recordingId);
      return ok(set, "Recording deleted successfully", data);
    },
    {
      params: "admin.live.recording.params",
      detail: {
        tags: [tag],
        summary: "Delete a recording",
        description:
          "Soft deletes a recording, revokes its availability and closes active playback sessions. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/recordings/:recordingId/verify",
    async ({ params, admin, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await verifyAdminRecordingService(admin, recordingId);
      return ok(set, "Recording verification refreshed", data);
    },
    {
      params: "admin.live.recording.params",
      detail: {
        tags: [tag],
        summary: "Re-verify a recording against YouTube",
        description:
          "Refreshes privacy/embedding metadata from YouTube. If an approved recording is no longer embeddable/playable, approval is revoked and playback sessions are closed. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/recordings/:recordingId/approve",
    async ({ params, admin, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await approveAdminRecordingService(admin, recordingId);
      return ok(set, "Recording approved successfully", data);
    },
    {
      params: "admin.live.recording.params",
      detail: {
        tags: [tag],
        summary: "Approve a recording for students",
        description:
          "Re-verifies with YouTube and approves only public/unlisted embeddable recordings within a valid availability window. Private or non-embeddable recordings are rejected with an explicit reason. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/recordings/:recordingId/reject",
    async ({ params, body, admin, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await rejectAdminRecordingService(
        admin,
        recordingId,
        body as RecordingRejectBody
      );
      return ok(set, "Recording rejected successfully", data);
    },
    {
      params: "admin.live.recording.params",
      body: "admin.live.recording.reject",
      detail: {
        tags: [tag],
        summary: "Reject a recording",
        description:
          "Rejects a recording with a reason and closes any active playback sessions. Requires live:manage.",
      },
    }
  )

  /// Google / YouTube linking
  .get(
    "/live/google",
    async ({ admin, set }) => {
      assertAdminPermission(admin, "live:manage");
      const data = await getGoogleStatusService(admin.userId);
      return ok(set, "Google account status retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "Get Google/YouTube linking status",
        description:
          "Returns whether the current admin has a linked Google account and channel, without exposing OAuth tokens. Requires live:manage.",
      },
    }
  )
  .post(
    "/live/google/connect-url",
    async ({ admin, set }) => {
      assertAdminPermission(admin, "live:manage");
      assertDbBackedAdmin(admin);
      const data = await getGoogleConnectUrlService({
        userId: admin.userId,
        actorType: "admin",
      });
      return ok(set, "Google OAuth URL generated successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "Start Google OAuth linking",
        description:
          "Generates a Google OAuth URL with signed CSRF state for a database-backed admin. Requires live:manage. The shared environment admin cannot link Google.",
      },
    }
  )
  .post(
    "/live/google/callback",
    async ({ body, admin, set }) => {
      assertAdminPermission(admin, "live:manage");
      assertDbBackedAdmin(admin);
      const payload = body as GoogleLinkBody;
      const data = await linkGoogleAccountService({
        userId: admin.userId,
        actorType: "admin",
        code: payload.code,
        state: payload.state,
      });
      return ok(set, "Google account linked successfully", data);
    },
    {
      body: "admin.live.google.link",
      detail: {
        tags: [tag],
        summary: "Complete Google OAuth linking",
        description:
          "Validates signed OAuth state, exchanges the authorization code, verifies the Google ID token (JWKS signature, issuer, audience, expiry, verified email), checks YouTube scope and stores encrypted tokens. Requires live:manage.",
      },
    }
  )
  .delete(
    "/live/google",
    async ({ admin, set }) => {
      assertAdminPermission(admin, "live:manage");
      assertDbBackedAdmin(admin);
      const data = await unlinkGoogleAccountService(admin.userId);
      return ok(set, "Google account unlinked successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "Unlink Google/YouTube account",
        description:
          "Revokes Google token(s) when possible and removes the linked account. Requires live:manage.",
      },
    }
  );

export default xAdminLiveRoutes;
