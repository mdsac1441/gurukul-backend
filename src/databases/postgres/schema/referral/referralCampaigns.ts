import { pgTable, uuid, text, varchar, timestamp, decimal, boolean, jsonb } from 'drizzle-orm/pg-core';
import timestamps from "../common"
import { referralCampaignTypeEnum } from '.';

export const referralCampaigns = pgTable('referral_campaigns', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name').notNull(),
  type: referralCampaignTypeEnum().notNull(),
  description: text('description'),
  startDate: timestamp('start_date').notNull(),
  endDate: timestamp('end_date'),
  isActive: boolean('is_active').default(true),
  rewardPool: decimal('reward_pool', { precision: 18, scale: 8 }),
  metadata: jsonb("metadata"), /// e.g. campaign details, terms and conditions
    ... timestamps
})