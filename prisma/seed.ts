import { DEFAULT_TENANT_ID, DEV_OWNER_EMAIL, DEV_OWNER_PASSWORD } from "../src/lib/config";
import { hashPassword } from "../src/lib/password";

type PrismaClientLike = {
  tenant: { upsert: (input: unknown) => Promise<{ id: string }> };
  user: { upsert: (input: unknown) => Promise<unknown> };
  workflow: { upsert: (input: unknown) => Promise<unknown> };
  $disconnect: () => Promise<void>;
};
type PrismaConstructor = new () => PrismaClientLike;

function ownerPassword(): string {
  const configured = process.env.SEED_OWNER_PASSWORD;
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("Set SEED_OWNER_PASSWORD before seeding a production database.");
  return DEV_OWNER_PASSWORD;
}

async function main() {
  const prismaModule = await import("@prisma/client");
  const PrismaClient =
    (prismaModule as unknown as { PrismaClient?: PrismaConstructor }).PrismaClient ??
    (prismaModule as unknown as { default?: { PrismaClient?: PrismaConstructor } }).default?.PrismaClient;
  if (!PrismaClient) throw new Error("Prisma client is not generated");
  const prisma = new PrismaClient();
  try {
    const email = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase() || DEV_OWNER_EMAIL;
    const passwordHash = await hashPassword(ownerPassword());
    const tenant = await prisma.tenant.upsert({
      where: { slug: DEFAULT_TENANT_ID },
      update: {},
      create: { id: DEFAULT_TENANT_ID, name: "Nexus Demo Workspace", slug: DEFAULT_TENANT_ID, region: "eu-central" },
    });
    // Re-running the seed resets the owner's password to the configured value.
    await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email } },
      update: { passwordHash },
      create: { tenantId: tenant.id, email, name: "Workspace Owner", role: "OWNER", passwordHash },
    });
    await prisma.workflow.upsert({
      where: { id: "demo-workflow" },
      update: {},
      create: {
        id: "demo-workflow",
        tenantId: tenant.id,
        name: "Purchase order review",
        status: "ACTIVE",
        definition: {
          trigger: "purchase_order.created",
          steps: [
            "Extract the supplier, line items, quantities and totals from the purchase order.",
            "Check the extracted data for missing fields, inconsistent totals and unusual prices. List every issue found.",
            "approval",
            "Write a short approval summary for the procurement record.",
          ],
        },
      },
    });
    console.log(`Seeded workspace "${DEFAULT_TENANT_ID}" with owner ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
