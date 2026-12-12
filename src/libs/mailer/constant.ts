
export const MFX_SITE_URL = process.env.MFX_SITE_URL || "https://www.gurukulcc.com";
export const MFX_SITE_NAME = process.env.MFX_SITE_NAME || "GurukulCC";

export const MFX_NODEMAILER_FROM =
    process.env.MFX_NODEMAILER_FROM! || "<no-reply@gurukulcc.com>";

export const MFX_NODEMAILER_REPLY_TO =
    process.env.MFX_NODEMAILER_REPLY_TO! || "support@gurukulcc.com";

export const MFX_NODEMAILER_SMTP_SENDER =
    process.env.MFX_NODEMAILER_SMTP_SENDER! || "";

export const MFX_NODEMAILER_SMTP_PASSWORD =
    process.env.MFX_NODEMAILER_SMTP_PASSWORD! || "";

export const MFX_NODEMAILER_SMTP_HOST =
    process.env.MFX_NODEMAILER_SMTP_HOST! || "smtp.gmail.com";

export const MFX_NODEMAILER_SMTP_PORT =
    process.env.MFX_NODEMAILER_SMTP_PORT! || "587";

export const MFX_NODEMAILER_SMTP_ENCRYPTION =
    process.env.MFX_NODEMAILER_SMTP_ENCRYPTION! || "tls";

export const MFX_RESEND_API_KEY = process.env.MFX_RESEND_API_KEY! || "";

export const MFX_SENDGRID_API_KEY = process.env.MFX_SENDGRID_API_KEY! || "";

export const MFX_SENDGRID_SENDER = process.env.MFX_SENDGRID_SENDER! || "";