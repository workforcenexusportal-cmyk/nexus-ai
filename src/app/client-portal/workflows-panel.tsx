"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api, canWrite, describeError, formatDate, isAdmin, type Role } from "./api";
import { ActionButton, EmptyNote, ErrorNote, inputClass, Panel, Spinner, StatusBadge } from "./ui";

type Workflow = { id: string; name: string; status: string; definition?: { steps?: unknown[] } | null };
type RunStep = { id: string; name: string; type: "ai" | "approval"; status: string; output?: string; error?: string };
type Run = { id: string; status: string; input: string; steps: RunStep[]; error: string | null; createdAt: string };

function RunCard({ run, canDecide, busy, onDecide }: { run: Run; canDecide: boolean; busy: boolean; onDecide: (decision: "approve" | "reject") => void }) {
  return (
    <div className="rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-nexus-secondary">{formatDate(run.createdAt)}</span>
        <StatusBadge status={run.status} />
      </div>
      {run.error && <p className="mt-2 text-sm text-red-200">{run.error}</p>}
      <ol className="mt-3 space-y-2">
        {run.steps.map((step, index) => (
          <li key={step.id} className="text-sm">
            <div className="flex items-center justify-between gap-3">
              <span>
                {index + 1}. {step.name}
              </span>
              <StatusBadge status={step.status} />
            </div>
            {step.output && (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-nexus-accent">Show result</summary>
                <p className="mt-2 whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-xs leading-relaxed text-nexus-secondary">{step.output}</p>
              </details>
            )}
          </li>
        ))}
      </ol>
      {run.status === "waiting_approval" && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {canDecide ? (
            <>
              <ActionButton busy={busy} onClick={() => onDecide("approve")}>
                Approve and continue
              </ActionButton>
              <ActionButton variant="danger" disabled={busy} onClick={() => onDecide("reject")}>
                Reject
              </ActionButton>
            </>
          ) : (
            <EmptyNote>Waiting for an owner or admin to approve.</EmptyNote>
          )}
        </div>
      )}
    </div>
  );
}

function WorkflowRuns({ workflow, role, onChanged }: { workflow: Workflow; role: Role; onChanged: () => void }) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const base = `/api/workflows/${encodeURIComponent(workflow.id)}/runs`;

  const load = useCallback(async () => {
    try {
      setRuns(await api<Run[]>(base));
    } catch (loadError) {
      setError(describeError(loadError));
    }
  }, [base]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function start() {
    setBusy("run");
    setError("");
    try {
      await api<Run>(base, { body: { input } });
      setInput("");
      onChanged();
    } catch (startError) {
      setError(describeError(startError));
    } finally {
      await load();
      setBusy("");
    }
  }

  async function decide(runId: string, decision: "approve" | "reject") {
    setBusy(runId);
    setError("");
    try {
      await api<Run>(`${base}/${encodeURIComponent(runId)}/approval`, { body: { decision } });
    } catch (decideError) {
      setError(describeError(decideError));
    } finally {
      await load();
      setBusy("");
    }
  }

  return (
    <div className="mt-4 border-t border-nexus-border/50 pt-4">
      {canWrite(role) && (
        <div className="space-y-3">
          <textarea value={input} onChange={event => setInput(event.target.value)} rows={4} maxLength={20000} placeholder="Paste the input for this run, for example the text of a purchase order." className={inputClass} />
          <ActionButton busy={busy === "run"} disabled={busy !== ""} onClick={() => void start()}>
            Run workflow
          </ActionButton>
        </div>
      )}
      <ErrorNote message={error} />
      <h4 className="mt-5 text-xs uppercase tracking-widest text-nexus-secondary">Recent runs</h4>
      <div className="mt-3 space-y-3">
        {runs === null ? <Spinner /> : runs.length === 0 ? <EmptyNote>No runs yet.</EmptyNote> : runs.map(run => <RunCard key={run.id} run={run} canDecide={isAdmin(role)} busy={busy === run.id} onDecide={decision => void decide(run.id, decision)} />)}
      </div>
    </div>
  );
}

export default function WorkflowsPanel({ role, onChanged }: { role: Role; onChanged: () => void }) {
  const [workflows, setWorkflows] = useState<Workflow[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [steps, setSteps] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setWorkflows(await api<Workflow[]>("/api/workflows"));
    } catch (loadError) {
      setError(describeError(loadError));
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function create() {
    const lines = steps
      .split("\n")
      .map(line => line.trim())
      .filter(Boolean);
    if (name.trim().length < 2 || lines.length === 0) {
      setError("Give the workflow a name and at least one step.");
      return;
    }
    setCreating(true);
    setError("");
    try {
      await api<Workflow>("/api/workflows", { body: { name: name.trim(), definition: { steps: lines } } });
      setName("");
      setSteps("");
      await load();
      onChanged();
    } catch (createError) {
      setError(describeError(createError));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Panel
      id="workflows"
      title="Workflows"
      description="Each step is an instruction carried out by the AI. A run pauses at approval steps until an owner or admin signs off."
      action={
        <button aria-label="Refresh workflows" onClick={() => void load()} className="text-nexus-secondary hover:text-white">
          <RefreshCw className="h-4 w-4" />
        </button>
      }
    >
      {canWrite(role) && (
        <div className="space-y-3 rounded-xl border border-nexus-border/50 bg-nexus-bg/40 p-4">
          <input value={name} onChange={event => setName(event.target.value)} maxLength={120} placeholder="New workflow name" className={inputClass} />
          <textarea value={steps} onChange={event => setSteps(event.target.value)} rows={4} placeholder={"One step per line, written as an instruction.\nUse a line containing only the word approval to pause for sign-off."} className={inputClass} />
          <ActionButton busy={creating} onClick={() => void create()}>
            <Plus className="h-4 w-4" />
            Create workflow
          </ActionButton>
        </div>
      )}
      <ErrorNote message={error} />
      <div className="mt-5 space-y-3">
        {workflows === null ? (
          <Spinner />
        ) : workflows.length === 0 ? (
          <EmptyNote>No workflows yet.</EmptyNote>
        ) : (
          workflows.map(workflow => (
            <div key={workflow.id} className="rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{workflow.name}</p>
                  <p className="mt-1 text-xs text-nexus-secondary">{workflow.definition?.steps?.length ?? 0} steps</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={workflow.status} />
                  <ActionButton variant="secondary" onClick={() => setOpenId(openId === workflow.id ? null : workflow.id)}>
                    {openId === workflow.id ? "Close" : "Open"}
                  </ActionButton>
                </div>
              </div>
              {openId === workflow.id && <WorkflowRuns workflow={workflow} role={role} onChanged={onChanged} />}
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}
