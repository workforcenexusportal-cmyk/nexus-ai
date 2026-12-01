import { randomUUID } from "node:crypto";
import { demoRows } from "@/lib/demo-data";
import { delegate, prismaClient } from "@/lib/prisma";

/**
 * One storage API with two backends: PostgreSQL through Prisma when DATABASE_URL is set,
 * otherwise a process-local in-memory store for development.
 */

export type Model =
  | "tenant"
  | "user"
  | "lead"
  | "workflow"
  | "workflowRun"
  | "agent"
  | "agentTask"
  | "auditEvent"
  | "usageEvent"
  | "document"
  | "documentChunk"
  | "subscription"
  | "webhookEvent";

export type Row = Record<string, unknown>;
export type Where = Record<string, string | number | boolean | null>;
export type ListOptions = {
  orderBy?: { field: string; direction: "asc" | "desc" };
  take?: number;
  since?: { field: string; from: Date };
};

const globalForStore = globalThis as unknown as { nexusMemory?: Map<Model, Row[]> };

function table(model: Model): Row[] {
  if (!globalForStore.nexusMemory) globalForStore.nexusMemory = new Map(demoRows());
  let rows = globalForStore.nexusMemory.get(model);
  if (!rows) {
    rows = [];
    globalForStore.nexusMemory.set(model, rows);
  }
  return rows;
}

function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, value]) => (row[key] ?? null) === value);
}

function toTime(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" || typeof value === "number") return new Date(value).getTime();
  return 0;
}

function compare(left: unknown, right: unknown): number {
  if (left instanceof Date || right instanceof Date) return toTime(left) - toTime(right);
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left ?? "").localeCompare(String(right ?? ""));
}

export async function usingDatabase(): Promise<boolean> {
  return (await prismaClient()) !== null;
}

export async function insert<T>(model: Model, data: Row): Promise<T> {
  const client = await prismaClient();
  if (client) return (await delegate(client, model).create({ data })) as T;
  const now = new Date();
  const row: Row = { id: randomUUID(), createdAt: now, updatedAt: now, ...structuredClone(data) };
  table(model).push(row);
  return structuredClone(row) as unknown as T;
}

/** Inserts unless a row matching `unique` already exists. Returns null for a duplicate. */
export async function insertUnique<T>(model: Model, data: Row, unique: Where): Promise<T | null> {
  const client = await prismaClient();
  if (client) {
    try {
      return (await delegate(client, model).create({ data })) as T;
    } catch (error) {
      // P2002 is Prisma's unique constraint violation.
      if ((error as { code?: string } | null)?.code === "P2002") return null;
      throw error;
    }
  }
  if (table(model).some(row => matches(row, unique))) return null;
  return insert<T>(model, data);
}

export async function findMany<T>(model: Model, where: Where, options: ListOptions = {}): Promise<T[]> {
  const client = await prismaClient();
  if (client) {
    const filter: Row = { ...where };
    if (options.since) filter[options.since.field] = { gte: options.since.from };
    const rows = await delegate(client, model).findMany({
      where: filter,
      orderBy: options.orderBy ? { [options.orderBy.field]: options.orderBy.direction } : undefined,
      take: options.take,
    });
    return rows as T[];
  }
  let rows = table(model).filter(row => matches(row, where));
  if (options.since) {
    const { field, from } = options.since;
    rows = rows.filter(row => toTime(row[field]) >= from.getTime());
  }
  if (options.orderBy) {
    const { field, direction } = options.orderBy;
    rows = [...rows].sort((a, b) => (direction === "asc" ? compare(a[field], b[field]) : compare(b[field], a[field])));
  }
  if (options.take !== undefined) rows = rows.slice(0, options.take);
  return structuredClone(rows) as unknown as T[];
}

export async function findFirst<T>(model: Model, where: Where): Promise<T | null> {
  const rows = await findMany<T>(model, where, { take: 1 });
  return rows[0] ?? null;
}

/**
 * Updates every row matching `where` and returns the first updated row, or null when nothing matched.
 * Including the expected current value of a field in `where` makes this a compare-and-set.
 */
export async function update<T>(model: Model, where: Where, data: Row): Promise<T | null> {
  const client = await prismaClient();
  if (client) {
    const result = await delegate(client, model).updateMany({ where, data });
    if (result.count === 0) return null;
    const reread: Row = { ...where };
    for (const key of Object.keys(where)) if (key in data) reread[key] = data[key];
    return (await delegate(client, model).findFirst({ where: reread })) as T | null;
  }
  const rows = table(model).filter(row => matches(row, where));
  if (rows.length === 0) return null;
  for (const row of rows) Object.assign(row, structuredClone(data), { updatedAt: new Date() });
  return structuredClone(rows[0]) as unknown as T;
}

export async function remove(model: Model, where: Where): Promise<number> {
  const client = await prismaClient();
  if (client) return (await delegate(client, model).deleteMany({ where })).count;
  const rows = table(model);
  let removed = 0;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    if (matches(rows[index], where)) {
      rows.splice(index, 1);
      removed += 1;
    }
  }
  return removed;
}

export async function count(model: Model, where: Where): Promise<number> {
  const client = await prismaClient();
  if (client) return delegate(client, model).count({ where });
  return table(model).filter(row => matches(row, where)).length;
}

/** Resolves a workspace by id or slug, creating it when missing, and returns its id. */
export async function resolveTenantId(idOrSlug: string): Promise<string> {
  const client = await prismaClient();
  if (!client) return idOrSlug;
  const tenants = delegate(client, "tenant");
  const lookup = { where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } };
  const existing = (await tenants.findFirst(lookup)) as { id: string } | null;
  if (existing) return existing.id;
  try {
    const created = (await tenants.create({ data: { id: idOrSlug, name: idOrSlug, slug: idOrSlug } })) as { id: string };
    return created.id;
  } catch (error) {
    // A concurrent request may have created it first.
    const raced = (await tenants.findFirst(lookup)) as { id: string } | null;
    if (raced) return raced.id;
    throw error;
  }
}
