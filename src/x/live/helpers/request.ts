export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

const sanitizeHeaderValue = (value: string): string =>
  value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Captures informational request metadata for audit/playback rows. These values
 * are never trusted for authorization or attendance time accounting.
 */
export const extractRequestMeta = (request: Request): RequestMeta => {
  const forwarded = request.headers.get("x-forwarded-for") ?? "";
  const firstForwarded = forwarded.split(",")[0] ?? "";
  const rawIp =
    firstForwarded.trim() ||
    (request.headers.get("x-real-ip") ?? "").trim() ||
    (request.headers.get("cf-connecting-ip") ?? "").trim();
  const ipAddress = rawIp ? sanitizeHeaderValue(rawIp).slice(0, 64) || null : null;
  const rawAgent = request.headers.get("user-agent") ?? "";
  const userAgent = rawAgent
    ? sanitizeHeaderValue(rawAgent).slice(0, 500) || null
    : null;

  return { ipAddress, userAgent };
};
