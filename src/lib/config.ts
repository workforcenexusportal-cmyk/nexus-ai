export const DEFAULT_TENANT_ID = "demo";

// Local development only: used when no database is configured and by the seed script outside production.
export const DEV_OWNER_EMAIL = "owner@nexus.local";
export const DEV_OWNER_PASSWORD = "nexus-demo";

/** Workspace that receives leads and assessments submitted from the public website. */
export function publicTenantId(): string {
  return process.env.PUBLIC_TENANT_ID?.trim() || DEFAULT_TENANT_ID;
}

/** Public origin of the app, preferring the configured URL over the incoming request. */
export function appOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      console.error("NEXT_PUBLIC_APP_URL is not a valid URL; falling back to the request origin.");
    }
  }
  return new URL(request.url).origin;
}
