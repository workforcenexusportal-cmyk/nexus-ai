import { getServerSession, type Session } from "next-auth";
import { authOptions } from "@/auth";
import { ALL_ROLES, hasRole, type Role, type TenantContext } from "@/lib/backend";
import { publicTenantId } from "@/lib/config";
import { ApiError } from "@/lib/http";
import { resolveTenantId } from "@/lib/store";

/**
 * Identity comes only from the verified session cookie. Request headers and bodies are never
 * trusted for tenant, user or role.
 */
export async function sessionContext(): Promise<TenantContext | null> {
  let session: Session | null;
  try {
    session = (await getServerSession(authOptions)) as Session | null;
  } catch (error) {
    console.error("Session lookup failed", error);
    return null;
  }
  const user = session?.user;
  if (!user?.id || !user.tenantId) return null;
  const role: Role = ALL_ROLES.find(candidate => candidate === user.role) ?? "viewer";
  return { tenantId: user.tenantId, userId: user.id, roles: [role] };
}

/** Throws 401 without a session and 403 when the session's role is not in `allowed`. */
export async function requireContext(allowed?: Role[]): Promise<TenantContext> {
  const context = await sessionContext();
  if (!context) throw new ApiError("UNAUTHENTICATED", 401);
  if (allowed && !hasRole(context, allowed)) throw new ApiError("FORBIDDEN", 403);
  return context;
}

let publicTenant: Promise<string> | undefined;

/** Context for anonymous website submissions. It carries no roles, so it can never pass a role check. */
export async function publicContext(): Promise<TenantContext> {
  publicTenant ??= resolveTenantId(publicTenantId());
  try {
    return { tenantId: await publicTenant, userId: "anonymous", roles: [] };
  } catch (error) {
    publicTenant = undefined;
    throw error;
  }
}
