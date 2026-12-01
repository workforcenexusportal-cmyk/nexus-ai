/** Loosely typed view of a Prisma model delegate, so the app compiles before `prisma generate` has run. */
export type Delegate = {
  findMany: (args?: unknown) => Promise<unknown[]>;
  findFirst: (args?: unknown) => Promise<unknown | null>;
  create: (args: unknown) => Promise<unknown>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
  deleteMany: (args?: unknown) => Promise<{ count: number }>;
  count: (args?: unknown) => Promise<number>;
};

export type PrismaClientLike = { $disconnect: () => Promise<void> };

type PrismaConstructor = new () => PrismaClientLike;

const globalForPrisma = globalThis as unknown as { nexusPrisma?: PrismaClientLike | null };

/** Returns the shared Prisma client, or null when no database is configured or the client is unavailable. */
export async function prismaClient(): Promise<PrismaClientLike | null> {
  if (!process.env.DATABASE_URL) return null;
  if (globalForPrisma.nexusPrisma !== undefined) return globalForPrisma.nexusPrisma;
  try {
    const prismaModule = await import("@prisma/client");
    const PrismaClient =
      (prismaModule as unknown as { PrismaClient?: PrismaConstructor }).PrismaClient ??
      (prismaModule as unknown as { default?: { PrismaClient?: PrismaConstructor } }).default?.PrismaClient;
    if (!PrismaClient) throw new Error("PrismaClient export not found");
    globalForPrisma.nexusPrisma = new PrismaClient();
  } catch (error) {
    console.error("DATABASE_URL is set but the Prisma client could not be created. Falling back to in-memory storage; data will not persist.", error);
    globalForPrisma.nexusPrisma = null;
  }
  return globalForPrisma.nexusPrisma ?? null;
}

export function delegate(client: PrismaClientLike, model: string): Delegate {
  const found = (client as unknown as Record<string, Delegate | undefined>)[model];
  if (!found) throw new Error(`Prisma model "${model}" is not available. Run "npm run db:generate" and apply migrations.`);
  return found;
}
