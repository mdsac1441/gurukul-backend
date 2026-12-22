import { emailQueueWithRedis } from "../../databases/redis";
import { sendEmail } from "./sendEmail";

/// OTP emails are time-sensitive. If the worker was offline, never send
/// stale queued emails (for example old verification links) when it starts.
const MAX_EMAIL_JOB_AGE_MS =
  Number(process.env.MFX_EMAIL_JOB_MAX_AGE_MS) || 10 * 60 * 1000;

emailQueueWithRedis.process(async (job) => {
  const { emailData, emailType } = job.data;

  if (job.timestamp && Date.now() - job.timestamp > MAX_EMAIL_JOB_AGE_MS) {
    console.warn(
      `Skipping stale email job ${job.id} (${emailType}) created at ${new Date(job.timestamp).toISOString()}`
    );
    return;
  }

  try {
    await sendEmail(emailData, emailType);
    console.log("Email sent successfully");
  } catch (error) {
    console.error("Failed to send email:", error);
    // Optionally: Re-queue or handle the job based on the error
    throw error;
  }
});
