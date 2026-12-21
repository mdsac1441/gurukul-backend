import { Elysia } from "elysia";
import {
  authMiddleware,
  optionalAuthMiddleware,
} from "../../../middlewares/authMiddleware";
import { formatRouteError } from "../helpers";
import {
  getAttemptService,
  getAttemptSolutionsService,
  getTestDetailsService,
  getTestStatsService,
  listBookmarksService,
  listMyAttemptsService,
  listTestsService,
  removeBookmarkService,
  submitTestAttemptService,
  toggleBookmarkService,
} from "../services";
import {
  testModelType,
  type AttemptListQuery,
  type ListTestsQuery,
  type SubmitAttemptBody,
} from "../types";

const tag = "Test";

const publicTestRoutes = new Elysia()
  .use(testModelType)
  .use(optionalAuthMiddleware)
  .get(
    "/tests",
    async ({ query, optionalUser, set }) => {
      const data = await listTestsService(
        query as ListTestsQuery,
        optionalUser
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Tests retrieved successfully",
        data,
      };
    },
    {
      query: "test.list.query",
      detail: {
        tags: [tag],
        summary: "List published tests",
        description:
          "Returns mock tests, daily quizzes and PYQ papers with sections, marking scheme and the caller's latest attempt when authenticated.",
      },
    }
  )
  .get(
    "/tests/:testIdOrSlug",
    async ({ params, optionalUser, set }) => {
      const { testIdOrSlug } = params as { testIdOrSlug: string };
      const data = await getTestDetailsService(testIdOrSlug, optionalUser);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Test details retrieved successfully",
        data,
      };
    },
    {
      params: "test.detail.params",
      detail: {
        tags: [tag],
        summary: "Get test details",
        description:
          "Returns instructions, sections, MCQs, explanations and solved-paper questions for a published test. Includes the caller's latest attempt when authenticated.",
      },
    }
  );

const protectedTestRoutes = new Elysia()
  .use(testModelType)
  .use(authMiddleware)
  .post(
    "/tests/:testIdOrSlug/attempts",
    async ({ params, body, user, set }) => {
      const { testIdOrSlug } = params as { testIdOrSlug: string };
      const data = await submitTestAttemptService(
        user,
        testIdOrSlug,
        body as SubmitAttemptBody
      );
      set.status = 201;
      return {
        success: true,
        code: 201,
        msg: "Test attempt submitted successfully",
        data,
      };
    },
    {
      params: "test.detail.params",
      body: "test.attempt.submit",
      detail: {
        tags: [tag],
        summary: "Submit a test attempt",
        description:
          "Scores the submitted answers on the server, stores the attempt and returns the scorecard with section breakdown.",
      },
    }
  )
  .get(
    "/attempts",
    async ({ query, user, set }) => {
      const data = await listMyAttemptsService(user, query as AttemptListQuery);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Test attempts retrieved successfully",
        data,
      };
    },
    {
      query: "test.attempt.list.query",
      detail: {
        tags: [tag],
        summary: "List my test attempts",
        description:
          "Returns the authenticated user's attempt history, newest first, with optional test filter.",
      },
    }
  )
  .get(
    "/attempts/:attemptId",
    async ({ params, user, set }) => {
      const { attemptId } = params as { attemptId: string };
      const data = await getAttemptService(user, attemptId);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Test attempt retrieved successfully",
        data,
      };
    },
    {
      params: "test.attempt.params",
      detail: {
        tags: [tag],
        summary: "Get a test attempt",
        description:
          "Returns one attempt scorecard with the related test summary.",
      },
    }
  )
  .get(
    "/attempts/:attemptId/solutions",
    async ({ params, user, set }) => {
      const { attemptId } = params as { attemptId: string };
      const data = await getAttemptSolutionsService(user, attemptId);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Attempt solutions retrieved successfully",
        data,
      };
    },
    {
      params: "test.attempt.params",
      detail: {
        tags: [tag],
        summary: "Get attempt solutions",
        description:
          "Returns the attempted test with correct options, explanations and solved-paper answers.",
      },
    }
  )
  .get(
    "/bookmarks",
    async ({ user, set }) => {
      const data = await listBookmarksService(user);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Bookmarked questions retrieved successfully",
        data,
      };
    },
    {
      detail: {
        tags: [tag],
        summary: "List bookmarked question ids",
        description:
          "Returns question ids bookmarked by the authenticated user across all practice tests.",
      },
    }
  )
  .post(
    "/questions/:questionId/bookmark",
    async ({ params, user, set }) => {
      const { questionId } = params as { questionId: string };
      const data = await toggleBookmarkService(user, questionId);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: data.bookmarked
          ? "Question bookmarked successfully"
          : "Question bookmark removed successfully",
        data,
      };
    },
    {
      params: "test.question.params",
      detail: {
        tags: [tag],
        summary: "Toggle a question bookmark",
        description:
          "Bookmarks the question if it is not saved, otherwise removes the bookmark.",
      },
    }
  )
  .delete(
    "/questions/:questionId/bookmark",
    async ({ params, user, set }) => {
      const { questionId } = params as { questionId: string };
      const data = await removeBookmarkService(user, questionId);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Question bookmark removed successfully",
        data,
      };
    },
    {
      params: "test.question.params",
      detail: {
        tags: [tag],
        summary: "Remove a question bookmark",
        description: "Removes the bookmark for a question if present.",
      },
    }
  )
  .get(
    "/stats",
    async ({ user, set }) => {
      const data = await getTestStatsService(user);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Practice stats retrieved successfully",
        data,
      };
    },
    {
      detail: {
        tags: [tag],
        summary: "Get practice stats",
        description:
          "Returns total attempts, quiz streak, XP earned from distinct quizzes and bookmark count for the authenticated user.",
      },
    }
  );

const xTestHandlers = new Elysia({
  prefix: "/test",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Test request failed")
  )
  .use(publicTestRoutes)
  .use(protectedTestRoutes);

export default xTestHandlers;
