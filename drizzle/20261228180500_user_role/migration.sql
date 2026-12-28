CREATE TYPE "role" AS ENUM('USER', 'TEACHER', 'ADMIN', 'SUPER_ADMIN');--> statement-breakpoint
ALTER TABLE "auths" ADD COLUMN "role" "role" DEFAULT 'USER'::"role" NOT NULL;--> statement-breakpoint
UPDATE "auths" AS a
SET "role" = u."admin_role"::text::"role"
FROM "users" AS u
WHERE u."auth_id" = a."id"
  AND u."admin_role" IN ('ADMIN', 'SUPER_ADMIN');--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "auths" ("role");--> statement-breakpoint
DROP INDEX "users_admin_role_idx";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "admin_role";--> statement-breakpoint
DROP TYPE "admin_role";
