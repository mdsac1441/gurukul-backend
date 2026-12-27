import { Elysia } from "elysia";
import { authMiddleware } from "../../../../middlewares/authMiddleware";
import { formatRouteError } from "../../helpers";
import {
  createFacultyDoubtReplyService,
  deleteFacultyDoubtReplyService,
  getFacultySessionAttendanceService,
  getFacultySessionDoubtService,
  getFacultySessionService,
  getGoogleConnectUrlService,
  getGoogleStatusService,
  linkGoogleAccountService,
  listFacultySessionDoubtsService,
  listFacultySessionsService,
  unlinkGoogleAccountService,
  updateFacultyDoubtReplyService,
  updateFacultySessionDoubtService,
} from "../../services";
import { resolveFacultyUser } from "../../helpers";
import { facultyLiveModelType } from "../../types";
import type {
  DoubtReplyCreateBody,
  FacultyDoubtPatchBody,
  FacultyDoubtsQuery,
  FacultySessionListQuery,
  GoogleLinkBody,
  ReportPaginationQuery,
} from "../../types";

const tag = "Faculty Live";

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

const requireFacultyAccess = async (authUserId: string) => {
  return resolveFacultyUser(authUserId);
};

const xFacultyLiveHandlers = new Elysia({
  prefix: "/live/faculty",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Faculty live classroom request failed")
  )
  .use(facultyLiveModelType)
  .use(authMiddleware)
  .get(
    "/sessions",
    async ({ query, user, set }) => {
      const data = await listFacultySessionsService(
        user,
        query as FacultySessionListQuery
      );
      return ok(set, "Assigned live sessions retrieved successfully", data);
    },
    {
      query: "faculty.live.session.list.query",
      detail: {
        tags: [tag],
        summary: "List live sessions assigned to the authenticated faculty user",
        description:
          "Faculty access is derived from active live_session_faculty assignments linked to the authenticated user. Students without an assignment receive 403.",
      },
    }
  )
  .get(
    "/sessions/:sessionId",
    async ({ params, user, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await getFacultySessionService(user, sessionId);
      return ok(set, "Assigned live session retrieved successfully", data);
    },
    {
      params: "faculty.live.session.params",
      detail: {
        tags: [tag],
        summary: "Get an assigned live session",
        description:
          "Returns session and faculty assignment details. Requires an active assignment to the session.",
      },
    }
  )
  .get(
    "/sessions/:sessionId/attendance",
    async ({ params, query, user, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await getFacultySessionAttendanceService(
        user,
        sessionId,
        query as ReportPaginationQuery
      );
      return ok(set, "Session attendance retrieved successfully", data);
    },
    {
      params: "faculty.live.session.params",
      query: "faculty.live.report.query",
      detail: {
        tags: [tag],
        summary: "View attendance for an assigned session",
        description:
          "Returns attendance rows computed from server-side join/heartbeat/leave events plus summary statistics. Requires an active assignment to the session.",
      },
    }
  )
  .get(
    "/sessions/:sessionId/doubts",
    async ({ params, query, user, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await listFacultySessionDoubtsService(
        user,
        sessionId,
        query as FacultyDoubtsQuery
      );
      return ok(set, "Session doubts retrieved successfully", data);
    },
    {
      params: "faculty.live.session.params",
      query: "faculty.live.doubts.query",
      detail: {
        tags: [tag],
        summary: "List doubts for an assigned session",
        description:
          "Lists doubts with replies for the assigned session. Requires an active assignment.",
      },
    }
  )
  .get(
    "/sessions/:sessionId/doubts/:doubtId",
    async ({ params, user, set }) => {
      const { sessionId, doubtId } = params as {
        sessionId: string;
        doubtId: string;
      };
      const data = await getFacultySessionDoubtService(
        user,
        sessionId,
        doubtId
      );
      return ok(set, "Session doubt retrieved successfully", data);
    },
    {
      params: "faculty.live.doubt.params",
      detail: {
        tags: [tag],
        summary: "Get a doubt with replies",
        description:
          "Returns one doubt and its replies. Requires an active assignment to the session.",
      },
    }
  )
  .patch(
    "/sessions/:sessionId/doubts/:doubtId",
    async ({ params, body, user, set }) => {
      const { sessionId, doubtId } = params as {
        sessionId: string;
        doubtId: string;
      };
      const data = await updateFacultySessionDoubtService(
        user,
        sessionId,
        doubtId,
        body as FacultyDoubtPatchBody
      );
      return ok(set, "Doubt updated successfully", data);
    },
    {
      params: "faculty.live.doubt.params",
      body: "faculty.live.doubt.patch",
      detail: {
        tags: [tag],
        summary: "Moderate a doubt",
        description:
          "Updates doubt status, pinned flag and moderation note. Requires an active assignment to the session.",
      },
    }
  )
  .post(
    "/sessions/:sessionId/doubts/:doubtId/replies",
    async ({ params, body, user, set }) => {
      const { sessionId, doubtId } = params as {
        sessionId: string;
        doubtId: string;
      };
      const data = await createFacultyDoubtReplyService(
        user,
        sessionId,
        doubtId,
        body as DoubtReplyCreateBody
      );
      return created(set, "Doubt reply created successfully", data);
    },
    {
      params: "faculty.live.doubt.params",
      body: "faculty.live.reply.create",
      detail: {
        tags: [tag],
        summary: "Reply to a session doubt",
        description:
          "Adds a faculty reply and marks an open doubt as answered. Hidden doubts must be reopened first.",
      },
    }
  )
  .patch(
    "/sessions/:sessionId/doubts/:doubtId/replies/:replyId",
    async ({ params, body, user, set }) => {
      const { sessionId, doubtId, replyId } = params as {
        sessionId: string;
        doubtId: string;
        replyId: string;
      };
      const data = await updateFacultyDoubtReplyService(
        user,
        sessionId,
        doubtId,
        replyId,
        body as DoubtReplyCreateBody
      );
      return ok(set, "Doubt reply updated successfully", data);
    },
    {
      params: "faculty.live.reply.params",
      body: "faculty.live.reply.create",
      detail: {
        tags: [tag],
        summary: "Edit a faculty reply",
        description:
          "Faculty members can edit only their own replies on sessions they are assigned to.",
      },
    }
  )
  .delete(
    "/sessions/:sessionId/doubts/:doubtId/replies/:replyId",
    async ({ params, user, set }) => {
      const { sessionId, doubtId, replyId } = params as {
        sessionId: string;
        doubtId: string;
        replyId: string;
      };
      const data = await deleteFacultyDoubtReplyService(
        user,
        sessionId,
        doubtId,
        replyId
      );
      return ok(set, "Doubt reply deleted successfully", data);
    },
    {
      params: "faculty.live.reply.params",
      detail: {
        tags: [tag],
        summary: "Delete a doubt reply",
        description:
          "Soft deletes a reply on an assigned session's doubt.",
      },
    }
  )

  /// Google / YouTube linking (same verified flow as admin, scoped per user)
  .get(
    "/google",
    async ({ user, set }) => {
      const faculty = await requireFacultyAccess(user);
      const data = await getGoogleStatusService(faculty.userId);
      return ok(set, "Google account status retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "Get Google/YouTube linking status",
        description:
          "Returns whether the authenticated user has a linked Google account and YouTube channel without exposing OAuth tokens.",
      },
    }
  )
  .post(
    "/google/connect-url",
    async ({ user, set }) => {
      const faculty = await requireFacultyAccess(user);
      const data = await getGoogleConnectUrlService({
        userId: faculty.userId,
        actorType: "faculty",
      });
      return ok(set, "Google OAuth URL generated successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "Start Google OAuth linking",
        description:
          "Generates a Google OAuth URL with signed CSRF state bound to the authenticated user. Requires live session assignment.",
      },
    }
  )
  .post(
    "/google/callback",
    async ({ body, user, set }) => {
      const faculty = await requireFacultyAccess(user);
      const { code, state } = body as GoogleLinkBody;
      const data = await linkGoogleAccountService({
        userId: faculty.userId,
        actorType: "faculty",
        code,
        state,
      });
      return ok(set, "Google account linked successfully", data);
    },
    {
      body: "faculty.live.google.link",
      detail: {
        tags: [tag],
        summary: "Complete Google OAuth linking",
        description:
          "Validates signed OAuth state, exchanges the authorization code, verifies the Google ID token (JWKS signature, issuer, audience, expiry, verified email), checks the YouTube scope and stores encrypted tokens.",
      },
    }
  )
  .delete(
    "/google",
    async ({ user, set }) => {
      const faculty = await requireFacultyAccess(user);
      const data = await unlinkGoogleAccountService(faculty.userId);
      return ok(set, "Google account unlinked successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "Unlink Google/YouTube account",
        description:
          "Revokes Google tokens when possible and removes the linked account for the authenticated user.",
      },
    }
  );

export default xFacultyLiveHandlers;
