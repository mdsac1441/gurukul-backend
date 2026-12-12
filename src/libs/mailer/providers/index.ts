import { MFX_NODEMAILER_FROM, MFX_NODEMAILER_REPLY_TO, MFX_NODEMAILER_SMTP_ENCRYPTION, MFX_NODEMAILER_SMTP_HOST, MFX_NODEMAILER_SMTP_PASSWORD, MFX_NODEMAILER_SMTP_PORT, MFX_NODEMAILER_SMTP_SENDER, MFX_SENDGRID_SENDER } from "../constant";
import { EmailOptions } from "../types";
import { emailWithResend } from "./resend";
import { emailWithSendgrid } from "./sendgrid";
import { emailWithNodemailerSmtp } from "./smtp";

export async function sendEmailWithProvider(
  provider: string,
  options: EmailOptions
) {
  try {
    switch (provider) {
      case "nodemailer-smtp":
        options.from = MFX_NODEMAILER_FROM;
        options.replyTo = MFX_NODEMAILER_REPLY_TO
        await emailWithNodemailerSmtp(
          MFX_NODEMAILER_SMTP_SENDER,
          MFX_NODEMAILER_SMTP_PASSWORD,
          MFX_NODEMAILER_SMTP_HOST,
          MFX_NODEMAILER_SMTP_PORT,
          MFX_NODEMAILER_SMTP_ENCRYPTION === "ssl",
          options
        );
        break;

      case "nodemailer-resend":
        options.from = MFX_NODEMAILER_FROM;
        options.replyTo = MFX_NODEMAILER_REPLY_TO
        await emailWithResend(options);
        break;

      case "nodemailer-sendgrid":
        options.from = MFX_SENDGRID_SENDER;
        await emailWithSendgrid(options);
        break;

      default:
        throw new Error("Unsupported email provider");
    }
  } catch (error) {
    console.log("email", error, __filename);
    throw error;
  }
}