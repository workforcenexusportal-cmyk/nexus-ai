"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api, canWrite, describeError, formatDate, isAdmin, type Role } from "./api";
import { ActionButton, EmptyNote, ErrorNote, inputClass, Panel, Spinner, StatusBadge } from "./ui";

type Agent = { id: string; name: string; status: string; configuration?: { instructions?: string; model?: string } | null };
type Task = { id: string; status: string; input: string; output: string | null; error: string | null; createdAt: string };

function AgentTasks({ agent, role, onChanged }: { agent: Agent; role: Role; onChanged: () => void }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const base = `/api/agents/${encodeURIComponent(agent.id)}/tasks`;

  const load = useCallback(async () => {
    try {
      setTasks(await api<Task[]>(base));
    } catch (loadError) {
      setError(describeError(loadError));
    }
  }, [base]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function run() {
    if (!input.trim()) return;
    setRunning(true);
    setError("");
    try {
      await api<Task>(base, { body: { input } });
      setInput("");
      onChanged();
    } catch (runError) {
      setError(describeError(runError));
    } finally {
      await load();
      setRunning(false);
    }
  }

  return (
    <div className="mt-4 border-t border-nexus-border/50 pt-4">
      {agent.configuration?.instructions && <p className="text-xs leading-relaxed text-nexus-secondary">{agent.configuration.instructions}</p>}
      {canWrite(role) && (
        <div className="mt-3 space-y-3">
          <textarea value={input} onChange={event => setInput(event.target.value)} rows={3} maxLength={20000} placeholder="Describe the task for this agent." className={inputClass} />
          <ActionButton busy={running} onClick={() => void run()}>
            Run task
          </ActionButton>
        </div>
      )}
      <ErrorNote message={error} />
      <h4 className="mt-5 text-xs uppercase tracking-widest text-nexus-secondary">Recent tasks</h4>
      <div className="mt-3 space-y-3">
        {tasks === null ? (
          <Spinner />
        ) : tasks.length === 0 ? (
          <EmptyNote>No tasks yet.</EmptyNote>
        ) : (
          tasks.map(task => (
            <div key={task.id} className="rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-nexus-secondary">{formatDate(task.createdAt)}</span>
                <StatusBadge status={task.status} />
              </div>
              <p className="mt-2 whitespace-pre-wrap">{task.input.length > 300 ? `${task.input.slice(0, 300)}...` : task.input}</p>
              {task.error && <p className="mt-2 text-red-200">{task.error}</p>}
              {task.output && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-xs leading-relaxed text-nexus-secondary">{task.output}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function AgentsPanel({ role, onChanged }: { role: Role; onChanged: () => void }) {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setAgents(await api<Agent[]>("/api/agents"));
    } catch (loadError) {
      setError(describeError(loadError));
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function create() {
    if (name.trim().length < 2 || !instructions.trim()) {
      setError("Give the agent a name and instructions.");
      return;
    }
    setCreating(true);
    setError("");
    try {
      await api<Agent>("/api/agents", { body: { name: name.trim(), instructions: instructions.trim() } });
      setName("");
      setInstructions("");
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
      id="agents"
      title="AI agents"
      description="An agent is a standing set of instructions. Give it a task and it answers through the configured AI provider."
      action={
        <button aria-label="Refresh agents" onClick={() => void load()} className="text-nexus-secondary hover:text-white">
          <RefreshCw className="h-4 w-4" />
        </button>
      }
    >
      {isAdmin(role) && (
        <div className="space-y-3 rounded-xl border border-nexus-border/50 bg-nexus-bg/40 p-4">
          <input value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="New agent name" className={inputClass} />
          <textarea value={instructions} onChange={event => setInstructions(event.target.value)} rows={3} maxLength={4000} placeholder="Instructions: what this agent is responsible for and how it should respond." className={inputClass} />
          <ActionButton busy={creating} onClick={() => void create()}>
            <Plus className="h-4 w-4" />
            Create agent
          </ActionButton>
        </div>
      )}
      <ErrorNote message={error} />
      <div className="mt-5 space-y-3">
        {agents === null ? (
          <Spinner />
        ) : agents.length === 0 ? (
          <EmptyNote>No agents yet.</EmptyNote>
        ) : (
          agents.map(agent => (
            <div key={agent.id} className="rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-medium">{agent.name}</p>
                <ActionButton variant="secondary" onClick={() => setOpenId(openId === agent.id ? null : agent.id)}>
                  {openId === agent.id ? "Close" : "Open"}
                </ActionButton>
              </div>
              {openId === agent.id && <AgentTasks agent={agent} role={role} onChanged={onChanged} />}
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}
