/**
 * lib/final-selection.ts — pure logic for the Final selection page.
 * No DB, no React: shared by /api/selection and the client.
 *
 * `applications.status` (the programme balance board) stays the source of truth
 * for accept / on hold / decline. `selection_status` only adds the degree of
 * certainty, so it is ignored whenever it disagrees with the board.
 */

export const SELECTION_STATUSES = [
  "deffo_accept",
  "likely_accept",
  "undecided",
  "on_hold",
  "likely_reject",
  "deffo_reject",
] as const;

export type SelectionStatus = (typeof SELECTION_STATUSES)[number];
export type SelectionGroup = "accept" | "hold" | "reject";
export type SelectionDecision = "accept" | "defer" | "decline";

export const SELECTION_LABELS: Record<SelectionStatus, string> = {
  deffo_accept: "Deffo accept",
  likely_accept: "Likely accept",
  undecided: "Undecided",
  on_hold: "On hold",
  likely_reject: "Likely reject",
  deffo_reject: "Deffo reject",
};

/** Practice applications used for calibrating evaluators — never part of the selection. */
export const PRACTICE_REFS = ["W1-001", "W1-002", "W1-003"];

export function groupOfSelection(s: SelectionStatus): SelectionGroup {
  if (s === "deffo_accept" || s === "likely_accept") return "accept";
  if (s === "likely_reject" || s === "deffo_reject") return "reject";
  return "hold";
}

/** null = the application has not been placed on the board yet. */
export function groupOfAppStatus(status: string): SelectionGroup | null {
  if (status === "accepted" || status === "shortlisted") return "accept";
  if (status === "standby" || status === "deferred") return "hold";
  if (status === "declined") return "reject";
  return null;
}

export function effectiveSelection(stored: string | null, appStatus: string): SelectionStatus {
  const board = groupOfAppStatus(appStatus);
  const known = SELECTION_STATUSES.find((s) => s === stored);
  if (board === null) return "undecided";
  if (known && groupOfSelection(known) === board) return known;
  if (board === "accept") return "likely_accept";
  if (board === "reject") return "likely_reject";
  return "on_hold";
}

/** Board status after the lead picks a selection status. */
export function appStatusFor(selection: SelectionStatus, current: string): string {
  const group = groupOfSelection(selection);
  if (groupOfAppStatus(current) === group) return current;
  if (group === "accept") return "accepted";
  if (group === "reject") return "declined";
  return "standby";
}

export function decisionFor(selection: SelectionStatus): SelectionDecision {
  const group = groupOfSelection(selection);
  return group === "accept" ? "accept" : group === "reject" ? "decline" : "defer";
}

export type DecisionPlan = {
  /** Ref codes that block recording: nobody has decided yet. */
  undecided: string[];
  toRecord: Array<{ id: string; ref_code: string; decision: SelectionDecision; previous: string | null }>;
  unchanged: number;
};

export function planDecisions(
  apps: Array<{ id: string; ref_code: string; selection: SelectionStatus; latestDecision: string | null }>,
): DecisionPlan {
  const plan: DecisionPlan = { undecided: [], toRecord: [], unchanged: 0 };
  for (const a of apps) {
    if (a.selection === "undecided") {
      plan.undecided.push(a.ref_code);
      continue;
    }
    const decision = decisionFor(a.selection);
    if (a.latestDecision === decision) plan.unchanged++;
    else plan.toRecord.push({ id: a.id, ref_code: a.ref_code, decision, previous: a.latestDecision });
  }
  return plan;
}

/** Groups the declared answer without reinterpreting free-text self-descriptions. */
export function ethnicityGroup(raw: string | null): string {
  const value = (raw ?? "").trim();
  if (!value) return "Not stated";
  const lower = value.toLowerCase();
  const parts = lower.split(";").map((p) => p.trim());
  if (parts.some((p) => p.startsWith("mixed"))) return "Mixed";
  if (parts[0] === "prefer not to say") return "Prefer not to say";
  if (parts[0] === "white") return "White";
  if (parts[0] === "asian") return "Asian";
  if (parts[0] === "black") return "Black";
  return "Other / self-described";
}

export type DemographicSource = {
  status: string;
  q11_theme: string | null;
  q24_region: string | null;
  q25_ethnicity: string | null;
  q26_career_stage: string | null;
  q27_under_35: boolean | null;
  q28_gender: string | null;
};

export type DemographicTable = {
  title: string;
  rows: Array<{ value: string; received: number; accepted: number }>;
};

const DIMENSIONS: Array<[string, (a: DemographicSource) => string]> = [
  ["Gender", (a) => a.q28_gender?.trim() || "Not stated"],
  ["Ethnicity", (a) => ethnicityGroup(a.q25_ethnicity)],
  ["Career stage", (a) => a.q26_career_stage?.trim() || "Not stated"],
  ["Location", (a) => (a.q24_region === "england_wales" ? "England and Wales" : "Outside England and Wales")],
  ["Age", (a) => (a.q27_under_35 === null ? "Not stated" : a.q27_under_35 ? "Under 35" : "35 or over")],
  ["Theme", (a) => a.q11_theme?.trim() || "Not stated"],
];

/** Aggregates only: applications received versus those in the accept group. */
export function demographics(apps: DemographicSource[]): DemographicTable[] {
  return DIMENSIONS.map(([title, pick]) => {
    const counts = new Map<string, { received: number; accepted: number }>();
    for (const a of apps) {
      const value = pick(a);
      const c = counts.get(value) ?? { received: 0, accepted: 0 };
      c.received++;
      if (groupOfAppStatus(a.status) === "accept") c.accepted++;
      counts.set(value, c);
    }
    const rows = Array.from(counts, ([value, c]) => ({ value, ...c })).sort(
      (x, y) => y.received - x.received || x.value.localeCompare(y.value),
    );
    return { title, rows };
  });
}
