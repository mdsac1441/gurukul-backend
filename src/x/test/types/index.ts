import { Elysia, t } from "elysia";

export const UUID_PATTERN =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";

const TEST_LOOKUP_PATTERN = "^[A-Za-z0-9][A-Za-z0-9_-]{0,179}$";

export const uuidString = (maxLength = 36) =>
  t.String({
    minLength: 36,
    maxLength,
    pattern: UUID_PATTERN,
  });

export const testLookupParam = (name: string) =>
  t.String({
    minLength: 1,
    maxLength: 180,
    pattern: TEST_LOOKUP_PATTERN,
    description: `${name} can be a UUID or test slug`,
  });

export const testTypeSchema = t.Union([
  t.Literal("tests"),
  t.Literal("quiz"),
  t.Literal("pyq"),
]);

export const listTestsQuerySchema = t.Object({
  search: t.Optional(t.String({ maxLength: 100 })),
  type: t.Optional(testTypeSchema),
  subject: t.Optional(t.String({ maxLength: 100 })),
  year: t.Optional(t.String({ maxLength: 10 })),
  highlighted: t.Optional(t.BooleanString()),
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
});

export const testDetailParamsSchema = t.Object({
  testIdOrSlug: testLookupParam("testIdOrSlug"),
});

export const submitAttemptBodySchema = t.Object({
  answers: t.Record(
    t.String({ minLength: 1, maxLength: 64 }),
    t.Integer({ minimum: 0, maximum: 3 })
  ),
  reviewIds: t.Optional(
    t.Array(t.String({ minLength: 1, maxLength: 64 }), { maxItems: 1000 })
  ),
  timeTakenSec: t.Optional(
    t.Integer({ minimum: 0, maximum: 86_400 })
  ),
});

export const attemptParamsSchema = t.Object({
  attemptId: uuidString(),
});

export const attemptListQuerySchema = t.Object({
  testId: t.Optional(uuidString()),
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
});

export const questionParamsSchema = t.Object({
  questionId: uuidString(),
});

export type ListTestsQuery = typeof listTestsQuerySchema.static;
export type SubmitAttemptBody = typeof submitAttemptBodySchema.static;
export type AttemptListQuery = typeof attemptListQuerySchema.static;

export const testModelType = new Elysia().model({
  "test.list.query": listTestsQuerySchema,
  "test.detail.params": testDetailParamsSchema,
  "test.attempt.submit": submitAttemptBodySchema,
  "test.attempt.params": attemptParamsSchema,
  "test.attempt.list.query": attemptListQuerySchema,
  "test.question.params": questionParamsSchema,
});
