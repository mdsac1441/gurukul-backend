import {
  AppHttpError,
  adminActorUserId,
  assertAdminPermission,
  ensurePatchNotEmpty,
  ensureUuid,
  formatPagination,
  formatQuizAdmin,
  formatQuizQuestionAdmin,
  parseOptionalDateField,
  parsePaginationQuery,
  requiredCleanText,
  optionalCleanText,
  resolveQuizWindow,
  summarizeQuizAttempts,
  type AdminContext,
} from "../helpers";
import type {
  QuizCreateBody,
  QuizPatchBody,
  QuizListQuery,
  QuizQuestionCreateBody,
  QuizQuestionPatchBody,
  QuizScheduleBody,
} from "../types";
import { LiveCoreRepository, LiveQuizRepository } from "../repositories";

const manage = (admin: AdminContext) =>
  assertAdminPermission(admin, "live:manage");

const ensureQuiz = async (quizId: string) => {
  const id = ensureUuid(quizId, "quizId");
  const quiz = await LiveQuizRepository.findQuizById(id);
  if (!quiz) throw new AppHttpError(404, "Quiz not found");
  return quiz;
};

const ensureQuizEditable = (quiz: {
  status: "DRAFT" | "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED";
  startsAt: Date | null;
  endsAt: Date | null;
  durationSeconds: number | null;
  activatedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
}) => {
  const window = resolveQuizWindow(quiz);
  if (
    window.effectiveStatus !== "DRAFT" &&
    window.effectiveStatus !== "SCHEDULED"
  ) {
    throw new AppHttpError(
      409,
      "Quiz can only be modified before it starts or is activated"
    );
  }
};

const ensureIntegerInRange = (
  value: unknown,
  field: string,
  min: number,
  max: number
): number => {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new AppHttpError(400, `Invalid ${field}`);
  }
  return value;
};

const normalizeDurationSeconds = (
  value: unknown,
  field = "durationSeconds"
): number | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return ensureIntegerInRange(value, field, 1, 86_400);
};

const normalizeOptions = (value: unknown): string[] => {
  if (!Array.isArray(value) || value.length < 2 || value.length > 6) {
    throw new AppHttpError(400, "options must contain between 2 and 6 items");
  }
  const options = value.map((item, index) =>
    requiredCleanText(item, `options[${index}]`, 2000, {
      allowNewlines: false,
    })
  );
  const lower = options.map((option) => option.toLowerCase());
  if (new Set(lower).size !== lower.length) {
    throw new AppHttpError(400, "options must be unique");
  }
  return options;
};

const validateNegativeMarks = (marks: number, negativeMarks: number) => {
  if (negativeMarks > marks) {
    throw new AppHttpError(400, "negativeMarks cannot exceed marks");
  }
};

const buildQuestionInput = async (
  quizId: string,
  input: QuizQuestionCreateBody
) => {
  const question = requiredCleanText(input.question, "question", 10_000);
  const options = normalizeOptions(input.options);
  const correctIndex = ensureIntegerInRange(
    input.correctIndex,
    "correctIndex",
    0,
    options.length - 1
  );
  const explanation = optionalCleanText(
    input.explanation,
    "explanation",
    20_000
  );
  const marks =
    input.marks === undefined
      ? 1
      : ensureIntegerInRange(input.marks, "marks", 1, 100_000);
  const negativeMarks =
    input.negativeMarks === undefined
      ? 0
      : ensureIntegerInRange(input.negativeMarks, "negativeMarks", 0, 100_000);
  validateNegativeMarks(marks, negativeMarks);
  let displayOrder: number;
  if (input.displayOrder === undefined) {
    const maxOrder = await LiveQuizRepository.getMaxQuestionDisplayOrder(
      quizId
    );
    displayOrder = maxOrder + 1;
  } else {
    displayOrder = ensureIntegerInRange(
      input.displayOrder,
      "displayOrder",
      0,
      2_147_483_647
    );
  }
  return { question, options, correctIndex, explanation, marks, negativeMarks, displayOrder };
};

const formatQuizSummaryAdmin = (quiz: Awaited<ReturnType<typeof LiveQuizRepository.findQuizById>> & object) => {
  const window = resolveQuizWindow(quiz as any);
  return {
    id: quiz.id,
    sessionId: quiz.sessionId,
    courseId: quiz.courseId,
    title: quiz.title,
    description: quiz.description,
    status: quiz.status,
    effectiveStatus: window.effectiveStatus,
    startsAt: quiz.startsAt ? quiz.startsAt.toISOString() : null,
    endsAt: quiz.endsAt ? quiz.endsAt.toISOString() : null,
    durationSeconds: quiz.durationSeconds,
    activatedAt: quiz.activatedAt ? quiz.activatedAt.toISOString() : null,
    endedAt: quiz.endedAt ? quiz.endedAt.toISOString() : null,
    effectiveStartsAt: window.startAt ? window.startAt.toISOString() : null,
    effectiveEndsAt: window.endAt ? window.endAt.toISOString() : null,
    remainingSeconds: window.remainingSeconds,
    createdAt: quiz.createdAt.toISOString(),
    updatedAt: quiz.updatedAt ? quiz.updatedAt.toISOString() : null,
  };
};

export const listAdminQuizzesService = async (
  admin: AdminContext,
  query: QuizListQuery
) => {
  manage(admin);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } = await LiveQuizRepository.listAdminQuizzes({
    sessionId: query.sessionId
      ? ensureUuid(query.sessionId, "sessionId")
      : undefined,
    courseId: query.courseId ? ensureUuid(query.courseId, "courseId") : undefined,
    status: query.status,
    page,
    limit,
  });
  return {
    quizzes: rows.map((quiz) => formatQuizSummaryAdmin(quiz)),
    pagination: formatPagination(page, limit, total),
  };
};

export const getAdminQuizService = async (
  admin: AdminContext,
  quizId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  return formatQuizAdmin(quiz, questions);
};

export const createAdminQuizService = async (
  admin: AdminContext,
  input: QuizCreateBody
) => {
  manage(admin);
  const sessionId = ensureUuid(input.sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(sessionId);
  if (!session) throw new AppHttpError(404, "Live session not found");

  const title = requiredCleanText(input.title, "title", 255, {
    allowNewlines: false,
  });
  const description = optionalCleanText(input.description, "description", 20_000);
  const startsAt = parseOptionalDateField(input.startsAt, "startsAt") ?? null;
  const endsAt = parseOptionalDateField(input.endsAt, "endsAt") ?? null;
  const durationSeconds =
    normalizeDurationSeconds(input.durationSeconds) ?? null;
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw new AppHttpError(400, "endsAt must be after startsAt");
  }

  const quiz = await LiveQuizRepository.createQuiz({
    sessionId: session.id,
    courseId: session.courseId,
    title,
    description,
    status: "DRAFT",
    startsAt,
    endsAt,
    durationSeconds,
    createdByUserId: adminActorUserId(admin),
  });
  return formatQuizAdmin(quiz, []);
};

export const updateAdminQuizService = async (
  admin: AdminContext,
  quizId: string,
  input: QuizPatchBody
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  ensureQuizEditable(quiz);
  ensurePatchNotEmpty(input as Record<string, unknown>);

  const values: Record<string, unknown> = {};
  if (input.title !== undefined) {
    values.title = requiredCleanText(input.title, "title", 255, {
      allowNewlines: false,
    });
  }
  if (input.description !== undefined) {
    values.description = optionalCleanText(
      input.description,
      "description",
      20_000
    );
  }
  if (input.startsAt !== undefined) {
    values.startsAt = parseOptionalDateField(input.startsAt, "startsAt") ?? null;
  }
  if (input.endsAt !== undefined) {
    values.endsAt = parseOptionalDateField(input.endsAt, "endsAt") ?? null;
  }
  if (input.durationSeconds !== undefined) {
    values.durationSeconds =
      normalizeDurationSeconds(input.durationSeconds) ?? null;
  }

  const finalStartsAt =
    values.startsAt !== undefined
      ? (values.startsAt as Date | null)
      : quiz.startsAt;
  const finalEndsAt =
    values.endsAt !== undefined ? (values.endsAt as Date | null) : quiz.endsAt;
  const finalDuration =
    values.durationSeconds !== undefined
      ? (values.durationSeconds as number | null)
      : quiz.durationSeconds;

  if (finalStartsAt && finalEndsAt && finalEndsAt.getTime() <= finalStartsAt.getTime()) {
    throw new AppHttpError(400, "endsAt must be after startsAt");
  }
  if (quiz.status === "SCHEDULED" && !finalEndsAt && !finalDuration) {
    throw new AppHttpError(
      400,
      "Scheduled quiz requires endsAt or durationSeconds"
    );
  }

  const updated = await LiveQuizRepository.updateQuiz(quiz.id, values);
  if (!updated) throw new AppHttpError(404, "Quiz not found");
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  return formatQuizAdmin(updated, questions);
};

export const deleteAdminQuizService = async (
  admin: AdminContext,
  quizId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  if (
    quiz.status === "ACTIVE" ||
    resolveQuizWindow(quiz).effectiveStatus === "ACTIVE"
  ) {
    throw new AppHttpError(409, "Active quizzes cannot be deleted");
  }
  const attempts = await LiveQuizRepository.countAttemptsByQuiz(quiz.id);
  if (attempts > 0) {
    throw new AppHttpError(
      409,
      "Quiz with submitted answers cannot be deleted"
    );
  }
  await LiveQuizRepository.softDeleteQuiz(quiz.id);
  return { id: quiz.id, deleted: true as const };
};

export const scheduleAdminQuizService = async (
  admin: AdminContext,
  quizId: string,
  input: QuizScheduleBody
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);

  const window = resolveQuizWindow(quiz);
  if (quiz.status === "SCHEDULED" && window.effectiveStatus !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      "Quiz has already started or ended; it can no longer be rescheduled"
    );
  }
  ensureQuizEditable(quiz);

  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  if (questions.length === 0) {
    throw new AppHttpError(409, "Add at least one question before scheduling");
  }

  const startsAt = parseOptionalDateField(input.startsAt, "startsAt");
  if (!startsAt) throw new AppHttpError(400, "startsAt is required");
  if (startsAt.getTime() <= Date.now()) {
    throw new AppHttpError(
      400,
      "startsAt must be in the future; use activate to start immediately"
    );
  }
  const endsAt =
    input.endsAt !== undefined
      ? parseOptionalDateField(input.endsAt, "endsAt") ?? null
      : quiz.endsAt;
  const durationSeconds =
    input.durationSeconds !== undefined
      ? normalizeDurationSeconds(input.durationSeconds) ?? null
      : quiz.durationSeconds;

  if (endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw new AppHttpError(400, "endsAt must be after startsAt");
  }
  if (!endsAt && !durationSeconds) {
    throw new AppHttpError(
      400,
      "Provide endsAt or durationSeconds so the quiz timer is enforced"
    );
  }

  const updated = await LiveQuizRepository.updateQuiz(quiz.id, {
    status: "SCHEDULED",
    startsAt,
    endsAt,
    durationSeconds,
    activatedAt: null,
    endedAt: null,
  });
  if (!updated) throw new AppHttpError(404, "Quiz not found");
  return formatQuizAdmin(updated, questions);
};

export const activateAdminQuizService = async (
  admin: AdminContext,
  quizId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  if (quiz.status !== "DRAFT" && quiz.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      quiz.status === "ACTIVE"
        ? "Quiz is already active"
        : "Only draft or scheduled quizzes can be activated"
    );
  }
  const now = new Date();
  const currentWindow = resolveQuizWindow(quiz, now);
  if (currentWindow.effectiveStatus === "ACTIVE") {
    throw new AppHttpError(409, "Quiz is already active");
  }
  if (currentWindow.effectiveStatus === "ENDED") {
    throw new AppHttpError(409, "Quiz has already ended");
  }
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  if (questions.length === 0) {
    throw new AppHttpError(409, "Add at least one question before activating");
  }

  if (quiz.status === "SCHEDULED" && quiz.endsAt && quiz.endsAt <= now) {
    throw new AppHttpError(
      409,
      "Quiz end time has already passed; update the schedule before activating"
    );
  }
  if (!quiz.endsAt && !quiz.durationSeconds) {
    throw new AppHttpError(
      409,
      "Set endsAt or durationSeconds before activating so the timer is enforced"
    );
  }
  const endsAt =
    quiz.endsAt ??
    new Date(now.getTime() + (quiz.durationSeconds as number) * 1000);
  if (endsAt.getTime() <= now.getTime()) {
    throw new AppHttpError(
      409,
      "Quiz end time has already passed; update the schedule before activating"
    );
  }

  const updated = await LiveQuizRepository.updateQuiz(quiz.id, {
    status: "ACTIVE",
    activatedAt: now,
    endedAt: null,
    endsAt,
  });
  if (!updated) throw new AppHttpError(404, "Quiz not found");
  return formatQuizAdmin(updated, questions);
};

export const endAdminQuizService = async (
  admin: AdminContext,
  quizId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  if (quiz.status === "ENDED") {
    const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
    return formatQuizAdmin(quiz, questions, { alreadyEnded: true });
  }
  const now = new Date();
  const currentWindow = resolveQuizWindow(quiz, now);
  const canEnd =
    quiz.status === "ACTIVE" ||
    (quiz.status === "SCHEDULED" &&
      (currentWindow.effectiveStatus === "ACTIVE" ||
        currentWindow.effectiveStatus === "ENDED"));
  if (!canEnd) {
    throw new AppHttpError(409, "Only active quizzes can be ended");
  }
  const endedAt =
    quiz.endedAt ??
    (quiz.endsAt && quiz.endsAt.getTime() <= now.getTime()
      ? quiz.endsAt
      : now);
  const updated = await LiveQuizRepository.updateQuiz(quiz.id, {
    status: "ENDED",
    endedAt,
  });
  if (!updated) throw new AppHttpError(404, "Quiz not found");
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  return formatQuizAdmin(updated, questions);
};

export const cancelAdminQuizService = async (
  admin: AdminContext,
  quizId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  if (quiz.status !== "DRAFT" && quiz.status !== "SCHEDULED") {
    throw new AppHttpError(
      409,
      "Only draft or scheduled quizzes can be cancelled"
    );
  }
  const currentWindow = resolveQuizWindow(quiz);
  if (
    currentWindow.effectiveStatus !== "DRAFT" &&
    currentWindow.effectiveStatus !== "SCHEDULED"
  ) {
    throw new AppHttpError(
      409,
      "Quiz has already started or ended; it can only be cancelled before it starts"
    );
  }
  const attempts = await LiveQuizRepository.countAttemptsByQuiz(quiz.id);
  if (attempts > 0) {
    throw new AppHttpError(
      409,
      "Quiz with submitted answers cannot be cancelled"
    );
  }
  const updated = await LiveQuizRepository.updateQuiz(quiz.id, {
    status: "CANCELLED",
  });
  if (!updated) throw new AppHttpError(404, "Quiz not found");
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  return formatQuizAdmin(updated, questions);
};

/// Questions

export const createAdminQuizQuestionService = async (
  admin: AdminContext,
  quizId: string,
  input: QuizQuestionCreateBody
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  ensureQuizEditable(quiz);
  const values = await buildQuestionInput(quiz.id, input);
  const question = await LiveQuizRepository.createQuestion({
    quizId: quiz.id,
    ...values,
  });
  return formatQuizQuestionAdmin(question);
};

export const updateAdminQuizQuestionService = async (
  admin: AdminContext,
  quizId: string,
  questionId: string,
  input: QuizQuestionPatchBody
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  ensureQuizEditable(quiz);
  const question = await LiveQuizRepository.findQuestionById(
    ensureUuid(questionId, "questionId")
  );
  if (!question || question.quizId !== quiz.id) {
    throw new AppHttpError(404, "Quiz question not found");
  }
  ensurePatchNotEmpty(input as Record<string, unknown>);

  const values: Record<string, unknown> = {};
  if (input.question !== undefined) {
    values.question = requiredCleanText(input.question, "question", 10_000);
  }
  const finalOptions =
    input.options !== undefined ? normalizeOptions(input.options) : question.options;
  if (input.options !== undefined) values.options = finalOptions;

  const finalCorrectIndex =
    input.correctIndex !== undefined
      ? ensureIntegerInRange(
          input.correctIndex,
          "correctIndex",
          0,
          finalOptions.length - 1
        )
      : question.correctIndex;
  if (
    input.correctIndex !== undefined ||
    input.options !== undefined
  ) {
    if (finalCorrectIndex >= finalOptions.length) {
      throw new AppHttpError(
        400,
        "correctIndex must point to an existing option"
      );
    }
    values.correctIndex = finalCorrectIndex;
  }
  if (input.explanation !== undefined) {
    values.explanation = optionalCleanText(
      input.explanation,
      "explanation",
      20_000
    );
  }

  const finalMarks =
    input.marks !== undefined
      ? ensureIntegerInRange(input.marks, "marks", 1, 100_000)
      : question.marks;
  if (input.marks !== undefined) values.marks = finalMarks;
  const finalNegativeMarks =
    input.negativeMarks !== undefined
      ? ensureIntegerInRange(
          input.negativeMarks,
          "negativeMarks",
          0,
          100_000
        )
      : question.negativeMarks;
  if (input.negativeMarks !== undefined) {
    values.negativeMarks = finalNegativeMarks;
  }
  if (finalNegativeMarks > finalMarks) {
    throw new AppHttpError(400, "negativeMarks cannot exceed marks");
  }
  if (input.displayOrder !== undefined) {
    values.displayOrder = ensureIntegerInRange(
      input.displayOrder,
      "displayOrder",
      0,
      2_147_483_647
    );
  }

  const updated = await LiveQuizRepository.updateQuestion(question.id, values);
  if (!updated) throw new AppHttpError(404, "Quiz question not found");
  return formatQuizQuestionAdmin(updated);
};

export const deleteAdminQuizQuestionService = async (
  admin: AdminContext,
  quizId: string,
  questionId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  ensureQuizEditable(quiz);
  const question = await LiveQuizRepository.findQuestionById(
    ensureUuid(questionId, "questionId")
  );
  if (!question || question.quizId !== quiz.id) {
    throw new AppHttpError(404, "Quiz question not found");
  }
  await LiveQuizRepository.deleteQuestion(question.id);
  return { id: question.id, deleted: true as const };
};

/// Reports

export const buildQuizReport = async (quizId: string) => {
  const quiz = await LiveQuizRepository.findQuizById(quizId);
  if (!quiz) throw new AppHttpError(404, "Quiz not found");
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  const rows = await LiveQuizRepository.listAttemptsWithUsersByQuiz(quiz.id);

  const byUser = new Map<
    string,
    {
      user: { id: string; nickName: string | null; email: string | null };
      attempts: typeof rows[number]["attempt"][];
    }
  >();
  for (const row of rows) {
    const key = row.attempt.userId;
    const existing = byUser.get(key);
    if (existing) {
      existing.attempts.push(row.attempt);
    } else {
      byUser.set(key, {
        user: {
          id: row.user?.id ?? row.attempt.userId,
          nickName: row.user?.nickName ?? null,
          email: row.email ?? null,
        },
        attempts: [row.attempt],
      });
    }
  }

  const students = [...byUser.values()].map(({ user, attempts }) => {
    const summary = summarizeQuizAttempts(questions, attempts);
    const latestSubmittedAt = attempts.reduce(
      (latest, attempt) =>
        attempt.submittedAt.getTime() > latest.getTime()
          ? attempt.submittedAt
          : latest,
      attempts[0].submittedAt
    );
    return {
      user,
      ...summary,
      submittedAt: latestSubmittedAt.toISOString(),
      answers: attempts.map((attempt) => ({
        questionId: attempt.questionId,
        selectedOptionIndex: attempt.selectedOptionIndex,
        isCorrect: attempt.isCorrect,
        marksAwarded: attempt.marksAwarded,
        timeTakenSec: attempt.timeTakenSec,
        submittedAt: attempt.submittedAt.toISOString(),
      })),
    };
  });
  students.sort(
    (a, b) =>
      b.score - a.score ||
      (a.submittedAt < b.submittedAt ? -1 : a.submittedAt > b.submittedAt ? 1 : 0)
  );

  const distinctStudents = students.length;
  const totalScore = students.reduce((sum, student) => sum + student.score, 0);
  const totalPercentage = students.reduce(
    (sum, student) => sum + student.percentage,
    0
  );

  const questionStats = questions.map((question) => {
    const questionAttempts = rows
      .map((row) => row.attempt)
      .filter((attempt) => attempt.questionId === question.id);
    const correctCount = questionAttempts.filter(
      (attempt) => attempt.isCorrect
    ).length;
    return {
      questionId: question.id,
      question: question.question,
      correctIndex: question.correctIndex,
      totalAnswers: questionAttempts.length,
      correctCount,
      wrongCount: questionAttempts.length - correctCount,
      unansweredCount: Math.max(0, distinctStudents - questionAttempts.length),
      optionDistribution: question.options.map(
        (_option, index) =>
          questionAttempts.filter(
            (attempt) => attempt.selectedOptionIndex === index
          ).length
      ),
    };
  });

  return {
    quiz: formatQuizAdmin(quiz, questions),
    summary: {
      totalQuestions: questions.length,
      totalMarks: questions.reduce((sum, q) => sum + q.marks, 0),
      totalAnswers: rows.length,
      distinctStudents,
      averageScore:
        distinctStudents > 0
          ? Math.round((totalScore / distinctStudents) * 100) / 100
          : 0,
      averagePercentage:
        distinctStudents > 0
          ? Math.round((totalPercentage / distinctStudents) * 100) / 100
          : 0,
    },
    questionStats,
    students,
  };
};

export const getAdminQuizReportService = async (
  admin: AdminContext,
  quizId: string
) => {
  manage(admin);
  const quiz = await ensureQuiz(quizId);
  return buildQuizReport(quiz.id);
};

export const getAdminSessionQuizReportService = async (
  admin: AdminContext,
  sessionId: string
) => {
  manage(admin);
  const session = await LiveCoreRepository.findSessionById(
    ensureUuid(sessionId, "sessionId")
  );
  if (!session) throw new AppHttpError(404, "Live session not found");
  const quizzes = await LiveQuizRepository.listQuizzesBySession(session.id);
  const reports = await Promise.all(
    quizzes.map((quiz) => buildQuizReport(quiz.id))
  );
  return {
    sessionId: session.id,
    totalQuizzes: reports.length,
    quizzes: reports,
  };
};
