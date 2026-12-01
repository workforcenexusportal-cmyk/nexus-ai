import { ApiError } from "@/lib/http";
import * as store from "@/lib/store";

export type Role = "owner" | "admin" | "operator" | "viewer";
export type TenantContext = { tenantId: string; userId: string; roles: Role[] };
export type LeadStatus = "NEW" | "QUALIFIED" | "OPPORTUNITY" | "WON" | "LOST";
export type Lead = { id: string; tenantId: string; name: string; email: string; company?: string | null; source: string; score: number; status: LeadStatus; hubspotId?: string | null; createdAt: Date | string };
export type LeadInput = { name: string; email: string; company?: string; source: string };
export type Workflow = { id: string; tenantId: string; name: string; status: string; definition: unknown; version: number; updatedAt: Date | string };
export type Agent = { id: string; tenantId: string; name: string; status: string; configuration: unknown; version: number; updatedAt: Date | string };
export type AuditEvent = { id: string; tenantId: string; actorId: string; action: string; resource: string; createdAt: Date | string; metadata?: unknown };

export const ALL_ROLES: Role[] = ["owner", "admin", "operator", "viewer"];
export const ADMIN_ROLES: Role[] = ["owner", "admin"];
export const WRITE_ROLES: Role[] = ["owner", "admin", "operator"];

export function hasRole(context: TenantContext, allowed: Role[]): boolean {
  return context.roles.some(role => allowed.includes(role));
}

export function requireRole(context: TenantContext, allowed: Role[]) {
  if (!hasRole(context, allowed)) throw new ApiError("FORBIDDEN", 403);
}

export function validateLead(input: unknown): LeadInput {
  if (!input || typeof input !== "object") throw new ApiError("INVALID_INPUT", 400);
  const value = input as Record<string, unknown>;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const email = typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  const company = typeof value.company === "string" && value.company.trim() ? value.company.trim() : undefined;
  const source = typeof value.source === "string" && value.source.trim() ? value.source.trim() : "website";
  const tooLong = name.length > 120 || email.length > 254 || (company?.length ?? 0) > 160 || source.length > 60;
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || tooLong) throw new ApiError("INVALID_INPUT", 400);
  return { name, email, company, source };
}

export function scoreLead(lead: LeadInput) {
  return Math.min(100, 20 + (lead.company ? 30 : 0) + (lead.email.endsWith(".de") || lead.email.endsWith(".eu") ? 25 : 10) + (lead.source === "referral" ? 25 : 10));
}

export async function createLead(context: TenantContext, input: unknown): Promise<Lead> {
  const data = validateLead(input);
  const lead = await store.insert<Lead>("lead", { ...data, tenantId: context.tenantId, score: scoreLead(data), status: "NEW" });
  await createAuditEvent(context, "lead.created", `lead:${lead.id}`, { score: lead.score, source: lead.source });
  return lead;
}

export async function listLeads(context: TenantContext): Promise<Lead[]> {
  return store.findMany<Lead>("lead", { tenantId: context.tenantId }, { orderBy: { field: "createdAt", direction: "desc" }, take: 500 });
}

export async function listWorkflows(context: TenantContext): Promise<Workflow[]> {
  return store.findMany<Workflow>("workflow", { tenantId: context.tenantId }, { orderBy: { field: "updatedAt", direction: "desc" }, take: 200 });
}

export async function getWorkflow(context: TenantContext, id: string): Promise<Workflow> {
  const workflow = await store.findFirst<Workflow>("workflow", { id, tenantId: context.tenantId });
  if (!workflow) throw new ApiError("NOT_FOUND", 404);
  return workflow;
}

export async function createWorkflow(context: TenantContext, input: unknown): Promise<Workflow> {
  if (!input || typeof input !== "object") throw new ApiError("INVALID_INPUT", 400);
  const value = input as Record<string, unknown>;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (name.length < 2 || name.length > 120) throw new ApiError("INVALID_INPUT", 400);
  const definition = typeof value.definition === "object" && value.definition ? value.definition : {};
  if (JSON.stringify(definition).length > 50_000) throw new ApiError("INVALID_INPUT", 400);
  const workflow = await store.insert<Workflow>("workflow", { tenantId: context.tenantId, name, status: "DRAFT", definition, version: 1 });
  await createAuditEvent(context, "workflow.created", `workflow:${workflow.id}`);
  return workflow;
}

export async function listAgents(context: TenantContext): Promise<Agent[]> {
  return store.findMany<Agent>("agent", { tenantId: context.tenantId }, { orderBy: { field: "updatedAt", direction: "desc" }, take: 200 });
}

export async function createAuditEvent(context: TenantContext, action: string, resource: string, metadata?: Record<string, unknown>): Promise<AuditEvent> {
  return store.insert<AuditEvent>("auditEvent", { tenantId: context.tenantId, actorId: context.userId, action, resource, metadata: metadata ?? {} });
}

export async function listAuditEvents(context: TenantContext): Promise<AuditEvent[]> {
  return store.findMany<AuditEvent>("auditEvent", { tenantId: context.tenantId }, { orderBy: { field: "createdAt", direction: "desc" }, take: 200 });
}
