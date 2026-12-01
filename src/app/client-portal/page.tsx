import { BookOpen, Bot, FileText, Gauge, LayoutDashboard, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import PortalClient from "./portal-client";

const nav = [
  { label: "Overview", href: "#overview", icon: LayoutDashboard },
  { label: "Workflows", href: "#workflows", icon: Workflow },
  { label: "AI Agents", href: "#agents", icon: Bot },
  { label: "Knowledge", href: "#knowledge", icon: BookOpen },
  { label: "Usage", href: "#usage", icon: Gauge },
  { label: "Billing", href: "#billing", icon: FileText },
];

export default function ClientPortal() {
  return (
    <div className="min-h-screen bg-nexus-bg text-nexus-text">
      <div className="mx-auto flex max-w-[1440px] gap-6 px-4 py-8 sm:px-6 lg:px-8">
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className="mb-10 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-nexus-accent to-nexus-accent2">
              <Sparkles className="h-4 w-4 text-nexus-bg" />
            </div>
            <span className="font-semibold">
              NEXUS <span className="text-nexus-accent">CONTROL</span>
            </span>
          </div>
          <nav className="space-y-1">
            {nav.map(item => (
              <a key={item.label} href={item.href} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-nexus-secondary hover:bg-white/5 hover:text-white">
                <item.icon className="h-4 w-4" />
                {item.label}
              </a>
            ))}
          </nav>
          <div className="mt-12 rounded-2xl border border-nexus-accent/20 bg-nexus-accent/5 p-4">
            <ShieldCheck className="h-5 w-5 text-nexus-accent2" />
            <p className="mt-3 text-sm font-medium">Your workspace</p>
            <p className="mt-1 text-xs leading-relaxed text-nexus-secondary">You control the workflows, agents, data, and operating policies in this workspace.</p>
          </div>
        </aside>
        <main className="min-w-0 flex-1">
          <div className="mb-8">
            <p className="text-sm text-nexus-secondary">Your control plane</p>
            <h1 className="mt-1 text-3xl font-bold">Build, ship, and operate.</h1>
          </div>
          <PortalClient />
        </main>
      </div>
    </div>
  );
}
