"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { api, describeError, isAdmin, type Role } from "./api";
import { ActionButton, ErrorNote, Panel, Spinner, StatusBadge } from "./ui";

type Plan = { id: string; name: string; price: string; interval: string; features: string[]; checkout: boolean };
type Billing = { subscription: { plan: string; status: string; live: boolean } | null; plans: Plan[] };

export default function BillingPanel({ role }: { role: Role }) {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<Billing>("/api/billing")
      .then(data => {
        if (!cancelled) setBilling(data);
      })
      .catch(loadError => {
        if (!cancelled) setError(describeError(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function subscribe(planId: string) {
    setPending(planId);
    setError("");
    try {
      const { url } = await api<{ url: string }>("/api/billing", { body: { plan: planId } });
      window.location.assign(url);
    } catch (subscribeError) {
      setError(describeError(subscribeError));
      setPending("");
    }
  }

  const current = billing?.subscription ?? null;
  const hasLiveSubscription = current?.live === true;

  return (
    <Panel id="billing" title="Billing" description="Subscriptions are handled by Stripe. Other plans are arranged with our team.">
      <ErrorNote message={error} />
      {!billing && !error && <Spinner />}
      {billing && (
        <>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-nexus-secondary">Current plan:</span>
            {current ? (
              <>
                <span className="font-medium">{billing.plans.find(plan => plan.id === current.plan)?.name ?? current.plan}</span>
                <StatusBadge status={current.status} />
              </>
            ) : (
              <span>No subscription</span>
            )}
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {billing.plans.map(plan => (
              <div key={plan.id} className="flex flex-col rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
                <p className="text-sm font-medium">{plan.name}</p>
                <p className="mt-2 text-xl font-semibold">{plan.price}</p>
                <p className="text-xs text-nexus-secondary">{plan.interval === "month" ? "per month" : plan.interval}</p>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-nexus-secondary">
                  {plan.features.map(feature => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-nexus-accent2" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <div className="mt-4">
                  {plan.checkout && isAdmin(role) ? (
                    <ActionButton busy={pending === plan.id} disabled={pending !== "" || hasLiveSubscription} onClick={() => void subscribe(plan.id)}>
                      {current?.plan === plan.id && hasLiveSubscription ? "Current plan" : "Subscribe"}
                    </ActionButton>
                  ) : (
                    <Link href="/contact" className="text-sm text-nexus-accent hover:underline">
                      Talk to us
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}
