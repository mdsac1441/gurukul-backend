CREATE TABLE "user_referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"referrer_id" uuid NOT NULL,
	"referred_user_id" uuid NOT NULL,
	"referred_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "user_referrals_no_self_referral" CHECK ("referrer_id" <> "referred_user_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "user_referrals_referred_user_unique" ON "user_referrals" ("referred_user_id");--> statement-breakpoint
CREATE INDEX "user_referrals_referrer_referred_at_idx" ON "user_referrals" ("referrer_id","referred_at");--> statement-breakpoint
ALTER TABLE "user_referrals" ADD CONSTRAINT "user_referrals_referrer_id_users_id_fkey" FOREIGN KEY ("referrer_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_referrals" ADD CONSTRAINT "user_referrals_referred_user_id_users_id_fkey" FOREIGN KEY ("referred_user_id") REFERENCES "users"("id") ON DELETE CASCADE;
