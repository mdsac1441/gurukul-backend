import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";
import {
  auths,
  DBClient,
  liveQuizAttempts,
  liveQuizQuestions,
  liveQuizzes,
  users,
} from "../../../databases/postgres/schema";

type QuizInsert = typeof liveQuizzes.$inferInsert;
type QuizUpdate = Partial<QuizInsert>;
type QuestionInsert = typeof liveQuizQuestions.$inferInsert;
type QuestionUpdate = Partial<QuestionInsert>;
type AttemptInsert = typeof liveQuizAttempts.$inferInsert;

type DbTransaction = Parameters<Parameters<typeof DBClient.transaction>[0]>[0];

export interface AdminQuizListFilter {
  sessionId?: string;
  courseId?: string;
  status?: "DRAFT" | "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED";
  page: number;
  limit: number;
}

export default class LiveQuizRepository {
  static async createQuiz(values: QuizInsert) {
    const [row] = await DBClient.insert(liveQuizzes).values(values).returning();
    return row;
  }

  static async findQuizById(quizId: string, includeDeleted = false) {
    const conditions = [eq(liveQuizzes.id, quizId)];
    if (!includeDeleted) conditions.push(isNull(liveQuizzes.deletedAt));
    const [row] = await DBClient.select()
      .from(liveQuizzes)
      .where(and(...conditions))
      .limit(1);
    return row ?? null;
  }

  static async findQuizForUpdate(tx: DbTransaction, quizId: string) {
    const [row] = await tx
      .select()
      .from(liveQuizzes)
      .where(and(eq(liveQuizzes.id, quizId), isNull(liveQuizzes.deletedAt)))
      .limit(1)
      .for("update");
    return row ?? null;
  }

  static async updateQuiz(quizId: string, values: QuizUpdate) {
    const [row] = await DBClient.update(liveQuizzes)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(liveQuizzes.id, quizId), isNull(liveQuizzes.deletedAt)))
      .returning();
    return row ?? null;
  }

  static async softDeleteQuiz(quizId: string) {
    const now = new Date();
    const [row] = await DBClient.update(liveQuizzes)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(liveQuizzes.id, quizId), isNull(liveQuizzes.deletedAt)))
      .returning();
    return row ?? null;
  }

  static async listAdminQuizzes(filter: AdminQuizListFilter) {
    const conditions = [isNull(liveQuizzes.deletedAt)];
    if (filter.sessionId) {
      conditions.push(eq(liveQuizzes.sessionId, filter.sessionId));
    }
    if (filter.courseId) {
      conditions.push(eq(liveQuizzes.courseId, filter.courseId));
    }
    if (filter.status) {
      conditions.push(eq(liveQuizzes.status, filter.status));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(liveQuizzes)
        .where(whereClause)
        .orderBy(desc(liveQuizzes.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveQuizzes)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  static async listQuizzesBySession(sessionId: string) {
    return DBClient.select()
      .from(liveQuizzes)
      .where(
        and(
          eq(liveQuizzes.sessionId, sessionId),
          isNull(liveQuizzes.deletedAt)
        )
      )
      .orderBy(asc(liveQuizzes.createdAt));
  }

  static async listStudentQuizzesBySession(sessionId: string) {
    return DBClient.select()
      .from(liveQuizzes)
      .where(
        and(
          eq(liveQuizzes.sessionId, sessionId),
          isNull(liveQuizzes.deletedAt),
          inArray(liveQuizzes.status, ["SCHEDULED", "ACTIVE", "ENDED"])
        )
      )
      .orderBy(asc(liveQuizzes.createdAt));
  }

  /// Questions

  static async createQuestion(values: QuestionInsert) {
    const [row] = await DBClient.insert(liveQuizQuestions)
      .values(values)
      .returning();
    return row;
  }

  static async findQuestionById(questionId: string) {
    const [row] = await DBClient.select()
      .from(liveQuizQuestions)
      .where(
        and(
          eq(liveQuizQuestions.id, questionId),
          isNull(liveQuizQuestions.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async listQuestionsByQuiz(quizId: string) {
    return DBClient.select()
      .from(liveQuizQuestions)
      .where(
        and(
          eq(liveQuizQuestions.quizId, quizId),
          isNull(liveQuizQuestions.deletedAt)
        )
      )
      .orderBy(
        asc(liveQuizQuestions.displayOrder),
        asc(liveQuizQuestions.createdAt)
      );
  }

  static async updateQuestion(questionId: string, values: QuestionUpdate) {
    const [row] = await DBClient.update(liveQuizQuestions)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(liveQuizQuestions.id, questionId),
          isNull(liveQuizQuestions.deletedAt)
        )
      )
      .returning();
    return row ?? null;
  }

  static async deleteQuestion(questionId: string) {
    const [row] = await DBClient.delete(liveQuizQuestions)
      .where(eq(liveQuizQuestions.id, questionId))
      .returning();
    return row ?? null;
  }

  static async getMaxQuestionDisplayOrder(quizId: string) {
    const [row] = await DBClient.select({
      maxOrder: sql<number>`coalesce(max(${liveQuizQuestions.displayOrder}), -1)::int`,
    })
      .from(liveQuizQuestions)
      .where(
        and(
          eq(liveQuizQuestions.quizId, quizId),
          isNull(liveQuizQuestions.deletedAt)
        )
      );
    return row?.maxOrder ?? -1;
  }

  /// Attempts

  static async findAttempt(
    quizId: string,
    questionId: string,
    userId: string
  ) {
    const [row] = await DBClient.select()
      .from(liveQuizAttempts)
      .where(
        and(
          eq(liveQuizAttempts.quizId, quizId),
          eq(liveQuizAttempts.questionId, questionId),
          eq(liveQuizAttempts.userId, userId),
          isNull(liveQuizAttempts.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async createAttemptIfAbsent(
    values: AttemptInsert,
    executor: typeof DBClient | DbTransaction = DBClient
  ) {
    const [row] = await executor
      .insert(liveQuizAttempts)
      .values(values)
      .onConflictDoNothing({
        target: [
          liveQuizAttempts.quizId,
          liveQuizAttempts.questionId,
          liveQuizAttempts.userId,
        ],
      })
      .returning();
    return row ?? null;
  }

  static async listUserAttempts(quizId: string, userId: string) {
    return DBClient.select()
      .from(liveQuizAttempts)
      .where(
        and(
          eq(liveQuizAttempts.quizId, quizId),
          eq(liveQuizAttempts.userId, userId),
          isNull(liveQuizAttempts.deletedAt)
        )
      )
      .orderBy(asc(liveQuizAttempts.submittedAt));
  }

  static async listAttemptsByQuiz(quizId: string) {
    return DBClient.select()
      .from(liveQuizAttempts)
      .where(
        and(
          eq(liveQuizAttempts.quizId, quizId),
          isNull(liveQuizAttempts.deletedAt)
        )
      )
      .orderBy(asc(liveQuizAttempts.submittedAt));
  }

  static async listAttemptsWithUsersByQuiz(quizId: string) {
    return DBClient.select({
      attempt: liveQuizAttempts,
      user: {
        id: users.id,
        nickName: users.nickName,
      },
      email: auths.email,
    })
      .from(liveQuizAttempts)
      .leftJoin(users, eq(users.id, liveQuizAttempts.userId))
      .leftJoin(auths, eq(auths.id, users.authId))
      .where(
        and(
          eq(liveQuizAttempts.quizId, quizId),
          isNull(liveQuizAttempts.deletedAt)
        )
      )
      .orderBy(asc(liveQuizAttempts.submittedAt));
  }

  static async countAttemptsByQuiz(quizId: string) {
    const [row] = await DBClient.select({
      count: sql<number>`count(*)::int`,
    })
      .from(liveQuizAttempts)
      .where(
        and(
          eq(liveQuizAttempts.quizId, quizId),
          isNull(liveQuizAttempts.deletedAt)
        )
      );
    return row?.count ?? 0;
  }
}
