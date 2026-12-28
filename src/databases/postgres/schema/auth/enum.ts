import { pgEnum } from "drizzle-orm/pg-core";

export enum TokenType {
  VERIFICATION = 'VERIFICATION',
  RESET = 'RESET'
}

export const roleEnum = pgEnum("role", [
  'USER',
  'TEACHER',
  'ADMIN',
  'SUPER_ADMIN'
])
