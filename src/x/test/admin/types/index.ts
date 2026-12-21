import { Elysia, t } from "elysia";
import { uuidParam } from "../../../admin/helpers";
import {
  integer,
  MAX_INT4,
  optionalBoolean,
  optionalInt,
  optionalString,
  requiredString,
} from "../../../admin/types";

export const testTypeSchema = t.Union([
  t.Literal("tests"),
  t.Literal("quiz"),
  t.Literal("pyq"),
]);

export const testStatusSchema = t.Union([
  t.Literal("DRAFT"),
  t.Literal("PUBLISHED"),
  t.Literal("ARCHIVED"),
]);

const nullableOptionalString = (maxLength: number) =>
  t.Optional(t.Union([t.String({ maxLength }), t.Null()]));

const nullableOptionalInt = (max = MAX_INT4) =>
  t.Optional(t.Union([integer({ minimum: 0, maximum: max }), t.Null()]));

export const testCreateBodySchema = t.Object({
  slug: t.Optional(t.String({ minLength: 1, maxLength: 160 })),
  type: testTypeSchema,
  title: requiredString(255),
  subject: requiredString(100),
  description: optionalString(20_000),
  durationMinutes: integer({ minimum: 1, maximum: 1440 }),
  positiveMarks: t.Optional(integer({ minimum: 0, maximum: 1000 })),
  negativeMarks: t.Optional(integer({ minimum: 0, maximum: 1000 })),
  year: nullableOptionalString(10),
  chapter: nullableOptionalString(180),
  xpReward: nullableOptionalInt(100_000),
  badgeLabel: optionalString(80),
  isHighlighted: optionalBoolean,
  instructions: t.Optional(
    t.Array(t.String({ minLength: 1, maxLength: 500 }), { maxItems: 50 })
  ),
  status: t.Optional(testStatusSchema),
  displayOrder: optionalInt(),
});

export const testPatchBodySchema = t.Partial(testCreateBodySchema);

export const testParamsSchema = t.Object({
  testId: uuidParam("Test id"),
});

export const adminListTestsQuerySchema = t.Object({
  search: t.Optional(t.String({ maxLength: 100 })),
  type: t.Optional(testTypeSchema),
  status: t.Optional(testStatusSchema),
  subject: t.Optional(t.String({ maxLength: 100 })),
  year: t.Optional(t.String({ maxLength: 10 })),
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
});

export const sectionCreateBodySchema = t.Object({
  name: requiredString(180),
  displayOrder: optionalInt(),
});

export const sectionPatchBodySchema = t.Partial(sectionCreateBodySchema);

export const sectionParamsSchema = t.Object({
  testId: uuidParam("Test id"),
  sectionId: uuidParam("Section id"),
});

export const questionCreateBodySchema = t.Object({
  sectionId: uuidParam("Section id"),
  question: requiredString(10_000),
  options: t.Array(t.String({ minLength: 1, maxLength: 2000 }), {
    minItems: 4,
    maxItems: 4,
  }),
  correctIndex: integer({ minimum: 0, maximum: 3 }),
  explanation: optionalString(20_000),
  topperTimeSec: optionalInt(86_400),
  displayOrder: optionalInt(),
});

export const questionPatchBodySchema = t.Partial(questionCreateBodySchema);

export const questionParamsSchema = t.Object({
  testId: uuidParam("Test id"),
  questionId: uuidParam("Question id"),
});

export const solvedQuestionCreateBodySchema = t.Object({
  section: requiredString(180),
  marks: integer({ minimum: 1, maximum: 1000 }),
  question: requiredString(10_000),
  answer: requiredString(5000),
  steps: t.Optional(
    t.Array(t.String({ minLength: 1, maxLength: 5000 }), { maxItems: 100 })
  ),
  displayOrder: optionalInt(),
});

export const solvedQuestionPatchBodySchema = t.Partial(
  solvedQuestionCreateBodySchema
);

export const solvedQuestionParamsSchema = t.Object({
  testId: uuidParam("Test id"),
  solvedQuestionId: uuidParam("Solved question id"),
});

export const adminListAttemptsQuerySchema = t.Object({
  testId: t.Optional(uuidParam("Test id")),
  userId: t.Optional(uuidParam("User id")),
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
});

export const attemptParamsSchema = t.Object({
  attemptId: uuidParam("Attempt id"),
});

export type TestCreateBody = typeof testCreateBodySchema.static;
export type TestPatchBody = typeof testPatchBodySchema.static;
export type AdminListTestsQuery = typeof adminListTestsQuerySchema.static;
export type SectionCreateBody = typeof sectionCreateBodySchema.static;
export type SectionPatchBody = typeof sectionPatchBodySchema.static;
export type QuestionCreateBody = typeof questionCreateBodySchema.static;
export type QuestionPatchBody = typeof questionPatchBodySchema.static;
export type SolvedQuestionCreateBody =
  typeof solvedQuestionCreateBodySchema.static;
export type SolvedQuestionPatchBody =
  typeof solvedQuestionPatchBodySchema.static;
export type AdminListAttemptsQuery =
  typeof adminListAttemptsQuerySchema.static;

export const adminTestModelType = new Elysia().model({
  "admin.test.create": testCreateBodySchema,
  "admin.test.patch": testPatchBodySchema,
  "admin.test.params": testParamsSchema,
  "admin.test.list.query": adminListTestsQuerySchema,
  "admin.testSection.create": sectionCreateBodySchema,
  "admin.testSection.patch": sectionPatchBodySchema,
  "admin.testSection.params": sectionParamsSchema,
  "admin.testQuestion.create": questionCreateBodySchema,
  "admin.testQuestion.patch": questionPatchBodySchema,
  "admin.testQuestion.params": questionParamsSchema,
  "admin.testSolved.create": solvedQuestionCreateBodySchema,
  "admin.testSolved.patch": solvedQuestionPatchBodySchema,
  "admin.testSolved.params": solvedQuestionParamsSchema,
  "admin.testAttempt.list.query": adminListAttemptsQuerySchema,
  "admin.testAttempt.params": attemptParamsSchema,
});
