export type EffectiveQuizStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "ACTIVE"
  | "ENDED"
  | "CANCELLED";

export interface QuizWindowShape {
  status: "DRAFT" | "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED";
  startsAt: Date | null;
  endsAt: Date | null;
  durationSeconds: number | null;
  activatedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
}

export interface QuizWindow {
  effectiveStatus: EffectiveQuizStatus;
  startAt: Date | null;
  endAt: Date | null;
  isActive: boolean;
  hasStarted: boolean;
  hasEnded: boolean;
  remainingSeconds: number | null;
}

/**
 * Resolves the real availability window of a quiz from persisted timestamps.
 * Clients can never extend the timer or make an inactive quiz active because
 * every read and answer submission recomputes this on the server.
 */
export const resolveQuizWindow = (
  quiz: QuizWindowShape,
  now: Date = new Date()
): QuizWindow => {
  const startAt =
    quiz.activatedAt ??
    quiz.startsAt ??
    (quiz.status === "ACTIVE" ? quiz.createdAt : null);

  let endAt: Date | null = quiz.endedAt ?? quiz.endsAt;
  if (!endAt && startAt && quiz.durationSeconds) {
    endAt = new Date(startAt.getTime() + quiz.durationSeconds * 1000);
  }

  let effectiveStatus: EffectiveQuizStatus;
  if (quiz.status === "CANCELLED") {
    effectiveStatus = "CANCELLED";
  } else if (quiz.status === "ENDED" || quiz.endedAt) {
    effectiveStatus = "ENDED";
  } else if (quiz.status === "DRAFT") {
    effectiveStatus = "DRAFT";
  } else if (endAt && now.getTime() >= endAt.getTime()) {
    effectiveStatus = "ENDED";
  } else if (quiz.status === "ACTIVE") {
    effectiveStatus = "ACTIVE";
  } else if (startAt && now.getTime() >= startAt.getTime()) {
    effectiveStatus = "ACTIVE";
  } else {
    effectiveStatus = "SCHEDULED";
  }

  const isActive = effectiveStatus === "ACTIVE";
  const hasStarted = Boolean(
    startAt ? now.getTime() >= startAt.getTime() : isActive
  );
  const hasEnded =
    effectiveStatus === "ENDED" ||
    Boolean(endAt && now.getTime() >= endAt.getTime());
  const remainingSeconds =
    isActive && endAt
      ? Math.max(0, Math.ceil((endAt.getTime() - now.getTime()) / 1000))
      : isActive
      ? null
      : 0;

  return {
    effectiveStatus,
    startAt,
    endAt,
    isActive,
    hasStarted,
    hasEnded,
    remainingSeconds,
  };
};

export interface QuizQuestionScoringShape {
  id?: string;
  correctIndex: number;
  marks: number;
  negativeMarks: number;
}

export const scoreQuizAnswer = (
  question: QuizQuestionScoringShape,
  selectedOptionIndex: number
): { isCorrect: boolean; marksAwarded: number } => {
  const isCorrect = selectedOptionIndex === question.correctIndex;
  return {
    isCorrect,
    marksAwarded: isCorrect
      ? question.marks
      : question.negativeMarks > 0
      ? -question.negativeMarks
      : 0,
  };
};

export interface QuizQuestionForSummary {
  id: string;
  marks: number;
}

export interface QuizAttemptForSummary {
  questionId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  marksAwarded: number;
  timeTakenSec: number;
}

export const summarizeQuizAttempts = (
  questions: QuizQuestionForSummary[],
  attempts: QuizAttemptForSummary[]
) => {
  const totalQuestions = questions.length;
  const totalMarks = questions.reduce((sum, question) => sum + question.marks, 0);
  const questionIds = new Set(questions.map((question) => question.id));
  const acceptedAttempts = attempts.filter((attempt) =>
    questionIds.has(attempt.questionId)
  );

  const score = acceptedAttempts.reduce(
    (sum, attempt) => sum + attempt.marksAwarded,
    0
  );
  const correctCount = acceptedAttempts.filter(
    (attempt) => attempt.isCorrect
  ).length;
  const answeredCount = acceptedAttempts.length;
  const wrongCount = answeredCount - correctCount;
  const skippedCount = Math.max(0, totalQuestions - answeredCount);
  const percentage =
    totalMarks > 0 ? Math.round((score / totalMarks) * 10000) / 100 : 0;

  return {
    totalQuestions,
    totalMarks,
    answeredCount,
    correctCount,
    wrongCount,
    skippedCount,
    score,
    percentage,
  };
};
