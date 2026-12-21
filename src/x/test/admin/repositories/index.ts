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
  practiceTestQuestions,
  practiceTestSections,
  practiceTestSolvedQuestions,
  practiceTests,
} from "../../../../databases/postgres/schema";

type TestInsert = typeof practiceTests.$inferInsert;
type TestUpdate = Partial<TestInsert>;
type SectionInsert = typeof practiceTestSections.$inferInsert;
type SectionUpdate = Partial<SectionInsert>;
type QuestionInsert = typeof practiceTestQuestions.$inferInsert;
type QuestionUpdate = Partial<QuestionInsert>;
type SolvedQuestionInsert = typeof practiceTestSolvedQuestions.$inferInsert;
type SolvedQuestionUpdate = Partial<SolvedQuestionInsert>;

export interface AdminTestListFilter {
  search?: string;
  type?: "tests" | "quiz" | "pyq";
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  subject?: string;
  year?: string;
  page: number;
  limit: number;
}

export interface AdminAttemptListFilter {
  testId?: string;
  userId?: string;
  page: number;
  limit: number;
}

export default class TestAdminRepository {
  /// Tests

  static async findTestById(testId: string, includeDeleted = false) {
    const conditions = [eq(practiceTests.id, testId)];
    if (!includeDeleted) conditions.push(isNull(practiceTests.deletedAt));
    const [test] = await DBClient.select()
      .from(practiceTests)
      .where(and(...conditions))
      .limit(1);
    return test ?? null;
  }

  static async findTestBySlug(slug: string, includeDeleted = true) {
    const conditions = [eq(practiceTests.slug, slug)];
    if (!includeDeleted) conditions.push(isNull(practiceTests.deletedAt));
    const [test] = await DBClient.select()
      .from(practiceTests)
      .where(and(...conditions))
      .limit(1);
    return test ?? null;
  }

  static async createTest(values: TestInsert) {
    const [test] = await DBClient.insert(practiceTests)
      .values(values)
      .returning();
    return test;
  }

  static async updateTest(testId: string, values: TestUpdate) {
    const [test] = await DBClient.update(practiceTests)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(practiceTests.id, testId), isNull(practiceTests.deletedAt))
      )
      .returning();
    return test ?? null;
  }

  static async softDeleteTest(testId: string) {
    const now = new Date();
    const [test] = await DBClient.update(practiceTests)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(practiceTests.id, testId), isNull(practiceTests.deletedAt))
      )
      .returning();
    return test ?? null;
  }

  static async listAdminTests(filter: AdminTestListFilter) {
    const conditions = [isNull(practiceTests.deletedAt)];
    if (filter.type) conditions.push(eq(practiceTests.type, filter.type));
    if (filter.status) conditions.push(eq(practiceTests.status, filter.status));
    if (filter.subject) {
      conditions.push(ilike(practiceTests.subject, filter.subject.trim()));
    }
    if (filter.year) conditions.push(eq(practiceTests.year, filter.year.trim()));
    if (filter.search?.trim()) {
      const pattern = `%${filter.search.trim()}%`;
      conditions.push(
        or(
          ilike(practiceTests.title, pattern),
          ilike(practiceTests.slug, pattern),
          ilike(practiceTests.subject, pattern),
          ilike(practiceTests.description, pattern),
          ilike(practiceTests.chapter, pattern)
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

  static async countAttemptsByTestIds(testIds: string[]) {
    if (testIds.length === 0) return [];
    return DBClient.select({
      testId: practiceTestAttempts.testId,
      count: sql<number>`count(*)::int`,
    })
      .from(practiceTestAttempts)
      .where(
        and(
          inArray(practiceTestAttempts.testId, testIds),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .groupBy(practiceTestAttempts.testId);
  }

  /// Sections

  static async findSectionById(sectionId: string, includeDeleted = false) {
    const conditions = [eq(practiceTestSections.id, sectionId)];
    if (!includeDeleted) conditions.push(isNull(practiceTestSections.deletedAt));
    const [section] = await DBClient.select()
      .from(practiceTestSections)
      .where(and(...conditions))
      .limit(1);
    return section ?? null;
  }

  static async findSectionByTestAndName(
    testId: string,
    name: string,
    includeDeleted = false
  ) {
    const conditions = [
      eq(practiceTestSections.testId, testId),
      eq(practiceTestSections.name, name),
    ];
    if (!includeDeleted) conditions.push(isNull(practiceTestSections.deletedAt));
    const [section] = await DBClient.select()
      .from(practiceTestSections)
      .where(and(...conditions))
      .limit(1);
    return section ?? null;
  }

  static async createSection(values: SectionInsert) {
    const [section] = await DBClient.insert(practiceTestSections)
      .values(values)
      .returning();
    return section;
  }

  static async updateSection(sectionId: string, values: SectionUpdate) {
    const [section] = await DBClient.update(practiceTestSections)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(practiceTestSections.id, sectionId),
          isNull(practiceTestSections.deletedAt)
        )
      )
      .returning();
    return section ?? null;
  }

  static async softDeleteSection(sectionId: string) {
    const now = new Date();
    const [section] = await DBClient.update(practiceTestSections)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestSections.id, sectionId),
          isNull(practiceTestSections.deletedAt)
        )
      )
      .returning();
    return section ?? null;
  }

  static async listSectionsByTest(testId: string) {
    return DBClient.select()
      .from(practiceTestSections)
      .where(
        and(
          eq(practiceTestSections.testId, testId),
          isNull(practiceTestSections.deletedAt)
        )
      )
      .orderBy(
        asc(practiceTestSections.displayOrder),
        asc(practiceTestSections.createdAt)
      );
  }

  static async countQuestionsByTest(testId: string) {
    return DBClient.select({
      sectionId: practiceTestQuestions.sectionId,
      count: sql<number>`count(*)::int`,
    })
      .from(practiceTestQuestions)
      .where(
        and(
          eq(practiceTestQuestions.testId, testId),
          isNull(practiceTestQuestions.deletedAt)
        )
      )
      .groupBy(practiceTestQuestions.sectionId);
  }

  static async softDeleteQuestionsBySection(sectionId: string) {
    const now = new Date();
    await DBClient.update(practiceTestQuestions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestQuestions.sectionId, sectionId),
          isNull(practiceTestQuestions.deletedAt)
        )
      );
  }

  static async softDeleteQuestionsByTest(testId: string) {
    const now = new Date();
    await DBClient.update(practiceTestQuestions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestQuestions.testId, testId),
          isNull(practiceTestQuestions.deletedAt)
        )
      );
  }

  static async softDeleteSectionsByTest(testId: string) {
    const now = new Date();
    await DBClient.update(practiceTestSections)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestSections.testId, testId),
          isNull(practiceTestSections.deletedAt)
        )
      );
  }

  static async softDeleteSolvedQuestionsByTest(testId: string) {
    const now = new Date();
    await DBClient.update(practiceTestSolvedQuestions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestSolvedQuestions.testId, testId),
          isNull(practiceTestSolvedQuestions.deletedAt)
        )
      );
  }

  /// Questions

  static async findQuestionById(questionId: string, includeDeleted = false) {
    const conditions = [eq(practiceTestQuestions.id, questionId)];
    if (!includeDeleted) conditions.push(isNull(practiceTestQuestions.deletedAt));
    const [question] = await DBClient.select()
      .from(practiceTestQuestions)
      .where(and(...conditions))
      .limit(1);
    return question ?? null;
  }

  static async createQuestion(values: QuestionInsert) {
    const [question] = await DBClient.insert(practiceTestQuestions)
      .values(values)
      .returning();
    return question;
  }

  static async updateQuestion(questionId: string, values: QuestionUpdate) {
    const [question] = await DBClient.update(practiceTestQuestions)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(practiceTestQuestions.id, questionId),
          isNull(practiceTestQuestions.deletedAt)
        )
      )
      .returning();
    return question ?? null;
  }

  static async softDeleteQuestion(questionId: string) {
    const now = new Date();
    const [question] = await DBClient.update(practiceTestQuestions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestQuestions.id, questionId),
          isNull(practiceTestQuestions.deletedAt)
        )
      )
      .returning();
    return question ?? null;
  }

  static async listQuestionsByTest(testId: string) {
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

  /// Solved paper questions

  static async findSolvedQuestionById(
    solvedQuestionId: string,
    includeDeleted = false
  ) {
    const conditions = [eq(practiceTestSolvedQuestions.id, solvedQuestionId)];
    if (!includeDeleted) {
      conditions.push(isNull(practiceTestSolvedQuestions.deletedAt));
    }
    const [question] = await DBClient.select()
      .from(practiceTestSolvedQuestions)
      .where(and(...conditions))
      .limit(1);
    return question ?? null;
  }

  static async createSolvedQuestion(values: SolvedQuestionInsert) {
    const [question] = await DBClient.insert(practiceTestSolvedQuestions)
      .values(values)
      .returning();
    return question;
  }

  static async updateSolvedQuestion(
    solvedQuestionId: string,
    values: SolvedQuestionUpdate
  ) {
    const [question] = await DBClient.update(practiceTestSolvedQuestions)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(practiceTestSolvedQuestions.id, solvedQuestionId),
          isNull(practiceTestSolvedQuestions.deletedAt)
        )
      )
      .returning();
    return question ?? null;
  }

  static async softDeleteSolvedQuestion(solvedQuestionId: string) {
    const now = new Date();
    const [question] = await DBClient.update(practiceTestSolvedQuestions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestSolvedQuestions.id, solvedQuestionId),
          isNull(practiceTestSolvedQuestions.deletedAt)
        )
      )
      .returning();
    return question ?? null;
  }

  static async listSolvedQuestionsByTest(testId: string) {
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

  /// Attempts

  static async listAttempts(filter: AdminAttemptListFilter) {
    const conditions = [isNull(practiceTestAttempts.deletedAt)];
    if (filter.testId) {
      conditions.push(eq(practiceTestAttempts.testId, filter.testId));
    }
    if (filter.userId) {
      conditions.push(eq(practiceTestAttempts.userId, filter.userId));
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

  static async softDeleteAttempt(attemptId: string) {
    const now = new Date();
    const [attempt] = await DBClient.update(practiceTestAttempts)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(practiceTestAttempts.id, attemptId),
          isNull(practiceTestAttempts.deletedAt)
        )
      )
      .returning();
    return attempt ?? null;
  }
}
