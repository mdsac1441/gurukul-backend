import TestAdminRepository from "../repositories";
import {
  AppHttpError,
  assertAdminPermission,
  ensurePatchNotEmpty,
  normalizeSlug,
  normalizeStringArray,
  nullableText,
  optionalText,
  requiredText,
  runDb,
  slugify,
  type AdminContext,
} from "../../../admin/helpers";
import {
  formatAdminAttempt,
  formatAdminQuestion,
  formatAdminSolvedQuestion,
  formatAdminTest,
} from "../helpers";
import type {
  AdminListAttemptsQuery,
  AdminListTestsQuery,
  QuestionCreateBody,
  QuestionPatchBody,
  SectionCreateBody,
  SectionPatchBody,
  SolvedQuestionCreateBody,
  SolvedQuestionPatchBody,
  TestCreateBody,
  TestPatchBody,
} from "../types";

const MAX_PAGE = 10_000;

const validatePagination = (
  page: number | undefined,
  limit: number | undefined,
  maxLimit = 100
) => {
  const resolvedPage = page ?? 1;
  const resolvedLimit = limit ?? 20;
  if (!Number.isInteger(resolvedPage) || resolvedPage < 1 || resolvedPage > MAX_PAGE) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (
    !Number.isInteger(resolvedLimit) ||
    resolvedLimit < 1 ||
    resolvedLimit > maxLimit
  ) {
    throw new AppHttpError(400, "Invalid limit");
  }
  return { page: resolvedPage, limit: resolvedLimit };
};

const buildPagination = (page: number, limit: number, total: number) => {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
};

const ensureTest = async (testId: string) => {
  const test = await TestAdminRepository.findTestById(testId);
  if (!test) throw new AppHttpError(404, "Test not found");
  return test;
};

const ensureSection = async (
  testId: string,
  sectionId: string
) => {
  const section = await TestAdminRepository.findSectionById(sectionId);
  if (!section || section.testId !== testId) {
    throw new AppHttpError(404, "Section not found");
  }
  return section;
};

const ensureQuestion = async (testId: string, questionId: string) => {
  const question = await TestAdminRepository.findQuestionById(questionId);
  if (!question || question.testId !== testId) {
    throw new AppHttpError(404, "Question not found");
  }
  return question;
};

const ensureSolvedQuestion = async (
  testId: string,
  solvedQuestionId: string
) => {
  const question = await TestAdminRepository.findSolvedQuestionById(
    solvedQuestionId
  );
  if (!question || question.testId !== testId) {
    throw new AppHttpError(404, "Solved question not found");
  }
  return question;
};

const normalizeNullableField = (
  value: string | null | undefined,
  field: string,
  maxLength: number
): string | null => {
  if (value === undefined || value === null) return null;
  return nullableText(value, field, maxLength) ?? null;
};

const normalizeXpReward = (value: number | null | undefined): number | null => {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > 100_000) {
    throw new AppHttpError(400, "Invalid xpReward");
  }
  return value;
};

const buildTestCreateValues = (input: TestCreateBody) => {
  const title = requiredText(input.title, "title", 255);
  const slug = input.slug
    ? normalizeSlug(input.slug)
    : slugify(title, 180);

  return {
    slug,
    type: input.type,
    title,
    subject: requiredText(input.subject, "subject", 100),
    description: optionalText(input.description, "description", 20_000),
    durationMinutes: input.durationMinutes,
    positiveMarks: input.positiveMarks ?? 4,
    negativeMarks: input.negativeMarks ?? 1,
    year: normalizeNullableField(input.year, "year", 10),
    chapter: normalizeNullableField(input.chapter, "chapter", 180),
    xpReward: normalizeXpReward(input.xpReward),
    badgeLabel: optionalText(input.badgeLabel, "badgeLabel", 80, ""),
    isHighlighted: input.isHighlighted ?? false,
    instructions: input.instructions
      ? normalizeStringArray(input.instructions, "instructions", {
          maxItems: 50,
          maxLength: 500,
        })
      : [],
    status: input.status ?? "PUBLISHED",
    displayOrder: input.displayOrder ?? 0,
  };
};

const buildTestPatchValues = (input: TestPatchBody) => {
  const values: Record<string, unknown> = {};
  if (input.slug !== undefined) values.slug = normalizeSlug(input.slug);
  if (input.type !== undefined) values.type = input.type;
  if (input.title !== undefined) {
    values.title = requiredText(input.title, "title", 255);
  }
  if (input.subject !== undefined) {
    values.subject = requiredText(input.subject, "subject", 100);
  }
  if (input.description !== undefined) {
    values.description = optionalText(
      input.description,
      "description",
      20_000
    );
  }
  if (input.durationMinutes !== undefined) {
    values.durationMinutes = input.durationMinutes;
  }
  if (input.positiveMarks !== undefined) {
    values.positiveMarks = input.positiveMarks;
  }
  if (input.negativeMarks !== undefined) {
    values.negativeMarks = input.negativeMarks;
  }
  if (input.year !== undefined) {
    values.year = normalizeNullableField(input.year, "year", 10);
  }
  if (input.chapter !== undefined) {
    values.chapter = normalizeNullableField(input.chapter, "chapter", 180);
  }
  if (input.xpReward !== undefined) {
    values.xpReward = normalizeXpReward(input.xpReward);
  }
  if (input.badgeLabel !== undefined) {
    values.badgeLabel = optionalText(input.badgeLabel, "badgeLabel", 80, "");
  }
  if (input.isHighlighted !== undefined) {
    values.isHighlighted = input.isHighlighted;
  }
  if (input.instructions !== undefined) {
    values.instructions = normalizeStringArray(
      input.instructions,
      "instructions",
      { maxItems: 50, maxLength: 500 }
    );
  }
  if (input.status !== undefined) values.status = input.status;
  if (input.displayOrder !== undefined) {
    values.displayOrder = input.displayOrder;
  }
  return values;
};

const formatSection = (
  section: {
    id: string;
    testId: string;
    name: string;
    displayOrder: number;
    createdAt: Date;
    updatedAt: Date | null;
  },
  questionsCount = 0
) => ({
  id: section.id,
  testId: section.testId,
  name: section.name,
  displayOrder: section.displayOrder,
  questionsCount,
  createdAt: section.createdAt,
  updatedAt: section.updatedAt,
});

const buildQuestionOptions = (options: string[]) => {
  if (options.length !== 4) {
    throw new AppHttpError(400, "options must contain exactly 4 items");
  }
  return options.map((option, index) =>
    requiredText(option, `options[${index}]`, 2000)
  );
};

const buildSolvedSteps = (steps: string[] | undefined) => {
  if (!steps) return [];
  return steps.map((step, index) =>
    requiredText(step, `steps[${index}]`, 5000)
  );
};

export const listAdminTestsService = async (
  admin: AdminContext,
  query: AdminListTestsQuery
) => {
  assertAdminPermission(admin, "test:manage");
  const { page, limit } = validatePagination(query.page, query.limit);

  const { rows, total } = await TestAdminRepository.listAdminTests({
    search: query.search?.trim() || undefined,
    type: query.type,
    status: query.status,
    subject: query.subject?.trim() || undefined,
    year: query.year?.trim() || undefined,
    page,
    limit,
  });

  const testIds = rows.map((test) => test.id);
  const attemptCounts = await TestAdminRepository.countAttemptsByTestIds(
    testIds
  );
  const attemptsByTest = new Map(
    attemptCounts.map((row) => [row.testId, row.count])
  );

  const tests = await Promise.all(
    rows.map(async (test) => {
      const [sections, countRows] = await Promise.all([
        TestAdminRepository.listSectionsByTest(test.id),
        TestAdminRepository.countQuestionsByTest(test.id),
      ]);
      const counts = new Map(
        countRows.map((row) => [row.sectionId, row.count])
      );
      const totalQuestions = countRows.reduce((sum, row) => sum + row.count, 0);
      return {
        ...formatAdminTest(test, sections, counts, totalQuestions),
        attemptsCount: attemptsByTest.get(test.id) ?? 0,
      };
    })
  );

  return {
    tests,
    pagination: buildPagination(page, limit, total),
  };
};

export const getAdminTestBundleService = async (
  admin: AdminContext,
  testId: string
) => {
  assertAdminPermission(admin, "test:manage");
  const test = await ensureTest(testId);

  const [sections, countRows, questions, solvedQuestions, attemptCounts] =
    await Promise.all([
      TestAdminRepository.listSectionsByTest(test.id),
      TestAdminRepository.countQuestionsByTest(test.id),
      TestAdminRepository.listQuestionsByTest(test.id),
      TestAdminRepository.listSolvedQuestionsByTest(test.id),
      TestAdminRepository.countAttemptsByTestIds([test.id]),
    ]);

  const counts = new Map(
    countRows.map((row) => [row.sectionId, row.count])
  );
  const totalQuestions = countRows.reduce((sum, row) => sum + row.count, 0);

  return {
    test: formatAdminTest(test, sections, counts, totalQuestions),
    questions: questions.map(({ row, sectionName }) =>
      formatAdminQuestion(row, sectionName)
    ),
    solvedPaperQuestions: solvedQuestions.map(formatAdminSolvedQuestion),
    attemptsCount: attemptCounts[0]?.count ?? 0,
  };
};

export const createTestService = async (
  admin: AdminContext,
  input: TestCreateBody
) => {
  assertAdminPermission(admin, "test:manage");
  const values = buildTestCreateValues(input);
  const existing = await TestAdminRepository.findTestBySlug(values.slug, true);
  if (existing) throw new AppHttpError(409, "Test slug already exists");

  const test = await runDb(
    () => TestAdminRepository.createTest(values),
    "Test"
  );
  return formatAdminTest(test, [], new Map(), 0);
};

export const updateTestService = async (
  admin: AdminContext,
  testId: string,
  input: TestPatchBody | TestCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "test:manage");
  const existing = await ensureTest(testId);

  const values = replace
    ? buildTestCreateValues(input as TestCreateBody)
    : buildTestPatchValues(input as TestPatchBody);
  ensurePatchNotEmpty(values);

  if (
    typeof values.slug === "string" &&
    values.slug !== existing.slug
  ) {
    const slugOwner = await TestAdminRepository.findTestBySlug(
      values.slug,
      true
    );
    if (slugOwner && slugOwner.id !== testId) {
      throw new AppHttpError(409, "Test slug already exists");
    }
  }

  const updated = await runDb(
    () => TestAdminRepository.updateTest(testId, values),
    "Test"
  );
  if (!updated) throw new AppHttpError(404, "Test not found");

  const [sections, countRows] = await Promise.all([
    TestAdminRepository.listSectionsByTest(testId),
    TestAdminRepository.countQuestionsByTest(testId),
  ]);
  const counts = new Map(
    countRows.map((row) => [row.sectionId, row.count])
  );
  const totalQuestions = countRows.reduce((sum, row) => sum + row.count, 0);
  return formatAdminTest(updated, sections, counts, totalQuestions);
};

export const deleteTestService = async (
  admin: AdminContext,
  testId: string
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);

  await TestAdminRepository.softDeleteQuestionsByTest(testId);
  await TestAdminRepository.softDeleteSolvedQuestionsByTest(testId);
  await TestAdminRepository.softDeleteSectionsByTest(testId);
  const deleted = await TestAdminRepository.softDeleteTest(testId);
  if (!deleted) throw new AppHttpError(404, "Test not found");
  return { id: deleted.id, deleted: true };
};

export const createSectionService = async (
  admin: AdminContext,
  testId: string,
  input: SectionCreateBody
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  const name = requiredText(input.name, "name", 180);
  const existing = await TestAdminRepository.findSectionByTestAndName(
    testId,
    name,
    false
  );
  if (existing) throw new AppHttpError(409, "Section name already exists");

  const section = await runDb(
    () =>
      TestAdminRepository.createSection({
        testId,
        name,
        displayOrder: input.displayOrder ?? 0,
      }),
    "Section"
  );
  return formatSection(section);
};

export const updateSectionService = async (
  admin: AdminContext,
  testId: string,
  sectionId: string,
  input: SectionPatchBody
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  const existing = await ensureSection(testId, sectionId);

  const values: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const name = requiredText(input.name, "name", 180);
    if (name !== existing.name) {
      const duplicate = await TestAdminRepository.findSectionByTestAndName(
        testId,
        name,
        false
      );
      if (duplicate && duplicate.id !== sectionId) {
        throw new AppHttpError(409, "Section name already exists");
      }
    }
    values.name = name;
  }
  if (input.displayOrder !== undefined) {
    values.displayOrder = input.displayOrder;
  }
  ensurePatchNotEmpty(values);

  const updated = await TestAdminRepository.updateSection(sectionId, values);
  if (!updated) throw new AppHttpError(404, "Section not found");

  const countRows = await TestAdminRepository.countQuestionsByTest(testId);
  const questionsCount =
    countRows.find((row) => row.sectionId === sectionId)?.count ?? 0;
  return formatSection(updated, questionsCount);
};

export const deleteSectionService = async (
  admin: AdminContext,
  testId: string,
  sectionId: string
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  await ensureSection(testId, sectionId);

  await TestAdminRepository.softDeleteQuestionsBySection(sectionId);
  const deleted = await TestAdminRepository.softDeleteSection(sectionId);
  if (!deleted) throw new AppHttpError(404, "Section not found");
  return { id: deleted.id, deleted: true };
};

export const createQuestionService = async (
  admin: AdminContext,
  testId: string,
  input: QuestionCreateBody
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  const section = await ensureSection(testId, input.sectionId);

  const question = await runDb(
    () =>
      TestAdminRepository.createQuestion({
        testId,
        sectionId: section.id,
        question: requiredText(input.question, "question", 10_000),
        options: buildQuestionOptions(input.options),
        correctIndex: input.correctIndex,
        explanation: optionalText(
          input.explanation,
          "explanation",
          20_000
        ),
        topperTimeSec: input.topperTimeSec ?? 0,
        displayOrder: input.displayOrder ?? 0,
      }),
    "Question"
  );
  return formatAdminQuestion(question, section.name);
};

export const updateQuestionService = async (
  admin: AdminContext,
  testId: string,
  questionId: string,
  input: QuestionPatchBody
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  const existing = await ensureQuestion(testId, questionId);

  const values: Record<string, unknown> = {};
  let sectionName: string | null = null;

  if (input.sectionId !== undefined) {
    const section = await ensureSection(testId, input.sectionId);
    values.sectionId = section.id;
    sectionName = section.name;
  }
  if (input.question !== undefined) {
    values.question = requiredText(input.question, "question", 10_000);
  }
  if (input.options !== undefined) {
    values.options = buildQuestionOptions(input.options);
  }
  if (input.correctIndex !== undefined) {
    values.correctIndex = input.correctIndex;
  }
  if (input.explanation !== undefined) {
    values.explanation = optionalText(
      input.explanation,
      "explanation",
      20_000
    );
  }
  if (input.topperTimeSec !== undefined) {
    values.topperTimeSec = input.topperTimeSec;
  }
  if (input.displayOrder !== undefined) {
    values.displayOrder = input.displayOrder;
  }
  ensurePatchNotEmpty(values);

  if (!sectionName) {
    const currentSection = await ensureSection(testId, existing.sectionId);
    sectionName = currentSection.name;
  }

  const updated = await TestAdminRepository.updateQuestion(
    questionId,
    values
  );
  if (!updated) throw new AppHttpError(404, "Question not found");
  return formatAdminQuestion(updated, sectionName);
};

export const deleteQuestionService = async (
  admin: AdminContext,
  testId: string,
  questionId: string
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  await ensureQuestion(testId, questionId);

  const deleted = await TestAdminRepository.softDeleteQuestion(questionId);
  if (!deleted) throw new AppHttpError(404, "Question not found");
  return { id: deleted.id, deleted: true };
};

export const createSolvedQuestionService = async (
  admin: AdminContext,
  testId: string,
  input: SolvedQuestionCreateBody
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);

  const question = await runDb(
    () =>
      TestAdminRepository.createSolvedQuestion({
        testId,
        section: requiredText(input.section, "section", 180),
        marks: input.marks,
        question: requiredText(input.question, "question", 10_000),
        answer: requiredText(input.answer, "answer", 5000),
        steps: buildSolvedSteps(input.steps),
        displayOrder: input.displayOrder ?? 0,
      }),
    "Solved question"
  );
  return formatAdminSolvedQuestion(question);
};

export const updateSolvedQuestionService = async (
  admin: AdminContext,
  testId: string,
  solvedQuestionId: string,
  input: SolvedQuestionPatchBody
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  await ensureSolvedQuestion(testId, solvedQuestionId);

  const values: Record<string, unknown> = {};
  if (input.section !== undefined) {
    values.section = requiredText(input.section, "section", 180);
  }
  if (input.marks !== undefined) values.marks = input.marks;
  if (input.question !== undefined) {
    values.question = requiredText(input.question, "question", 10_000);
  }
  if (input.answer !== undefined) {
    values.answer = requiredText(input.answer, "answer", 5000);
  }
  if (input.steps !== undefined) {
    values.steps = buildSolvedSteps(input.steps);
  }
  if (input.displayOrder !== undefined) {
    values.displayOrder = input.displayOrder;
  }
  ensurePatchNotEmpty(values);

  const updated = await TestAdminRepository.updateSolvedQuestion(
    solvedQuestionId,
    values
  );
  if (!updated) throw new AppHttpError(404, "Solved question not found");
  return formatAdminSolvedQuestion(updated);
};

export const deleteSolvedQuestionService = async (
  admin: AdminContext,
  testId: string,
  solvedQuestionId: string
) => {
  assertAdminPermission(admin, "test:manage");
  await ensureTest(testId);
  await ensureSolvedQuestion(testId, solvedQuestionId);

  const deleted = await TestAdminRepository.softDeleteSolvedQuestion(
    solvedQuestionId
  );
  if (!deleted) throw new AppHttpError(404, "Solved question not found");
  return { id: deleted.id, deleted: true };
};

export const listAdminAttemptsService = async (
  admin: AdminContext,
  query: AdminListAttemptsQuery
) => {
  assertAdminPermission(admin, "test:manage");
  const { page, limit } = validatePagination(query.page, query.limit);

  const { rows, total } = await TestAdminRepository.listAttempts({
    testId: query.testId,
    userId: query.userId,
    page,
    limit,
  });

  return {
    attempts: rows.map(formatAdminAttempt),
    pagination: buildPagination(page, limit, total),
  };
};

export const getAdminAttemptService = async (
  admin: AdminContext,
  attemptId: string
) => {
  assertAdminPermission(admin, "test:manage");
  const attempt = await TestAdminRepository.findAttemptById(attemptId);
  if (!attempt) throw new AppHttpError(404, "Attempt not found");
  return formatAdminAttempt(attempt);
};

export const deleteAdminAttemptService = async (
  admin: AdminContext,
  attemptId: string
) => {
  assertAdminPermission(admin, "test:manage");
  const existing = await TestAdminRepository.findAttemptById(attemptId);
  if (!existing) throw new AppHttpError(404, "Attempt not found");

  const deleted = await TestAdminRepository.softDeleteAttempt(attemptId);
  if (!deleted) throw new AppHttpError(404, "Attempt not found");
  return { id: deleted.id, deleted: true };
};
