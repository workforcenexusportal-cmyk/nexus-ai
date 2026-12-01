import NextAuth, { type NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { DEFAULT_TENANT_ID, DEV_OWNER_EMAIL, DEV_OWNER_PASSWORD } from "@/lib/config";
import { verifyPassword } from "@/lib/password";
import { delegate, prismaClient } from "@/lib/prisma";
import { rateLimit } from "@/lib/redis";

type LoginUser = { id: string; email: string; name: string; role: string; tenantId: string; passwordHash: string | null };
type AuthenticatedUser = { id: string; email: string; name: string; tenantId: string; role: string };

async function authenticate(email: string, workspace: string, password: string): Promise<AuthenticatedUser | null> {
  if (!(await rateLimit(`login:${email}`, 10, 300))) return null;
  const client = await prismaClient();
  if (client) {
    const user = (await delegate(client, "user").findFirst({
      where: { email, tenant: { OR: [{ id: workspace }, { slug: workspace }] } },
    })) as LoginUser | null;
    if (!user || !(await verifyPassword(password, user.passwordHash))) return null;
    return { id: user.id, email: user.email, name: user.name, tenantId: user.tenantId, role: user.role.toLowerCase() };
  }
  // Without a database there are no real users; allow one fixed demo owner outside production.
  const isDemoOwner = email === DEV_OWNER_EMAIL && workspace === DEFAULT_TENANT_ID && password === DEV_OWNER_PASSWORD;
  if (process.env.NODE_ENV !== "production" && isDemoOwner) {
    return { id: "demo-owner", email, name: "Workspace Owner", tenantId: DEFAULT_TENANT_ID, role: "owner" };
  }
  return null;
}

/**
 * Sign-in and session checks must use the same secret. Without one, next-auth derives it from the
 * options, which differ between the two, so sessions would never validate. Local development
 * therefore gets a fixed fallback; production must set AUTH_SECRET and fails to sign in without it.
 */
function sessionSecret(): string | undefined {
  const configured = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (configured) return configured;
  return process.env.NODE_ENV === "production" ? undefined : "nexus-local-development-only-secret";
}

export const authOptions: NextAuthOptions = {
  secret: sessionSecret(),
  session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
  providers: [
    Credentials({
      name: "Workspace",
      credentials: {
        email: { label: "Email", type: "email" },
        tenantId: { label: "Workspace ID", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = typeof credentials?.email === "string" ? credentials.email.trim().toLowerCase() : "";
        const workspace = typeof credentials?.tenantId === "string" ? credentials.tenantId.trim() : "";
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !workspace || !password) return null;
        return authenticate(email, workspace, password);
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.tenantId = (user as typeof user & { tenantId?: string }).tenantId;
        token.role = (user as typeof user & { role?: string }).role;
      }
      return token;
    },
    async session({ session, token }) {
      const user = session.user as typeof session.user & { id: string; tenantId?: string; role?: string };
      user.id = token.sub ?? "";
      user.tenantId = token.tenantId as string | undefined;
      user.role = token.role as string | undefined;
      return session;
    },
  },
  pages: { signIn: "/login" },
};

export default NextAuth(authOptions);
