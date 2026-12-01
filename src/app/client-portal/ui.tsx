"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

export const inputClass = "w-full rounded-xl border border-nexus-border bg-nexus-bg px-3 py-2 text-sm text-white outline-none focus:border-nexus-accent";

export function Panel({ id, title, description, action, children }: { id?: string; title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 rounded-2xl border border-nexus-border/60 bg-nexus-card/70 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="mt-1 text-sm text-nexus-secondary">{description}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function ActionButton({ children, onClick, busy = false, disabled = false, variant = "primary", type = "button" }: { children: ReactNode; onClick?: () => void; busy?: boolean; disabled?: boolean; variant?: "primary" | "secondary" | "danger"; type?: "button" | "submit" }) {
  const variants = {
    primary: "bg-gradient-to-r from-nexus-accent to-nexus-accent2 font-semibold text-nexus-bg hover:opacity-90",
    secondary: "border border-nexus-border bg-nexus-card text-nexus-text hover:border-nexus-accent/40",
    danger: "border border-red-400/30 text-red-200 hover:bg-red-400/10",
  };
  return (
    <button type={type} onClick={onClick} disabled={busy || disabled} className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]}`}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{message}</p>;
}

export function Spinner() {
  return <Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-nexus-accent" />;
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="text-sm text-nexus-secondary">{children}</p>;
}

export function StatusBadge({ status }: { status: string }) {
  const value = status.toLowerCase();
  const tone =
    value === "completed" || value === "active" || value === "indexed"
      ? "border-nexus-accent2/30 text-nexus-accent2"
      : value === "failed" || value === "rejected" || value === "canceled"
        ? "border-red-400/30 text-red-200"
        : value === "waiting_approval" || value === "waiting"
          ? "border-amber-400/30 text-amber-200"
          : "border-nexus-border text-nexus-secondary";
  return <span className={`rounded-full border px-2 py-0.5 text-xs ${tone}`}>{value.replace(/_/g, " ")}</span>;
}
