import { DBClient } from "../../../databases/postgres/schema";
import {
  AppHttpError,
  enforceRateLimit,
  ensureUuid,
  formatStudentQuiz,
  formatStudentQuizBase,
  formatStudentQuizResult,
  resolveQuizWindow,
  scoreQuizAnswer,
} from "../helpers";
import type { StudentQuizAnswerBody } from "../types";
import { LiveQuizRepository } from "../repositories";
import { resolveVisibleStudentSession } from "./studentSessions";
import { resolveStudentSessionForQuiz } from "./studentQuizzesHelpers";

export const listStudentSessionQuizzesService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
}) => {
  const { ctx, session } = await resolveVisibleStudentSession(input);
  const now = new Date();
  const quizzes = await LiveQuizRepository.listStudentQuizzesBySession(
    session.id
  );
  const items = [];
  for (const quiz of quizzes) {
    const window = resolveQuizWindow(quiz, now);
    if (window.effectiveStatus === "CANCELLED") continue;
    const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
    const attempts = await LiveQuizRepository.listUserAttempts(
      quiz.id,
      ctx.userId
    );
    items.push({
      ...formatStudentQuizBase(quiz, questions, now),
      answeredCount: attempts.length,
      notStarted: window.effectiveStatus === "SCHEDULED",
    });
  }
  return { sessionId: session.id, quizzes: items };
};

export const getStudentQuizService = async (
  authUserId: string,
  quizId: string
) => {
  const { ctx, quiz } = await resolveStudentSessionForQuiz(authUserId, quizId);
  const now = new Date();
  const window = resolveQuizWindow(quiz, now);
  if (window.effectiveStatus === "DRAFT" || window.effectiveStatus === "CANCELLED") {
    throw new AppHttpError(404, "Quiz not found");
  }
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  const attempts = await LiveQuizRepository.listUserAttempts(
    quiz.id,
    ctx.userId
  );

  if (window.effectiveStatus === "SCHEDULED") {
    return {
      ...formatStudentQuizBase(quiz, questions, now),
      questions: [],
      answeredCount: 0,
      notStarted: true,
    };
  }
  if (window.effectiveStatus === "ACTIVE") {
    return formatStudentQuiz(quiz, questions, attempts, now);
  }
  return formatStudentQuizResult(quiz, questions, attempts, now);
};

export const submitStudentQuizAnswerService = async (input: {
  authUserId: string;
  quizId: string;
  body: StudentQuizAnswerBody;
}) => {
  enforceRateLimit("live:quiz-answer", input.authUserId, 120, 60_000);
  const { ctx, quiz } = await resolveStudentSessionForQuiz(
    input.authUserId,
    input.quizId
  );
  const questionId = ensureUuid(input.body.questionId, "questionId");
  const selectedOptionIndex = input.body.selectedOptionIndex;
  if (
    typeof selectedOptionIndex !== "number" ||
    !Number.isInteger(selectedOptionIndex) ||
    selectedOptionIndex < 0
  ) {
    throw new AppHttpError(400, "Invalid selectedOptionIndex");
  }

  const question = await LiveQuizRepository.findQuestionById(questionId);
  if (!question || question.quizId !== quiz.id) {
    throw new AppHttpError(404, "Quiz question not found");
  }
  if (selectedOptionIndex >= question.options.length) {
    throw new AppHttpError(400, "selectedOptionIndex is out of range");
  }

  const now = new Date();
  const currentWindow = resolveQuizWindow(quiz, now);
  if (currentWindow.effectiveStatus !== "ACTIVE") {
    throw new AppHttpError(
      409,
      currentWindow.effectiveStatus === "SCHEDULED"
        ? "Quiz has not started yet"
        : "Quiz has ended; answers can no longer be submitted"
    );
  }

  const accepted = await DBClient.transaction(async (tx) => {
    const lockedQuiz = await LiveQuizRepository.findQuizForUpdate(tx, quiz.id);
    if (!lockedQuiz) throw new AppHttpError(404, "Quiz not found");
    const txNow = new Date();
    const lockedWindow = resolveQuizWindow(lockedQuiz, txNow);
    if (lockedWindow.effectiveStatus !== "ACTIVE") {
      throw new AppHttpError(
        409,
        lockedWindow.effectiveStatus === "SCHEDULED"
          ? "Quiz has not started yet"
          : "Quiz has ended; answers can no longer be submitted"
      );
    }
    const lockedQuestion = await LiveQuizRepository.findQuestionById(
      question.id
    );
    if (!lockedQuestion || lockedQuestion.quizId !== lockedQuiz.id) {
      throw new AppHttpError(404, "Quiz question not found");
    }
    if (selectedOptionIndex >= lockedQuestion.options.length) {
      throw new AppHttpError(400, "selectedOptionIndex is out of range");
    }
    const scored = scoreQuizAnswer(lockedQuestion, selectedOptionIndex);
    const lockedStart = lockedWindow.startAt ?? lockedQuiz.createdAt;
    const lockedTimeTakenSec = Math.max(
      0,
      Math.floor((txNow.getTime() - lockedStart.getTime()) / 1000)
    );
    const attempt = await LiveQuizRepository.createAttemptIfAbsent(
      {
        quizId: lockedQuiz.id,
        questionId: lockedQuestion.id,
        sessionId: lockedQuiz.sessionId,
        userId: ctx.userId,
        enrollmentId: ctx.enrollment.id,
        selectedOptionIndex,
        isCorrect: scored.isCorrect,
        marksAwarded: scored.marksAwarded,
        timeTakenSec: lockedTimeTakenSec,
        submittedAt: txNow,
      },
      tx
    );
    if (!attempt) {
      throw new AppHttpError(
        409,
        "An answer has already been submitted for this question and cannot be changed"
      );
    }
    return {
      submittedAt: attempt.submittedAt,
      timeTakenSec: attempt.timeTakenSec,
    };
  });

  const remainingSeconds = currentWindow.endAt
    ? Math.max(
        0,
        Math.ceil((currentWindow.endAt.getTime() - Date.now()) / 1000)
      )
    : null;

  return {
    accepted: true,
    quizId: quiz.id,
    questionId: question.id,
    selectedOptionIndex,
    submittedAt: accepted.submittedAt.toISOString(),
    timeTakenSec: accepted.timeTakenSec,
    remainingSeconds,
    message: "Answer recorded. Correctness is hidden until the quiz ends.",
  };
};

export const getStudentQuizResultService = async (
  authUserId: string,
  quizId: string
) => {
  const { ctx, quiz } = await resolveStudentSessionForQuiz(authUserId, quizId);
  const now = new Date();
  const questions = await LiveQuizRepository.listQuestionsByQuiz(quiz.id);
  const attempts = await LiveQuizRepository.listUserAttempts(
    quiz.id,
    ctx.userId
  );
  return formatStudentQuizResult(quiz, questions, attempts, now);
};
