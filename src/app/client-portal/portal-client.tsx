"use client";

import { useCallback, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import Button from "@/components/shared/Button";
import AgentsPanel from "./agents-panel";
import { api, describeError, isAdmin, type Role, type SessionUser } from "./api";
import BillingPanel from "./billing-panel";
import KnowledgePanel from "./knowledge-panel";
import { ActionButton, ErrorNote, Spinner } from "./ui";
import UsagePanel from "./usage-panel";
import WorkflowsPanel from "./workflows-panel";

type SessionState = { status: "loading" } | { status: "anonymous" } | { status: "ready"; user: SessionUser };
type Workspace = { tenantId: string; role: Role; persistent: boolean; metrics: Record<string, number> };

const ROLES: Role[] = ["owner", "admin", "operator", "viewer"];

const METRICS: Array<{ key: string; label: string }> = [
  { key: "workflows", label: "Workflows" },
  { key: "workflowRuns", label: "Workflow runs" },
  { key: "agents", label: "Agents" },
  { key: "agentTasks", label: "Agent tasks" },
  { key: "documents", label: "Documents" },
  { key: "leads", label: "Leads" },
];

function Overview({ refreshKey }: { refreshKey: number }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<Workspace>("/api/workspaces")
      .then(data => {
        if (!cancelled) setWorkspace(data);
      })
      .catch(loadError => {
        if (!cancelled) setError(describeError(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (error) return <ErrorNote message={error} />;
  if (!workspace) return <Spinner />;
  return (
    <div id="overview" className="scroll-mt-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {METRICS.map(metric => (
          <div key={metric.key} className="rounded-2xl border border-nexus-border/60 bg-nexus-card/70 p-5">
            <span className="text-sm text-nexus-secondary">{metric.label}</span>
            <div className="mt-3 text-3xl font-semibold">{workspace.metrics[metric.key] ?? 0}</div>
          </div>
        ))}
      </div>
      {!workspace.persistent && (
        <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">
          No database is configured, so this workspace is held in memory and resets when the server restarts.
        </p>
      )}
    </div>
  );
}

export default function PortalClient() {
  const [session, setSession] = useState<SessionState>({ status: "loading" });
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey(key => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session")
      .then(response => (response.ok ? response.json() : null))
      .then((payload: { user?: Partial<SessionUser> } | null) => {
        if (cancelled) return;
        const user = payload?.user;
        if (!user?.id || !user.tenantId) {
          setSession({ status: "anonymous" });
          return;
        }
        const role = ROLES.find(candidate => candidate === user.role) ?? "viewer";
        setSession({ status: "ready", user: { id: user.id, tenantId: user.tenantId, role, name: user.name, email: user.email } });
      })
      .catch(() => {
        if (!cancelled) setSession({ status: "anonymous" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (session.status === "loading") return <Spinner />;

  if (session.status === "anonymous") {
    return (
      <div className="rounded-2xl border border-nexus-border/60 bg-nexus-card/70 p-8">
        <ShieldCheck className="h-6 w-6 text-nexus-accent2" />
        <h2 className="mt-4 text-xl font-semibold">Sign in to open your workspace.</h2>
        <p className="mt-2 text-sm text-nexus-secondary">Workflows, agents, documents and usage are only visible to members of a workspace.</p>
        <div className="mt-6">
          <Button href="/login" size="sm" showArrow>
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  const { user } = session;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-nexus-border/60 bg-nexus-card/70 p-4 text-sm sm:flex-row sm:items-center">
        <p className="text-nexus-secondary">
          Signed in as <span className="text-white">{user.email ?? user.name ?? user.id}</span> · workspace <span className="text-white">{user.tenantId}</span> · role <span className="text-white">{user.role}</span>
        </p>
        <ActionButton variant="secondary" onClick={() => void signOut({ callbackUrl: "/login" })}>
          <LockKeyhole className="h-4 w-4" />
          Sign out
        </ActionButton>
      </div>
      <Overview refreshKey={refreshKey} />
      <WorkflowsPanel role={user.role} onChanged={refresh} />
      <AgentsPanel role={user.role} onChanged={refresh} />
      <KnowledgePanel role={user.role} onChanged={refresh} />
      {isAdmin(user.role) && <UsagePanel refreshKey={refreshKey} />}
      <BillingPanel role={user.role} />
    </div>
  );
}
