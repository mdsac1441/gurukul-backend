import { eq } from "drizzle-orm";
import {
  DBClient,
  practiceTestQuestions,
  practiceTestSections,
  practiceTestSolvedQuestions,
  practiceTests,
} from "../../schema";
import { ALL_PRACTICE_ITEMS, type PracticeItem } from "./data";

const seedPracticeItem = async (item: PracticeItem, displayOrder: number) => {
  const [existing] = await DBClient.select({ id: practiceTests.id })
    .from(practiceTests)
    .where(eq(practiceTests.slug, item.id))
    .limit(1);
  if (existing) {
    console.log(`Skipping existing practice test: ${item.id}`);
    return;
  }

  await DBClient.transaction(async (tx) => {
    const [test] = await tx
      .insert(practiceTests)
      .values({
        slug: item.id,
        type: item.type,
        title: item.title,
        subject: item.subject,
        description: "",
        durationMinutes: item.durationMinutes,
        positiveMarks: item.positiveMarks,
        negativeMarks: item.negativeMarks,
        year: item.year ?? null,
        chapter: item.chapter ?? null,
        xpReward: item.xpReward ?? null,
        badgeLabel: item.badgeLabel,
        isHighlighted: item.isHighlighted ?? false,
        instructions: item.instructions,
        status: "PUBLISHED",
        publishedAt: new Date(),
        displayOrder,
      })
      .returning();

    const sectionNames = [...item.sections.map((section) => section.name)];
    for (const question of item.questions) {
      if (!sectionNames.includes(question.section)) {
        sectionNames.push(question.section);
      }
    }

    const sectionRows = await tx
      .insert(practiceTestSections)
      .values(
        sectionNames.map((name, index) => ({
          testId: test.id,
          name,
          displayOrder: index,
        }))
      )
      .returning();
    const sectionByName = new Map(
      sectionRows.map((row) => [row.name, row.id])
    );

    if (item.questions.length > 0) {
      await tx.insert(practiceTestQuestions).values(
        item.questions.map((question, index) => ({
          testId: test.id,
          sectionId: sectionByName.get(question.section)!,
          question: question.question,
          options: [...question.options],
          correctIndex: question.correctIndex,
          explanation: question.explanation,
          topperTimeSec: question.topperTimeSec,
          displayOrder: index,
        }))
      );
    }

    if (item.solvedPaperQuestions && item.solvedPaperQuestions.length > 0) {
      await tx.insert(practiceTestSolvedQuestions).values(
        item.solvedPaperQuestions.map((question, index) => ({
          testId: test.id,
          section: question.section,
          marks: question.marks,
          question: question.question,
          answer: question.answer,
          steps: question.steps,
          displayOrder: index,
        }))
      );
    }

    console.log(
      `Seeded practice test: ${item.id} (${item.questions.length} questions)`
    );
  });
};

export const seedTests = async () => {
  console.log("Seeding practice tests...");
  for (const [index, item] of ALL_PRACTICE_ITEMS.entries()) {
    await seedPracticeItem(item, index);
  }
  console.log("Practice tests seed completed.");
};

if (import.meta.main) {
  seedTests()
    .catch((error) => {
      console.error("Error seeding practice tests:", error);
      process.exitCode = 1;
    })
    .finally(() => {
      process.exit();
    });
}
