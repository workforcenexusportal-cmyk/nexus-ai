"use client";

import { useEffect, useState } from "react";
import { api, describeError } from "./api";
import { EmptyNote, ErrorNote, Panel, Spinner } from "./ui";

type Totals = { requests: number; inputTokens: number; outputTokens: number; estimatedCost: number };
type Usage = { windowDays: number; truncated: boolean; totals: Totals; byModel: Array<Totals & { model: string }> };

function formatCost(value: number): string {
  return `$${value.toFixed(value < 1 ? 4 : 2)}`;
}

export default function UsagePanel({ refreshKey }: { refreshKey: number }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<Usage>("/api/usage")
      .then(data => {
        if (!cancelled) setUsage(data);
      })
      .catch(loadError => {
        if (!cancelled) setError(describeError(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const stats = usage
    ? [
        { label: "AI requests", value: usage.totals.requests.toLocaleString() },
        { label: "Input tokens", value: usage.totals.inputTokens.toLocaleString() },
        { label: "Output tokens", value: usage.totals.outputTokens.toLocaleString() },
        { label: "Estimated cost", value: formatCost(usage.totals.estimatedCost) },
      ]
    : [];

  return (
    <Panel id="usage" title="AI usage" description={usage ? `Last ${usage.windowDays} days. Cost is an estimate from configured list prices, not your provider invoice.` : undefined}>
      <ErrorNote message={error} />
      {!usage && !error && <Spinner />}
      {usage && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {stats.map(stat => (
              <div key={stat.label} className="rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
                <span className="text-xs text-nexus-secondary">{stat.label}</span>
                <div className="mt-2 text-2xl font-semibold">{stat.value}</div>
              </div>
            ))}
          </div>
          {usage.truncated && <p className="mt-3 text-xs text-amber-200">Only the most recent events are included, so these totals are a lower bound.</p>}
          <div className="mt-5">
            {usage.byModel.length === 0 ? (
              <EmptyNote>No AI requests recorded in this period.</EmptyNote>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-nexus-secondary">
                  <tr>
                    <th className="py-2 font-normal">Model</th>
                    <th className="py-2 text-right font-normal">Requests</th>
                    <th className="py-2 text-right font-normal">Tokens in</th>
                    <th className="py-2 text-right font-normal">Tokens out</th>
                    <th className="py-2 text-right font-normal">Est. cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nexus-border/50">
                  {usage.byModel.map(row => (
                    <tr key={row.model}>
                      <td className="py-2">{row.model}</td>
                      <td className="py-2 text-right">{row.requests.toLocaleString()}</td>
                      <td className="py-2 text-right">{row.inputTokens.toLocaleString()}</td>
                      <td className="py-2 text-right">{row.outputTokens.toLocaleString()}</td>
                      <td className="py-2 text-right">{formatCost(row.estimatedCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
