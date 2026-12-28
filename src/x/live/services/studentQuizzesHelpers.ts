import { AppHttpError, assertActiveEnrollment, ensureUuid } from "../helpers";
import { LiveCoreRepository, LiveQuizRepository } from "../repositories";

export const resolveStudentSessionForQuiz = async (
  authUserId: string,
  quizId: string
) => {
  const id = ensureUuid(quizId, "quizId");
  const quiz = await LiveQuizRepository.findQuizById(id);
  if (!quiz) throw new AppHttpError(404, "Quiz not found");
  if (quiz.status === "DRAFT" || quiz.status === "CANCELLED") {
    throw new AppHttpError(404, "Quiz not found");
  }
  const session = await LiveCoreRepository.findSessionById(quiz.sessionId);
  if (
    !session ||
    session.status === "DRAFT" ||
    session.status === "CANCELLED"
  ) {
    throw new AppHttpError(404, "Quiz not found");
  }
  const ctx = await assertActiveEnrollment(authUserId, quiz.courseId);
  return { ctx, quiz, session };
};
