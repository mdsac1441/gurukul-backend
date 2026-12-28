
import { MFX_SITE_NAME } from "../constant";

export * from "./prepareEmailTemplate";

/**
 * Replace dynamic variables in email templates.
 */
export function replaceTemplateVariables(
  template: string,
  variables: Record<string, string | number | undefined>
): string {
  if (typeof template !== "string") {
    console.error("Template is not a string");
    return "";
  }

  return Object.entries(variables).reduce((acc, [key, value]) => {
    if (value === undefined) {
      console.warn(`Variable ${key} is undefined`);
      return acc;
    }

    return acc.replace(
      new RegExp(`%${key}%`, "g"),
      String(value)
    );
  }, template);
}

/**
 * Escape dynamic values before inserting into HTML.
 */
const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

/**
 * Generate OTP code block.
 *
 * IMPORTANT:
 * No custom Copy OTP button.
 * No JavaScript.
 * No onclick.
 * No CSS pseudo-element.
 *
 * Gmail may independently detect the OTP and show its
 * native Copy code interface.
 */

const otpCodeBlock = (otp: string, expiryMinutes: number) => {
  const digits = otp
    .split("")
    .map(
      (digit) =>
        `<span style="
          display:inline-block;
          width:34px;
          height:48px;
          line-height:48px;
          margin:0 2px;
          background-color:#141821;
          border:1px solid #2f3645;
          border-radius:10px;
          font-family:'Courier New',Consolas,Monaco,monospace;
          font-size:26px;
          font-weight:700;
          color:#ffffff;
          text-align:center;
          mso-line-height-rule:exactly;
        ">${digit}</span>`
    )
    .join("");

  return `
    <table role="presentation" width="100%" cellpadding="0"
      cellspacing="0" border="0" style="margin:24px 0 10px;">
      <tr>
        <td align="center">
          <div style="
            max-width:400px;
            margin:0 auto;
            padding:22px 10px 20px;
            background-color:#0f1117;
            border:1px dashed #4A90E2;
            border-radius:14px;
            text-align:center;
          ">
            <div style="
              font-family:'Open Sans','Segoe UI',Arial,sans-serif;
              font-size:11px;
              line-height:16px;
              letter-spacing:2.4px;
              text-transform:uppercase;
              color:#8b93a7;
              font-weight:700;
              margin-bottom:14px;
            ">
              Your one-time password
            </div>

            <div style="font-size:0;line-height:0;">
              ${digits}
            </div>
          </div>
        </td>
      </tr>
    </table>

    <p style="
      margin:0 0 16px;
      font-family:'Open Sans','Segoe UI',Arial,sans-serif;
      font-size:13px;
      line-height:20px;
      color:#aab2c5;
      text-align:center;
    ">
      This code expires in
      <strong style="color:#ffffff;">
        ${expiryMinutes} minute${expiryMinutes === 1 ? "" : "s"}
      </strong>.
      For your security, never share it with anyone.
    </p>
  `;
};


/**
 * Shared OTP email layout.
 */
const otpEmailLayout = ({
  intro,
  otp,
  expiryMinutes,
  footerNote,
}: {
  intro: string;
  otp: string;
  expiryMinutes: number;
  footerNote: string;
}): string => `
  <p style="
    margin:0 0 14px;
    font-family:'Open Sans','Segoe UI',Arial,sans-serif;
    font-size:15px;
    line-height:24px;
    color:#e6e9f0;
  ">
    Hello <strong style="color:#ffffff;">%NICK_NAME%</strong>,
  </p>

  <p style="
    margin:0 0 4px;
    font-family:'Open Sans','Segoe UI',Arial,sans-serif;
    font-size:15px;
    line-height:24px;
    color:#c9d1e0;
  ">
    ${intro}
  </p>

  ${otpCodeBlock(otp, expiryMinutes)}

  <p style="
    margin:0 0 14px;
    font-family:'Open Sans','Segoe UI',Arial,sans-serif;
    font-size:14px;
    line-height:22px;
    color:#aab2c5;
  ">
    ${footerNote}
  </p>

  <div style="
    margin-top:22px;
    padding:14px 16px;
    background-color:#141821;
    border-left:3px solid #4A90E2;
    border-radius:6px;
  ">
    <p style="
      margin:0;
      font-family:'Open Sans','Segoe UI',Arial,sans-serif;
      font-size:13px;
      line-height:20px;
      color:#8b93a7;
    ">
      <strong style="color:#c9d1e0;">
        Security tip:
      </strong>
      Never share this OTP with anyone.
      ${MFX_SITE_NAME} will never ask you for your OTP.
    </p>
  </div>
`;

/**
 * Email verification OTP.
 */
const EmailVerificationBody = (
  otp: string,
  expiryMinutes: number
): string =>
  otpEmailLayout({
    intro: `
      Thanks for signing up on
      <strong style="color:#ffffff;">
        ${MFX_SITE_NAME}
      </strong>.
      Use the OTP below to verify your email address
      and activate your account.
    `,
    otp,
    expiryMinutes,
    footerNote:
      "If you didn't create this account, you can safely ignore this email.",
  });

/**
 * Login OTP email.
 */
const loginOtpEmailBody = (
  otp: string,
  expiryMinutes: number
): string =>
  otpEmailLayout({
    intro: `
      We received a request to log in to your
      <strong style="color:#ffffff;">
        ${MFX_SITE_NAME}
      </strong>
      account. Use the OTP below to complete your login.
    `,
    otp,
    expiryMinutes,
    footerNote:
      "If you didn't try to log in, please change your password immediately.",
  });

/**
 * Password reset OTP email.
 */
const resetPasswordEmailBody = (
  otp: string,
  expiryMinutes: number
): string =>
  otpEmailLayout({
    intro: `
      We received a request to reset the password for your
      <strong style="color:#ffffff;">
        ${MFX_SITE_NAME}
      </strong>
      account. Use the OTP below to choose a new password.
    `,
    otp,
    expiryMinutes,
    footerNote:
      "If you didn't request a password reset, you can safely ignore this email.",
  });

/**
 * Generate plain-text email content.
 *
 * This is sent alongside HTML for better email-client compatibility.
 */
const generatePlainTextEmail = (
  otp: string,
  expiryMinutes: number,
  emailType: string,
  nickName: string
): string => {
  let intro: string;
  let footerNote: string;

  switch (emailType) {
    case "EmailVerification":
      intro = `Thanks for signing up on ${MFX_SITE_NAME}. Use this code to verify your email address and activate your account.`;
      footerNote =
        "If you didn't create this account, you can safely ignore this email.";
      break;

    case "LoginOTP":
    case "OTPTokenVerification":
      intro = `We received a request to log in to your ${MFX_SITE_NAME} account but you email is not verified so use this code to complete your email verification.`;
      footerNote =
        "If you didn't try to log in, please change your password immediately.";
      break;

    case "PasswordReset":
      intro = `We received a request to reset the password for your ${MFX_SITE_NAME} account. Use this code to reset your password.`;
      footerNote =
        "If you didn't request a password reset, you can safely ignore this email.";
      break;

    default:
      intro = `Your ${MFX_SITE_NAME} verification code is below.`;
      footerNote = "If you did not request this code, ignore this email.";
  }

  return `
Hello ${nickName},

${intro}

Your verification code (OTP):

${otp}

This code expires in ${expiryMinutes} minute${expiryMinutes === 1 ? "" : "s"}.

${footerNote}

Security tip: Never share this OTP with anyone.
${MFX_SITE_NAME} will never ask you for your OTP.

Regards,
${MFX_SITE_NAME} Team
  `.trim();
};

/**
 * Main email verification template processor.
 */
export async function fetchAndProcessEmailVerification({
  TOKEN,
  EMAIL_TYPE,
  NICK_NAME,
  CREATED_AT,
  LAST_LOGIN,
  OTP_EXPIRY,
}: {
  TOKEN: string;
  EMAIL_TYPE: string;
  NICK_NAME?: string;
  CREATED_AT?: string;
  LAST_LOGIN?: string;
  OTP_EXPIRY?: number;
}): Promise<{
  processedTemplate: string;
  processedSubject: string;
  processedText: string;
}> {
  try {
    let subject: string;
    let emailBody: string;

    const expiryMinutes =
      OTP_EXPIRY && OTP_EXPIRY > 0
        ? OTP_EXPIRY
        : 5;

    switch (EMAIL_TYPE) {
      case "EmailVerification": {
        subject = `Your ${MFX_SITE_NAME} verification code`;
        emailBody = EmailVerificationBody(
          TOKEN,
          expiryMinutes
        );
        break;
      }

      case "LoginOTP":
      case "OTPTokenVerification": {
        subject = `Your ${MFX_SITE_NAME} login code`;
        emailBody = loginOtpEmailBody(
          TOKEN,
          expiryMinutes
        );
        break;
      }

      case "PasswordReset": {
        subject = `Your ${MFX_SITE_NAME} password reset code`;
        emailBody = resetPasswordEmailBody(
          TOKEN,
          expiryMinutes
        );
        break;
      }

      default: {
        throw new Error(
          `Unknown EMAIL_TYPE: ${EMAIL_TYPE}`
        );
      }
    }

    const nickName = NICK_NAME || "there";

    const variables: Record<
      string,
      string | number | undefined
    > = {
      NICK_NAME: escapeHtml(nickName),
    };

    if (CREATED_AT !== undefined) {
      variables.CREATED_AT = escapeHtml(CREATED_AT);
    }

    if (LAST_LOGIN !== undefined) {
      variables.LAST_LOGIN = escapeHtml(LAST_LOGIN);
    }

    const processedTemplate =
      replaceTemplateVariables(
        emailBody,
        variables
      );

    const processedSubject =
      replaceTemplateVariables(
        subject,
        variables
      );

    const processedText =
      generatePlainTextEmail(
        TOKEN,
        expiryMinutes,
        EMAIL_TYPE,
        nickName
      );

    return {
      processedTemplate,
      processedSubject,
      processedText,
    };

  } catch (error) {
    console.error(
      "Email template processing failed",
      error
    );

    throw error;
  }
}
