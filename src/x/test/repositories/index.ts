import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import {
  DBClient,
  practiceTestAttempts,
  practiceTestBookmarks,
  practiceTestQuestions,
  practiceTestSections,
  practiceTestSolvedQuestions,
  practiceTests,
} from "../../../databases/postgres/schema";

type AttemptInsert = typeof practiceTestAttempts.$inferInsert;

export interface ListTestsFilter {
  search?: string;
  type?: "tests" | "quiz" | "pyq";
  subject?: string;
  year?: string;
  highlighted?: boolean;
  page: number;
  limit: number;
}

export default class TestRepository {
  static async listPublishedTests(filter: ListTestsFilter) {
    const conditions = [
      eq(practiceTests.status, "PUBLISHED"),
      isNull(practiceTests.deletedAt),
    ];

    if (filter.type) conditions.push(eq(practiceTests.type, filter.type));
    if (filter.subject) {
      conditions.push(ilike(practiceTests.subject, filter.subject.trim()));
    }
    if (filter.year) {
      conditions.push(eq(practiceTests.year, filter.year.trim()));
    }
    if (typeof filter.highlighted === "boolean") {
      conditions.push(eq(practiceTests.isHighlighted, filter.highlighted));
    }
    if (filter.search?.trim()) {
      const pattern = `%${filter.search.trim()}%`;
      conditions.push(
        or(
          ilike(practiceTests.title, pattern),
          ilike(practiceTests.subject, pattern),
          ilike(practiceTests.description, pattern),
          ilike(practiceTests.chapter, pattern),
          ilike(practiceTests.badgeLabel, pattern)
        )!
      );
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;

    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(practiceTests)
        .where(whereClause)
        .orderBy(
          asc(practiceTests.displayOrder),
          desc(practiceTests.publishedAt),
          desc(practiceTests.createdAt)
        )
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(practiceTests)
        .where(whereClause),
    ]);

    return { rows, total: count ?? 0 };
  }

  static async findPublishedTestByIdOrSlug(idOrSlug: string) {
    const isUuidLike =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        idOrSlug
      );
    const lookup = isUuidLike
      ? or(eq(practiceTests.id, idOrSlug), eq(practiceTests.slug, idOrSlug))
      : eq(practiceTests.slug, idOrSlug);

    const [test] = await DBClient.select()
      .from(practiceTests)
      .where(
        and(
          lookup,
          eq(practiceTests.status, "PUBLISHED"),
          isNull(practiceTests.deletedAt)
        )
      )
      .limit(1);
    return test ?? null;
  }

  static async findTestById(testId: string, includeDeleted = true) {
    const conditions = [eq(practiceTests.id, testId)];
    if (!includeDeleted) conditions.push(isNull(practiceTests.deletedAt));
    const [test] = await DBClient.select()
      .from(practiceTests)
      .where(and(...conditions))
      .limit(1);
    return test ?? null;
  }

  static async findSectionsByTestIds(testIds: string[]) {
    if (testIds.length === 0) return [];
    return DBClient.select()
      .from(practiceTestSections)
      .where(
        and(
          inArray(practiceTestSections.testId, testIds),
          isNull(practiceTestSections.deletedAt)
        )
      )
      .orderBy(
        asc(practiceTestSections.displayOrder),
        asc(practiceTestSections.createdAt)
      );
  }

  static async countQuestionsByTestIds(testIds: string[]) {
    if (testIds.length === 0) return [];
    return DBClient.select({
      testId: practiceTestQuestions.testId,
      sectionId: practiceTestQuestions.sectionId,
      count: sql<number>`count(*)::int`,
    })
      .from(practiceTestQuestions)
      .where(
        and(
          inArray(practiceTestQuestions.testId, testIds),
          isNull(practiceTestQuestions.deletedAt)
        )
      )
      .groupBy(practiceTestQuestions.testId, practiceTestQuestions.sectionId);
  }

  static async countSolvedQuestionsByTestIds(testIds: string[]) {
    if (testIds.length === 0) return [];
    return DBClient.select({
      testId: practiceTestSolvedQuestions.testId,
      count: sql<number>`count(*)::int`,
    })
      .from(practiceTestSolvedQuestions)
      .where(
        and(
          inArray(practiceTestSolvedQuestions.testId, testIds),
          isNull(practiceTestSolvedQuestions.deletedAt)
        )
      )
      .groupBy(practiceTestSolvedQuestions.testId);
  }

  static async findQuestionsByTestId(testId: string) {
    return DBClient.select({
      row: practiceTestQuestions,
      sectionName: practiceTestSections.name,
    })
      .from(practiceTestQuestions)
      .innerJoin(
        practiceTestSections,
        eq(practiceTestQuestions.sectionId, practiceTestSections.id)
      )
      .where(
        and(
          eq(practiceTestQuestions.testId, testId),
          isNull(practiceTestQuestions.deletedAt),
          isNull(practiceTestSections.deletedAt)
        )
      )
      .orderBy(
        asc(practiceTestSections.displayOrder),
        asc(practiceTestSections.createdAt),
        asc(practiceTestQuestions.displayOrder),
        asc(practiceTestQuestions.createdAt)
      );
  }

  static async findSolvedQuestionsByTestId(testId: string) {
    return DBClient.select()
      .from(practiceTestSolvedQuestions)
      .where(
        and(
          eq(practiceTestSolvedQuestions.testId, testId),
          isNull(practiceTestSolvedQuestions.deletedAt)
        )
      )
      .orderBy(
        asc(practiceTestSolvedQuestions.displayOrder),
        asc(practiceTestSolvedQuestions.createdAt)
      );
  }

  static async findPublishedQuestionForBookmark(questionId: string) {
    const [question] = await DBClient.select({
      id: practiceTestQuestions.id,
      testId: practiceTestQuestions.testId,
    })
      .from(practiceTestQuestions)
      .innerJoin(
        practiceTests,
        eq(practiceTestQuestions.testId, practiceTests.id)
      )
      .where(
        and(
          eq(practiceTestQuestions.id, questionId),
          isNull(practiceTestQuestions.deletedAt),
          isNull(practiceTests.deletedAt),
          eq(practiceTests.status, "PUBLISHED")
        )
      )
      .limit(1);
    return question ?? null;
  }

  static async createAttempt(values: AttemptInsert) {
    const [attempt] = await DBClient.insert(practiceTestAttempts)
      .values(values)
      .returning();
    return attempt;
  }

  static async findAttemptById(attemptId: string) {
    const [attempt] = await DBClient.select()
      .from(practiceTestAttempts)
      .where(
        and(
          eq(practiceTestAttempts.id, attemptId),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .limit(1);
    return attempt ?? null;
  }

  static async findUserAttempt(attemptId: string, userId: string) {
    const [attempt] = await DBClient.select()
      .from(practiceTestAttempts)
      .where(
        and(
          eq(practiceTestAttempts.id, attemptId),
          eq(practiceTestAttempts.userId, userId),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .limit(1);
    return attempt ?? null;
  }

  static async findLatestAttemptsByUserAndTestIds(
    userId: string,
    testIds: string[]
  ) {
    if (testIds.length === 0) return [];
    const rows = await DBClient.select()
      .from(practiceTestAttempts)
      .where(
        and(
          eq(practiceTestAttempts.userId, userId),
          inArray(practiceTestAttempts.testId, testIds),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .orderBy(desc(practiceTestAttempts.submittedAt))
      .limit(500);

    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      if (!latest.has(row.testId)) latest.set(row.testId, row);
    }
    return [...latest.values()];
  }

  static async findLatestAttemptForUserAndTest(
    userId: string,
    testId: string
  ) {
    const [attempt] = await DBClient.select()
      .from(practiceTestAttempts)
      .where(
        and(
          eq(practiceTestAttempts.userId, userId),
          eq(practiceTestAttempts.testId, testId),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .orderBy(desc(practiceTestAttempts.submittedAt))
      .limit(1);
    return attempt ?? null;
  }

  static async listUserAttempts(
    userId: string,
    filter: { testId?: string; page: number; limit: number }
  ) {
    const conditions = [
      eq(practiceTestAttempts.userId, userId),
      isNull(practiceTestAttempts.deletedAt),
    ];
    if (filter.testId) {
      conditions.push(eq(practiceTestAttempts.testId, filter.testId));
    }
    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;

    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(practiceTestAttempts)
        .where(whereClause)
        .orderBy(desc(practiceTestAttempts.submittedAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(practiceTestAttempts)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  static async listQuizAttemptsForStats(userId: string) {
    return DBClient.select({
      testId: practiceTestAttempts.testId,
      submittedAt: practiceTestAttempts.submittedAt,
      xpReward: practiceTests.xpReward,
    })
      .from(practiceTestAttempts)
      .innerJoin(
        practiceTests,
        eq(practiceTestAttempts.testId, practiceTests.id)
      )
      .where(
        and(
          eq(practiceTestAttempts.userId, userId),
          eq(practiceTestAttempts.testType, "quiz"),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .orderBy(desc(practiceTestAttempts.submittedAt));
  }

  static async countUserAttempts(userId: string) {
    const [{ count }] = await DBClient.select({
      count: sql<number>`count(*)::int`,
    })
      .from(practiceTestAttempts)
      .where(
        and(
          eq(practiceTestAttempts.userId, userId),
          isNull(practiceTestAttempts.deletedAt)
        )
      );
    return count ?? 0;
  }

  static async listBookmarkedQuestionIds(userId: string) {
    const rows = await DBClient.select({
      questionId: practiceTestBookmarks.questionId,
    })
      .from(practiceTestBookmarks)
      .innerJoin(
        practiceTestQuestions,
        eq(practiceTestBookmarks.questionId, practiceTestQuestions.id)
      )
      .where(
        and(
          eq(practiceTestBookmarks.userId, userId),
          isNull(practiceTestBookmarks.deletedAt),
          isNull(practiceTestQuestions.deletedAt)
        )
      )
      .orderBy(desc(practiceTestBookmarks.createdAt));
    return rows.map((row) => row.questionId);
  }

  static async countBookmarks(userId: string) {
    const [{ count }] = await DBClient.select({
      count: sql<number>`count(*)::int`,
    })
      .from(practiceTestBookmarks)
      .innerJoin(
        practiceTestQuestions,
        eq(practiceTestBookmarks.questionId, practiceTestQuestions.id)
      )
      .where(
        and(
          eq(practiceTestBookmarks.userId, userId),
          isNull(practiceTestBookmarks.deletedAt),
          isNull(practiceTestQuestions.deletedAt)
        )
      );
    return count ?? 0;
  }

  static async findBookmark(userId: string, questionId: string) {
    const [bookmark] = await DBClient.select()
      .from(practiceTestBookmarks)
      .where(
        and(
          eq(practiceTestBookmarks.userId, userId),
          eq(practiceTestBookmarks.questionId, questionId),
          isNull(practiceTestBookmarks.deletedAt)
        )
      )
      .limit(1);
    return bookmark ?? null;
  }

  static async createBookmark(userId: string, questionId: string) {
    const [bookmark] = await DBClient.insert(practiceTestBookmarks)
      .values({ userId, questionId })
      .returning();
    return bookmark;
  }

  static async deleteBookmark(userId: string, questionId: string) {
    const [bookmark] = await DBClient.delete(practiceTestBookmarks)
      .where(
        and(
          eq(practiceTestBookmarks.userId, userId),
          eq(practiceTestBookmarks.questionId, questionId)
        )
      )
      .returning();
    return bookmark ?? null;
  }
}
