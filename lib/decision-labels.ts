/**
 * lib/decision-labels.ts — how stored panel decisions are shown. The three offered outcomes are
 * Accept / Decline / On hold ("defer" in the DB). Display only; the stored values are unchanged.
 * standby/reserve are no longer offered but can still appear in decision history.
 */
export const OFFERED_DECISIONS = ["accept", "decline", "defer"] as const;

export function decisionLabel(decision: string): string {
  if (decision === "defer") return "On hold";
  return decision.charAt(0).toUpperCase() + decision.slice(1);
}
