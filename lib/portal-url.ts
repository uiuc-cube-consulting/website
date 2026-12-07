/**
 * Absolute base URL for links in emails. A cron runs server-side with no
 * browser origin to inherit, so PORTAL_BASE_URL wins; VERCEL_URL covers
 * preview deploys; the request's own origin is the last resort.
 */
export function portalBaseUrl(requestOrigin: string): string {
  const configured = process.env.PORTAL_BASE_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return requestOrigin;
}
