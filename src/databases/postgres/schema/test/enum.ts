import { pgEnum } from "drizzle-orm/pg-core";

/// Matches the frontend `PracticeCategory` values exactly so the API can
/// return the same `type` strings without translation.
export const testTypeEnum = pgEnum("test_type", ["tests", "quiz", "pyq"]);

export const testStatusEnum = pgEnum("test_status", [
  "DRAFT",
  "PUBLISHED",
  "ARCHIVED",
]);
