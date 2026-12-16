// Column order and sorting for the Final selection table. "Status" and "Application" stay pinned on the left.
export const COLUMNS = [
  { key: "score", label: "Score" },
  { key: "calibrated", label: "Calibrated" },
  { key: "note", label: "Note" },
  { key: "topic", label: "Topic" },
  { key: "title", label: "Title" },
  { key: "theme", label: "Theme" },
  { key: "careerStage", label: "Career stage" },
  { key: "under35", label: "Under 35" },
  { key: "gender", label: "Gender" },
  { key: "location", label: "Location" },
  { key: "tickets", label: "Tickets" },
  { key: "availability", label: "Availability" },
  { key: "agreed", label: "AB & CB agree" },
  { key: "emailDrafted", label: "Email drafted" },
  { key: "emailSent", label: "Email sent" },
  { key: "decision", label: "Decision" },
] as const;

export type ColumnKey = (typeof COLUMNS)[number]["key"];
export type SortKey = "status" | "ref" | ColumnKey;
export type SortValue = string | number | null;

export const DEFAULT_COLUMNS: ColumnKey[] = COLUMNS.map((c) => c.key);

// Empty values stay at the bottom in both directions.
export function compareValues(a: SortValue, b: SortValue, desc: boolean): number {
  const emptyA = a === null || a === "";
  const emptyB = b === null || b === "";
  if (emptyA || emptyB) return Number(emptyA) - Number(emptyB);
  const diff =
    typeof a === "number" && typeof b === "number"
      ? a - b
      : String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" });
  return desc ? -diff : diff;
}

// Dropping onto a column takes its place: dragged rightwards it lands after it, leftwards before it.
export function moveColumn(columns: ColumnKey[], from: ColumnKey, to: ColumnKey): ColumnKey[] {
  const next = columns.filter((k) => k !== from);
  next.splice(columns.indexOf(to), 0, from);
  return next;
}

// A saved order survives columns being added or removed later.
export function restoreColumns(saved: unknown): ColumnKey[] {
  const known = Array.isArray(saved) ? DEFAULT_COLUMNS.filter((k) => saved.includes(k)) : [];
  if (Array.isArray(saved)) known.sort((a, b) => saved.indexOf(a) - saved.indexOf(b));
  return [...known, ...DEFAULT_COLUMNS.filter((k) => !known.includes(k))];
}
