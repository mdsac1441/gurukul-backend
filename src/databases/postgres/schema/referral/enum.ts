import { pgEnum } from "drizzle-orm/pg-core";


export const referralStatusEnum = pgEnum('referral_status', [
  'PENDING',    /// Referral initiated but not yet qualified
  'COMPLETED',  /// Referral successfully fulfilled (e.g., referee traded)
  'REJECTED',   /// Referral disqualified (fraud/inactivity)
  'EXPIRED'     /// Optional: Time-bound referrals
])

export const referralSourceEnum = pgEnum("source", [
  "LINK",
  "QR",
  "CAMPAIGN",
  "EVENT",
  "MANUAL"
]);


export const referralCodeTypeEnum = pgEnum("referral_code_type", [
  "DEFAULT",
  "CAMPAIGN",
  "CUSTOM",
]);

export const referralCampaignTypeEnum = pgEnum("referral_campaign_type", [
  "GENERIC",    /// normal referral program
  "TRADING",    /// trade volume competitions
  "LAUNCHPAD",  /// IEO/IDO participation
  "AIRDROP",    /// promo reward pools
  "PARTNER"     /// partner/affiliate program
]);

/// Conditional engine
export const conditionTypeEnum = pgEnum("condition_type", [
"KYC", // kyc_level >= value
"DEPOSIT", // deposit >= value [token]
"TRADE_VOLUME", // volume >= value [token or USD]
"HOLDING", // balance >= value [token] for durationDays
"TASK", // generic quest/step
"STAKING", // staked >= value [token]
"LAUNCHPAD_PARTICIPATION", // joined launchpad pool
]);


export const operatorEnum = pgEnum("operator", [
">",
">=",
"=",
"<=",
"<",
]);

export const rewardReceiverEnum = pgEnum("reward_receiver", [
"REFERRER",
"REFEREE",
"BOTH",
]);