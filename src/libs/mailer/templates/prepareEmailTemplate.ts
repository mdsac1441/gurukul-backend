import { promises } from 'node:fs'
import { join } from 'node:path'
import { MFX_SITE_NAME, MFX_SITE_URL } from '../constant';

interface EmailConfig {
  fullLogo?: string;
  siteName: string;
  siteUrl: string;
}

const emailConfig: EmailConfig = {
  fullLogo: "https://www.gurukulcc.com/logo.png",
  siteName: MFX_SITE_NAME,
  siteUrl: MFX_SITE_URL
};

const replaceAllOccurrences = (
  str: string,
  search: string | RegExp,
  replace: string
): string => {
  if (str == null || typeof str !== 'string') {
    return "";
  }

  if (typeof search === 'string') {
    return str.split(search).join(replace);
  }

  return str.replace(search, replace);
}

const isErrnoException = (err: unknown): err is NodeJS.ErrnoException => {
  return err instanceof Error && "code" in err;
}

/// Cache for template
let templateCache: string | null = null;

export const prepareEmailTemplate = async (
  processedTemplate: string,
  processedSubject: string
): Promise<string> => {
  const templatePath = join(__dirname, '', 'generalTemplate.html');

  try {
    /// Use cached template if available
    if (!templateCache) {
      templateCache = await promises.readFile(templatePath, "utf-8");

      if (!templateCache.trim()) {
        throw new Error("Email template is empty");
      }
    }

    const replacements = {
      "%SITE_NAME%": emailConfig.siteName,
      "%SITE_URL%": emailConfig.siteUrl,
      "%HEADER%": emailConfig.fullLogo
        ? `<img src="${emailConfig.fullLogo}" alt="${emailConfig.siteName}" width="150" style="display:block;margin:0 auto;max-height:56px;width:auto;border:0;outline:none;text-decoration:none;" />`
        : `<h1 style="text-align:center;margin:0;padding:20px 0;color:#ffffff;font-family:'Rubik','Segoe UI',Arial,sans-serif;font-size:26px;">${emailConfig.siteName}</h1>`,
      "%MESSAGE%": processedTemplate,
      "%SUBJECT%": processedSubject,
      "%FOOTER%": emailConfig.siteName,
      "%YEAR%": new Date().getFullYear().toString(),
      "%CURRENT_DATE%": new Date().toLocaleDateString(),
    };

    return Object.entries(replacements).reduce(
      (acc, [key, value]) => replaceAllOccurrences(acc, key, value),
      templateCache
    );

  } catch (error: unknown) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      throw new Error(`Email template not found at: ${templatePath}`);
    }

    if (error instanceof Error) {
      throw new Error(`Failed to prepare email template: ${error.message}`);
    }

    throw new Error("Unknown error occurred while preparing email template");
  }
}
