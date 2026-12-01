import { DEFAULT_TENANT_ID } from "@/lib/config";
import type { Model, Row } from "@/lib/store";

/** Sample rows for the in-memory store, so the app is usable without a database. */
export function demoRows(): Array<[Model, Row[]]> {
  const now = new Date();
  const base = { tenantId: DEFAULT_TENANT_ID, version: 1, createdAt: now, updatedAt: now };
  return [
    [
      "workflow",
      [
        {
          ...base,
          id: "demo-workflow",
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
      ],
    ],
    [
      "agent",
      [
        {
          ...base,
          id: "agent-procurement",
          name: "Procurement Copilot",
          status: "idle",
          configuration: { instructions: "You support a procurement team. Review purchase requests, compare options and flag risks such as missing approvals or unusual pricing." },
        },
        {
          ...base,
          id: "agent-quality",
          name: "Quality Inspector",
          status: "idle",
          configuration: { instructions: "You support a quality team. Analyse inspection notes and non-conformance reports, identify likely root causes and propose containment actions." },
        },
        {
          ...base,
          id: "agent-maintenance",
          name: "Maintenance Analyst",
          status: "idle",
          configuration: { instructions: "You support a maintenance team. Interpret equipment symptoms and service history, then recommend checks in order of likelihood." },
        },
      ],
    ],
  ];
}
