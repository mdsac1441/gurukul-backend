import { Elysia } from "elysia";
import { authMiddleware } from "../../../../middlewares/authMiddleware";
import { formatRouteError } from "../../helpers";
import {
  authorizeRecordingPlaybackService,
  authorizeSessionPlaybackService,
  createStudentChatMessageService,
  createStudentDoubtService,
  getStudentDoubtService,
  getStudentQuizResultService,
  getStudentQuizService,
  getStudentRecordingService,
  getStudentSessionService,
  heartbeatRecordingPlaybackService,
  heartbeatSessionPlaybackService,
  joinSessionPlaybackService,
  leaveRecordingPlaybackService,
  leaveSessionPlaybackService,
  listStudentCourseRecordingsService,
  listStudentDoubtsService,
  listStudentSessionChatService,
  listStudentSessionQuizzesService,
  listStudentSessionsService,
  submitStudentFeedbackService,
  submitStudentQuizAnswerService,
} from "../../services";
import { studentLiveModelType } from "../../types";
import type {
  ChatListQuery,
  CourseRecordingsQuery,
  PlaybackTokenBody,
  StudentChatCreateBody,
  StudentDoubtCreateBody,
  StudentDoubtListQuery,
  StudentFeedbackBody,
  StudentQuizAnswerBody,
  StudentSessionListQuery,
} from "../../types";

const tag = "Live";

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

const xStudentLiveHandlers = new Elysia({
  prefix: "/live",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Live classroom request failed")
  )
  .use(studentLiveModelType)
  .use(authMiddleware)
  .get(
    "/courses/:courseIdOrSlug/sessions",
    async ({ params, query, user, set }) => {
      const { courseIdOrSlug } = params as { courseIdOrSlug: string };
      const data = await listStudentSessionsService(
        user,
        courseIdOrSlug,
        query as StudentSessionListQuery
      );
      return ok(set, "Live sessions retrieved successfully", data);
    },
    {
      params: "student.live.course.params",
      query: "student.live.session.list.query",
      detail: {
        tags: [tag],
        summary: "List live sessions for an enrolled course",
        description:
          "Requires an active enrollment in the course identified by id or slug. Only scheduled, live and ended sessions are visible to students.",
      },
    }
  )
  .get(
    "/courses/:courseIdOrSlug/sessions/:sessionId",
    async ({ params, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await getStudentSessionService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
      });
      return ok(set, "Live session retrieved successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      detail: {
        tags: [tag],
        summary: "Get a live session for an enrolled course",
        description:
          "Returns session details and assigned faculty. Playback is only authorized when the session is live and its YouTube video has been verified as embeddable.",
      },
    }
  )

  /// Session playback and attendance
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/playback/authorize",
    async ({ params, request, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await authorizeSessionPlaybackService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        request,
      });
      return ok(set, "Playback authorized successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      detail: {
        tags: [tag],
        summary: "Authorize playback for a live session",
        description:
          "Verifies active enrollment and live/embeddable YouTube state, then issues a short-lived signed playback token bound to the enrollment and user. Private or non-embeddable streams are rejected with an explicit reason.",
      },
    }
  )
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/playback/join",
    async ({ params, body, request, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const { playbackToken } = body as PlaybackTokenBody;
      const data = await joinSessionPlaybackService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        playbackToken,
        request,
      });
      return ok(set, "Joined live session playback successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      body: "student.live.playback.token",
      detail: {
        tags: [tag],
        summary: "Join live session playback",
        description:
          "Registers attendance server-side using the playback token. Rejects expired tokens, tokens for other users/enrollments/sessions and sessions that are not live.",
      },
    }
  )
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/playback/heartbeat",
    async ({ params, body, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const { playbackToken } = body as PlaybackTokenBody;
      const data = await heartbeatSessionPlaybackService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        playbackToken,
      });
      return ok(set, "Playback heartbeat recorded successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      body: "student.live.playback.token",
      detail: {
        tags: [tag],
        summary: "Send a live session playback heartbeat",
        description:
          "Accumulates watch time using server timestamps and the elapsed time since the previous heartbeat (capped server-side). Revalidates enrollment, playback token and session state on every call.",
      },
    }
  )
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/playback/leave",
    async ({ params, body, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const { playbackToken } = body as PlaybackTokenBody;
      const data = await leaveSessionPlaybackService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        playbackToken,
      });
      return ok(set, "Left live session playback successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      body: "student.live.playback.token",
      detail: {
        tags: [tag],
        summary: "Leave live session playback",
        description:
          "Ends the playback and attendance interval using server time and finalizes the attendance status. Idempotent for already-ended playback sessions.",
      },
    }
  )

  /// Chat
  .get(
    "/courses/:courseIdOrSlug/sessions/:sessionId/chat",
    async ({ params, query, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await listStudentSessionChatService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        query: query as ChatListQuery,
      });
      return ok(set, "Chat messages retrieved successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      query: "student.live.chat.list.query",
      detail: {
        tags: [tag],
        summary: "List session chat messages",
        description:
          "Requires an active enrollment and returns non-deleted messages chronologically with a cursor for older messages.",
      },
    }
  )
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/chat",
    async ({ params, body, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await createStudentChatMessageService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        body: body as StudentChatCreateBody,
      });
      return created(set, "Chat message sent successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      body: "student.live.chat.create",
      detail: {
        tags: [tag],
        summary: "Send a session chat message",
        description:
          "Available only while the session is live. Rate limited and input validated; enrollment is re-checked on every request.",
      },
    }
  )

  /// Doubts
  .get(
    "/courses/:courseIdOrSlug/sessions/:sessionId/doubts",
    async ({ params, query, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await listStudentDoubtsService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        query: query as StudentDoubtListQuery,
      });
      return ok(set, "Doubts retrieved successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      query: "student.live.doubt.list.query",
      detail: {
        tags: [tag],
        summary: "List session doubts and replies",
        description:
          "Lists visible doubts for the session with replies. Use mine=true to filter to the current student's doubts.",
      },
    }
  )
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/doubts",
    async ({ params, body, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await createStudentDoubtService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        body: body as StudentDoubtCreateBody,
      });
      return created(set, "Doubt submitted successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      body: "student.live.doubt.create",
      detail: {
        tags: [tag],
        summary: "Submit a doubt for a live session",
        description:
          "Accepts a question for a scheduled, live or ended session. Rate limited and re-verifies active enrollment.",
      },
    }
  )
  .get(
    "/courses/:courseIdOrSlug/sessions/:sessionId/doubts/:doubtId",
    async ({ params, user, set }) => {
      const { courseIdOrSlug, sessionId, doubtId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
        doubtId: string;
      };
      const data = await getStudentDoubtService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        doubtId,
      });
      return ok(set, "Doubt retrieved successfully", data);
    },
    {
      params: "student.live.courseSessionDoubt.params",
      detail: {
        tags: [tag],
        summary: "Get a doubt with replies",
        description:
          "Hidden doubts are only visible to the student who submitted them.",
      },
    }
  )

  /// Quizzes
  .get(
    "/courses/:courseIdOrSlug/sessions/:sessionId/quizzes",
    async ({ params, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await listStudentSessionQuizzesService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
      });
      return ok(set, "Quizzes retrieved successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      detail: {
        tags: [tag],
        summary: "List quizzes for a live session",
        description:
          "Lists published quizzes with server-computed status. Question content and correct answers are only returned while active or after the quiz ends.",
      },
    }
  )
  .get(
    "/quizzes/:quizId",
    async ({ params, user, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await getStudentQuizService(user, quizId);
      return ok(set, "Quiz retrieved successfully", data);
    },
    {
      params: "student.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Get a live quiz",
        description:
          "Verifies active enrollment in the quiz's course. Before start, questions are hidden; during the active window, questions are returned without correct answers; after the window ends, results are returned.",
      },
    }
  )
  .post(
    "/quizzes/:quizId/answers",
    async ({ params, body, user, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await submitStudentQuizAnswerService({
        authUserId: user,
        quizId,
        body: body as StudentQuizAnswerBody,
      });
      return created(set, "Quiz answer submitted successfully", data);
    },
    {
      params: "student.live.quiz.params",
      body: "student.live.quiz.answer",
      detail: {
        tags: [tag],
        summary: "Submit an answer to an active quiz question",
        description:
          "Scores the answer server-side using the stored correct option and validates the quiz window using server time inside a transaction. Only one accepted answer is allowed per question and student. Correctness is not returned until the quiz ends.",
      },
    }
  )
  .get(
    "/quizzes/:quizId/result",
    async ({ params, user, set }) => {
      const { quizId } = params as { quizId: string };
      const data = await getStudentQuizResultService(user, quizId);
      return ok(set, "Quiz result retrieved successfully", data);
    },
    {
      params: "student.live.quiz.params",
      detail: {
        tags: [tag],
        summary: "Get a student's quiz result",
        description:
          "Returns the student's own score, selected answers, correctness and explanations for a quiz whose window has ended.",
      },
    }
  )

  /// Feedback
  .post(
    "/courses/:courseIdOrSlug/sessions/:sessionId/feedback",
    async ({ params, body, user, set }) => {
      const { courseIdOrSlug, sessionId } = params as {
        courseIdOrSlug: string;
        sessionId: string;
      };
      const data = await submitStudentFeedbackService({
        authUserId: user,
        courseIdOrSlug,
        sessionId,
        body: body as StudentFeedbackBody,
      });
      return ok(set, "Feedback submitted successfully", data);
    },
    {
      params: "student.live.courseSession.params",
      body: "student.live.feedback.create",
      detail: {
        tags: [tag],
        summary: "Submit feedback for a live session",
        description:
          "Accepts rating 1-5, optional comment and an anonymity flag. One feedback record per student/session (resubmission updates it).",
      },
    }
  )

  /// Recordings
  .get(
    "/courses/:courseIdOrSlug/recordings",
    async ({ params, query, user, set }) => {
      const { courseIdOrSlug } = params as { courseIdOrSlug: string };
      const data = await listStudentCourseRecordingsService(
        user,
        courseIdOrSlug,
        query as CourseRecordingsQuery
      );
      return ok(set, "Recordings retrieved successfully", data);
    },
    {
      params: "student.live.course.params",
      query: "student.live.recording.list.query",
      detail: {
        tags: [tag],
        summary: "List recordings for an enrolled course",
        description:
          "Returns only approved, embeddable, non-private recordings that are within their availability window, after re-verifying active enrollment.",
      },
    }
  )
  .get(
    "/recordings/:recordingId",
    async ({ params, user, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await getStudentRecordingService(user, recordingId);
      return ok(set, "Recording retrieved successfully", data);
    },
    {
      params: "student.live.recording.params",
      detail: {
        tags: [tag],
        summary: "Get an approved recording",
        description:
          "Requires active enrollment in the recording's course and verifies approval, embeddability and availability window.",
      },
    }
  )
  .post(
    "/recordings/:recordingId/playback/authorize",
    async ({ params, request, user, set }) => {
      const { recordingId } = params as { recordingId: string };
      const data = await authorizeRecordingPlaybackService({
        authUserId: user,
        recordingId,
        request,
      });
      return ok(set, "Recording playback authorized successfully", data);
    },
    {
      params: "student.live.recording.params",
      detail: {
        tags: [tag],
        summary: "Authorize recording playback",
        description:
          "Issues a signed playback token bound to the active enrollment after verifying approval, privacy, embeddability and availability window.",
      },
    }
  )
  .post(
    "/recordings/:recordingId/playback/heartbeat",
    async ({ params, body, user, set }) => {
      const { recordingId } = params as { recordingId: string };
      const { playbackToken } = body as PlaybackTokenBody;
      const data = await heartbeatRecordingPlaybackService({
        authUserId: user,
        recordingId,
        playbackToken,
      });
      return ok(set, "Recording playback heartbeat recorded successfully", data);
    },
    {
      params: "student.live.recording.params",
      body: "student.live.playback.token",
      detail: {
        tags: [tag],
        summary: "Send a recording playback heartbeat",
        description:
          "Revalidates the playback session, token, enrollment and recording availability on every call and accumulates watch time using server timestamps.",
      },
    }
  )
  .post(
    "/recordings/:recordingId/playback/leave",
    async ({ params, body, user, set }) => {
      const { recordingId } = params as { recordingId: string };
      const { playbackToken } = body as PlaybackTokenBody;
      const data = await leaveRecordingPlaybackService({
        authUserId: user,
        recordingId,
        playbackToken,
      });
      return ok(set, "Recording playback left successfully", data);
    },
    {
      params: "student.live.recording.params",
      body: "student.live.playback.token",
      detail: {
        tags: [tag],
        summary: "Leave recording playback",
        description:
          "Ends the recording playback session and finalizes accumulated watch time.",
      },
    }
  );

export default xStudentLiveHandlers;
