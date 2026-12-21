import { Elysia } from "elysia";
import { adminMiddleware } from "../../../admin/middleware";
import {
  createQuestionService,
  createSectionService,
  createSolvedQuestionService,
  createTestService,
  deleteAdminAttemptService,
  deleteQuestionService,
  deleteSectionService,
  deleteSolvedQuestionService,
  deleteTestService,
  getAdminAttemptService,
  getAdminTestBundleService,
  listAdminAttemptsService,
  listAdminTestsService,
  updateQuestionService,
  updateSectionService,
  updateSolvedQuestionService,
  updateTestService,
} from "../services";
import {
  adminTestModelType,
  type AdminListAttemptsQuery,
  type AdminListTestsQuery,
  type QuestionCreateBody,
  type QuestionPatchBody,
  type SectionCreateBody,
  type SectionPatchBody,
  type SolvedQuestionCreateBody,
  type SolvedQuestionPatchBody,
  type TestCreateBody,
  type TestPatchBody,
} from "../types";

const tag = "Admin";

const created = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 201;
  return { success: true, code: 201, msg, data };
};

const ok = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 200;
  return { success: true, code: 200, msg, data };
};

const xTestAdminRoutes = new Elysia()
  .use(adminTestModelType)
  .use(adminMiddleware)

  /// Tests
  .get(
    "/tests",
    async ({ query, admin, set }) => {
      const data = await listAdminTestsService(
        admin,
        query as AdminListTestsQuery
      );
      return ok(set, "Admin tests retrieved successfully", data);
    },
    {
      query: "admin.test.list.query",
      detail: {
        tags: [tag],
        summary: "List all tests",
        description:
          "Lists mock tests, daily quizzes and PYQ papers in every status with section/question counts and attempt counts. Requires test:manage.",
      },
    }
  )
  .get(
    "/tests/:testId",
    async ({ params, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await getAdminTestBundleService(admin, testId);
      return ok(set, "Admin test bundle retrieved successfully", data);
    },
    {
      params: "admin.test.params",
      detail: {
        tags: [tag],
        summary: "Get full test bundle",
        description:
          "Returns a test with sections, questions, explanations, solved-paper questions and attempt count. Requires test:manage.",
      },
    }
  )
  .post(
    "/tests",
    async ({ body, admin, set }) => {
      const data = await createTestService(admin, body as TestCreateBody);
      return created(set, "Test created successfully", data);
    },
    {
      body: "admin.test.create",
      detail: {
        tags: [tag],
        summary: "Create a test",
        description:
          "Creates a mock test, daily quiz or PYQ paper container. Slug is generated from the title when omitted. Requires test:manage.",
      },
    }
  )
  .patch(
    "/tests/:testId",
    async ({ params, body, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await updateTestService(
        admin,
        testId,
        body as TestPatchBody,
        false
      );
      return ok(set, "Test updated successfully", data);
    },
    {
      params: "admin.test.params",
      body: "admin.test.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a test",
        description:
          "Updates only the supplied test fields. Requires test:manage.",
      },
    }
  )
  .put(
    "/tests/:testId",
    async ({ params, body, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await updateTestService(
        admin,
        testId,
        body as TestCreateBody,
        true
      );
      return ok(set, "Test replaced successfully", data);
    },
    {
      params: "admin.test.params",
      body: "admin.test.create",
      detail: {
        tags: [tag],
        summary: "Replace a test",
        description:
          "Replaces the test's core fields while keeping existing sections/questions. Requires test:manage.",
      },
    }
  )
  .delete(
    "/tests/:testId",
    async ({ params, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await deleteTestService(admin, testId);
      return ok(set, "Test deleted successfully", data);
    },
    {
      params: "admin.test.params",
      detail: {
        tags: [tag],
        summary: "Delete a test",
        description:
          "Soft deletes the test and cascades soft deletion to its sections, questions and solved-paper questions. Requires test:manage.",
      },
    }
  )

  /// Sections
  .post(
    "/tests/:testId/sections",
    async ({ params, body, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await createSectionService(
        admin,
        testId,
        body as SectionCreateBody
      );
      return created(set, "Test section created successfully", data);
    },
    {
      params: "admin.test.params",
      body: "admin.testSection.create",
      detail: {
        tags: [tag],
        summary: "Create a test section",
        description:
          "Adds a named section (for example Physics, Chemistry, Sec A) to a test. Requires test:manage.",
      },
    }
  )
  .patch(
    "/tests/:testId/sections/:sectionId",
    async ({ params, body, admin, set }) => {
      const { testId, sectionId } = params as {
        testId: string;
        sectionId: string;
      };
      const data = await updateSectionService(
        admin,
        testId,
        sectionId,
        body as SectionPatchBody
      );
      return ok(set, "Test section updated successfully", data);
    },
    {
      params: "admin.testSection.params",
      body: "admin.testSection.patch",
      detail: {
        tags: [tag],
        summary: "Update a test section",
        description:
          "Renames or reorders a section without changing its questions. Requires test:manage.",
      },
    }
  )
  .delete(
    "/tests/:testId/sections/:sectionId",
    async ({ params, admin, set }) => {
      const { testId, sectionId } = params as {
        testId: string;
        sectionId: string;
      };
      const data = await deleteSectionService(admin, testId, sectionId);
      return ok(set, "Test section deleted successfully", data);
    },
    {
      params: "admin.testSection.params",
      detail: {
        tags: [tag],
        summary: "Delete a test section",
        description:
          "Soft deletes a section and all questions inside it. Requires test:manage.",
      },
    }
  )

  /// Questions
  .post(
    "/tests/:testId/questions",
    async ({ params, body, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await createQuestionService(
        admin,
        testId,
        body as QuestionCreateBody
      );
      return created(set, "Test question created successfully", data);
    },
    {
      params: "admin.test.params",
      body: "admin.testQuestion.create",
      detail: {
        tags: [tag],
        summary: "Create a test question",
        description:
          "Adds a 4-option MCQ with correct index, explanation and topper time to a section. Requires test:manage.",
      },
    }
  )
  .patch(
    "/tests/:testId/questions/:questionId",
    async ({ params, body, admin, set }) => {
      const { testId, questionId } = params as {
        testId: string;
        questionId: string;
      };
      const data = await updateQuestionService(
        admin,
        testId,
        questionId,
        body as QuestionPatchBody
      );
      return ok(set, "Test question updated successfully", data);
    },
    {
      params: "admin.testQuestion.params",
      body: "admin.testQuestion.patch",
      detail: {
        tags: [tag],
        summary: "Update a test question",
        description:
          "Updates any supplied question fields, including moving it to another section. Requires test:manage.",
      },
    }
  )
  .delete(
    "/tests/:testId/questions/:questionId",
    async ({ params, admin, set }) => {
      const { testId, questionId } = params as {
        testId: string;
        questionId: string;
      };
      const data = await deleteQuestionService(admin, testId, questionId);
      return ok(set, "Test question deleted successfully", data);
    },
    {
      params: "admin.testQuestion.params",
      detail: {
        tags: [tag],
        summary: "Delete a test question",
        description: "Soft deletes a question from the test. Requires test:manage.",
      },
    }
  )

  /// Solved paper questions
  .post(
    "/tests/:testId/solved-questions",
    async ({ params, body, admin, set }) => {
      const { testId } = params as { testId: string };
      const data = await createSolvedQuestionService(
        admin,
        testId,
        body as SolvedQuestionCreateBody
      );
      return created(set, "Solved paper question created successfully", data);
    },
    {
      params: "admin.test.params",
      body: "admin.testSolved.create",
      detail: {
        tags: [tag],
        summary: "Create a solved-paper question",
        description:
          "Adds a subjective PYQ solution with section, marks, answer and step-by-step explanation. Requires test:manage.",
      },
    }
  )
  .patch(
    "/tests/:testId/solved-questions/:solvedQuestionId",
    async ({ params, body, admin, set }) => {
      const { testId, solvedQuestionId } = params as {
        testId: string;
        solvedQuestionId: string;
      };
      const data = await updateSolvedQuestionService(
        admin,
        testId,
        solvedQuestionId,
        body as SolvedQuestionPatchBody
      );
      return ok(set, "Solved paper question updated successfully", data);
    },
    {
      params: "admin.testSolved.params",
      body: "admin.testSolved.patch",
      detail: {
        tags: [tag],
        summary: "Update a solved-paper question",
        description:
          "Updates any supplied solved-paper question fields. Requires test:manage.",
      },
    }
  )
  .delete(
    "/tests/:testId/solved-questions/:solvedQuestionId",
    async ({ params, admin, set }) => {
      const { testId, solvedQuestionId } = params as {
        testId: string;
        solvedQuestionId: string;
      };
      const data = await deleteSolvedQuestionService(
        admin,
        testId,
        solvedQuestionId
      );
      return ok(set, "Solved paper question deleted successfully", data);
    },
    {
      params: "admin.testSolved.params",
      detail: {
        tags: [tag],
        summary: "Delete a solved-paper question",
        description:
          "Soft deletes a solved-paper question from the test. Requires test:manage.",
      },
    }
  )

  /// Attempts
  .get(
    "/test-attempts",
    async ({ query, admin, set }) => {
      const data = await listAdminAttemptsService(
        admin,
        query as AdminListAttemptsQuery
      );
      return ok(set, "Test attempts retrieved successfully", data);
    },
    {
      query: "admin.testAttempt.list.query",
      detail: {
        tags: [tag],
        summary: "List test attempts",
        description:
          "Lists attempt scorecards across all users, filterable by testId and userId. Requires test:manage.",
      },
    }
  )
  .get(
    "/test-attempts/:attemptId",
    async ({ params, admin, set }) => {
      const { attemptId } = params as { attemptId: string };
      const data = await getAdminAttemptService(admin, attemptId);
      return ok(set, "Test attempt retrieved successfully", data);
    },
    {
      params: "admin.testAttempt.params",
      detail: {
        tags: [tag],
        summary: "Get a test attempt",
        description:
          "Returns one attempt scorecard with answers, review ids and subject breakdown. Requires test:manage.",
      },
    }
  )
  .delete(
    "/test-attempts/:attemptId",
    async ({ params, admin, set }) => {
      const { attemptId } = params as { attemptId: string };
      const data = await deleteAdminAttemptService(admin, attemptId);
      return ok(set, "Test attempt deleted successfully", data);
    },
    {
      params: "admin.testAttempt.params",
      detail: {
        tags: [tag],
        summary: "Delete a test attempt",
        description: "Soft deletes an attempt record. Requires test:manage.",
      },
    }
  );

export default xTestAdminRoutes;
