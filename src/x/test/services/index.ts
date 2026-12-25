import TestRepository, { ListTestsFilter } from "../repositories";
import { resolveUserRecord } from "../../course/helpers";
import {
  AppHttpError,
  assertAnswerKeys,
  formatAttempt,
  formatAttemptSummary,
  formatTestDetail,
  formatTestSummary,
  normalizeReviewIds,
} from "../helpers";
import type {
  AttemptListQuery,
  ListTestsQuery,
  SubmitAttemptBody,
} from "../types";
import type { TestSubjectBreakdown } from "../../../databases/postgres/schema";

const MAX_PAGE = 10_000;
const MAX_LIST_LIMIT = 50;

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

const validatePagination = (page: number | undefined, limit: number | undefined) => {
  const resolvedPage = page ?? 1;
  const resolvedLimit = limit ?? 20;
  if (!Number.isInteger(resolvedPage) || resolvedPage < 1 || resolvedPage > MAX_PAGE) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (
    !Number.isInteger(resolvedLimit) ||
    resolvedLimit < 1 ||
    resolvedLimit > MAX_LIST_LIMIT
  ) {
    throw new AppHttpError(400, "Invalid limit");
  }
  return { page: resolvedPage, limit: resolvedLimit };
};

const resolveOptionalUser = async (authId: string | null) => {
  if (!authId) return null;
  try {
    return await resolveUserRecord(authId);
  } catch {
    return null;
  }
};

const buildTestMeta = async (testIds: string[]) => {
  const [sectionRows, countRows] = await Promise.all([
    TestRepository.findSectionsByTestIds(testIds),
    TestRepository.countQuestionsByTestIds(testIds),
  ]);

  const sectionsByTest = new Map<string, typeof sectionRows>();
  for (const section of sectionRows) {
    const list = sectionsByTest.get(section.testId) ?? [];
    list.push(section);
    sectionsByTest.set(section.testId, list);
  }

  const countsByTest = new Map<string, Map<string, number>>();
  const totalByTest = new Map<string, number>();
  for (const row of countRows) {
    const sectionCounts = countsByTest.get(row.testId) ?? new Map();
    sectionCounts.set(row.sectionId, row.count);
    countsByTest.set(row.testId, sectionCounts);
    totalByTest.set(row.testId, (totalByTest.get(row.testId) ?? 0) + row.count);
  }

  return { sectionsByTest, countsByTest, totalByTest };
};

export const listTestsService = async (
  query: ListTestsQuery,
  optionalAuthId: string | null
) => {
  const { page, limit } = validatePagination(query.page, query.limit);
  const filter: ListTestsFilter = {
    search: query.search?.trim() || undefined,
    type: query.type,
    subject: query.subject?.trim() || undefined,
    year: query.year?.trim() || undefined,
    highlighted: query.highlighted,
    page,
    limit,
  };

  const { rows, total } = await TestRepository.listPublishedTests(filter);
  const testIds = rows.map((row) => row.id);
  const { sectionsByTest, countsByTest, totalByTest } =
    await buildTestMeta(testIds);

  const user = await resolveOptionalUser(optionalAuthId);
  const latestAttempts = user
    ? await TestRepository.findLatestAttemptsByUserAndTestIds(user.id, testIds)
    : [];
  const attemptsByTest = new Map(
    latestAttempts.map((attempt) => [attempt.testId, attempt])
  );

  const tests = rows.map((test) => {
    const sections = (sectionsByTest.get(test.id) ?? []).map((section) => ({
      id: section.id,
      name: section.name,
    }));
    const latestAttempt = attemptsByTest.get(test.id);
    return {
      ...formatTestSummary(
        test,
        sections,
        countsByTest.get(test.id) ?? new Map(),
        totalByTest.get(test.id) ?? 0
      ),
      attempted: Boolean(latestAttempt),
      lastAttempt: latestAttempt
        ? formatAttemptSummary(latestAttempt)
        : null,
    };
  });

  return {
    tests,
    pagination: buildPagination(page, limit, total),
  };
};

export const getTestDetailsService = async (
  testIdOrSlug: string,
  optionalAuthId: string | null
) => {
  const test = await TestRepository.findPublishedTestByIdOrSlug(testIdOrSlug);
  if (!test) throw new AppHttpError(404, "Test not found");

  const [sectionRows, countRows, questions, solvedQuestions] =
    await Promise.all([
      TestRepository.findSectionsByTestIds([test.id]),
      TestRepository.countQuestionsByTestIds([test.id]),
      TestRepository.findQuestionsByTestId(test.id),
      TestRepository.findSolvedQuestionsByTestId(test.id),
    ]);

  const sectionCounts = new Map(
    countRows.map((row) => [row.sectionId, row.count])
  );
  const totalQuestions = countRows.reduce((sum, row) => sum + row.count, 0);

  const user = await resolveOptionalUser(optionalAuthId);
  const latestAttempt = user
    ? await TestRepository.findLatestAttemptForUserAndTest(user.id, test.id)
    : null;

  return {
    ...formatTestDetail(
      test,
      sectionRows,
      sectionCounts,
      totalQuestions,
      questions,
      solvedQuestions
    ),
    lastAttempt: latestAttempt ? formatAttempt(latestAttempt) : null,
  };
};

export const submitTestAttemptService = async (
  authId: string,
  testIdOrSlug: string,
  input: SubmitAttemptBody
) => {
  const user = await resolveUserRecord(authId);
  const test = await TestRepository.findPublishedTestByIdOrSlug(testIdOrSlug);
  if (!test) throw new AppHttpError(404, "Test not found");

  const questions = await TestRepository.findQuestionsByTestId(test.id);
  if (questions.length === 0) {
    throw new AppHttpError(400, "Test has no questions yet");
  }

  const questionIds = new Set(questions.map(({ row }) => row.id));
  assertAnswerKeys(input.answers, questionIds);
  const reviewIds = normalizeReviewIds(input.reviewIds, questionIds);

  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const sectionStats = new Map<string, { correct: number; total: number }>();

  for (const { row, sectionName } of questions) {
    const stats = sectionStats.get(sectionName) ?? { correct: 0, total: 0 };
    stats.total += 1;

    const picked = input.answers[row.id];
    if (picked === undefined) {
      skippedCount += 1;
    } else if (picked === row.correctIndex) {
      correctCount += 1;
      stats.correct += 1;
    } else {
      wrongCount += 1;
    }

    sectionStats.set(sectionName, stats);
  }

  const attemptedCount = correctCount + wrongCount;
  const accuracyPercent =
    attemptedCount > 0
      ? Math.round((correctCount / attemptedCount) * 100)
      : 0;
  const score =
    correctCount * test.positiveMarks - wrongCount * test.negativeMarks;
  const totalMarks = questions.length * test.positiveMarks;

  const subjectBreakdown: TestSubjectBreakdown[] = [...sectionStats.entries()].map(
    ([subject, stats]) => ({
      subject,
      correct: stats.correct,
      total: stats.total,
      accuracy:
        stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0,
    })
  );

  const attempt = await TestRepository.createAttempt({
    userId: user.id,
    testId: test.id,
    testTitle: test.title,
    testType: test.type,
    score,
    totalMarks,
    correctCount,
    wrongCount,
    skippedCount,
    accuracyPercent,
    timeTakenSec: input.timeTakenSec ?? 0,
    submittedAt: new Date(),
    answers: input.answers,
    reviewIds,
    subjectBreakdown,
  });

  return formatAttempt(attempt);
};

export const listMyAttemptsService = async (
  authId: string,
  query: AttemptListQuery
) => {
  const user = await resolveUserRecord(authId);
  const { page, limit } = validatePagination(query.page, query.limit);
  const { rows, total } = await TestRepository.listUserAttempts(user.id, {
    testId: query.testId,
    page,
    limit,
  });

  return {
    attempts: rows.map(formatAttempt),
    pagination: buildPagination(page, limit, total),
  };
};

export const getAttemptService = async (authId: string, attemptId: string) => {
  const user = await resolveUserRecord(authId);
  const attempt = await TestRepository.findUserAttempt(attemptId, user.id);
  if (!attempt) throw new AppHttpError(404, "Attempt not found");

  const test = await TestRepository.findTestById(attempt.testId, true);
  if (!test) {
    return { attempt: formatAttempt(attempt), test: null };
  }

  const [sectionRows, countRows] = await Promise.all([
    TestRepository.findSectionsByTestIds([test.id]),
    TestRepository.countQuestionsByTestIds([test.id]),
  ]);
  const sectionCounts = new Map(
    countRows.map((row) => [row.sectionId, row.count])
  );
  const totalQuestions = countRows.reduce((sum, row) => sum + row.count, 0);

  return {
    attempt: formatAttempt(attempt),
    test: formatTestSummary(
      test,
      sectionRows.map((section) => ({
        id: section.id,
        name: section.name,
      })),
      sectionCounts,
      totalQuestions
    ),
  };
};

export const getAttemptSolutionsService = async (
  authId: string,
  attemptId: string
) => {
  const user = await resolveUserRecord(authId);
  const attempt = await TestRepository.findUserAttempt(attemptId, user.id);
  if (!attempt) throw new AppHttpError(404, "Attempt not found");

  const test = await TestRepository.findTestById(attempt.testId, true);
  if (!test) throw new AppHttpError(404, "Test not found");

  const [sectionRows, countRows, questions, solvedQuestions] =
    await Promise.all([
      TestRepository.findSectionsByTestIds([test.id]),
      TestRepository.countQuestionsByTestIds([test.id]),
      TestRepository.findQuestionsByTestId(test.id),
      TestRepository.findSolvedQuestionsByTestId(test.id),
    ]);
  const sectionCounts = new Map(
    countRows.map((row) => [row.sectionId, row.count])
  );
  const totalQuestions = countRows.reduce((sum, row) => sum + row.count, 0);

  return {
    attempt: formatAttempt(attempt),
    test: formatTestDetail(
      test,
      sectionRows,
      sectionCounts,
      totalQuestions,
      questions,
      solvedQuestions
    ),
  };
};

export const listBookmarksService = async (authId: string) => {
  const user = await resolveUserRecord(authId);
  const questionIds = await TestRepository.listBookmarkedQuestionIds(user.id);
  return { questionIds };
};

export const toggleBookmarkService = async (
  authId: string,
  questionId: string
) => {
  const user = await resolveUserRecord(authId);
  const question = await TestRepository.findPublishedQuestionForBookmark(
    questionId
  );
  if (!question) throw new AppHttpError(404, "Question not found");

  const existing = await TestRepository.findBookmark(user.id, questionId);
  if (existing) {
    await TestRepository.deleteBookmark(user.id, questionId);
    return { questionId, bookmarked: false };
  }

  await TestRepository.createBookmark(user.id, questionId);
  return { questionId, bookmarked: true };
};

export const removeBookmarkService = async (
  authId: string,
  questionId: string
) => {
  const user = await resolveUserRecord(authId);
  await TestRepository.deleteBookmark(user.id, questionId);
  return { questionId, bookmarked: false };
};

export const getTestStatsService = async (authId: string) => {
  const user = await resolveUserRecord(authId);
  const [totalAttempts, bookmarkedQuestionsCount, quizAttempts] =
    await Promise.all([
      TestRepository.countUserAttempts(user.id),
      TestRepository.countBookmarks(user.id),
      TestRepository.listQuizAttemptsForStats(user.id),
    ]);

  const quizTestIds = new Set(quizAttempts.map((row) => row.testId));
  let totalXp = 0;
  const seenQuizIds = new Set<string>();
  for (const row of quizAttempts) {
    if (seenQuizIds.has(row.testId)) continue;
    seenQuizIds.add(row.testId);
    totalXp += row.xpReward ?? 50;
  }

  const quizDays = new Set(
    quizAttempts.map((row) => row.submittedAt.toISOString().slice(0, 10))
  );
  const cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);
  if (!quizDays.has(cursor.toISOString().slice(0, 10))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  let quizStreakDays = 0;
  while (quizDays.has(cursor.toISOString().slice(0, 10))) {
    quizStreakDays += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return {
    totalAttempts,
    quizStreakDays,
    totalXp,
    quizzesCompleted: quizTestIds.size,
    bookmarkedQuestionsCount,
  };
};
