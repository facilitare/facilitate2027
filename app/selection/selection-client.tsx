"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  SELECTION_LABELS,
  SELECTION_STATUSES,
  groupOfSelection,
  planDecisions,
  type DemographicTable,
  type SelectionStatus,
} from "@/lib/final-selection";
import { decisionLabel } from "@/lib/decision-labels";
import type { BalanceResult } from "@/lib/panel-balance";
import {
  COLUMNS,
  DEFAULT_COLUMNS,
  compareValues,
  moveColumn,
  restoreColumns,
  type ColumnKey,
  type SortKey,
  type SortValue,
} from "@/lib/selection-table";

type Row = {
  id: string;
  ref_code: string;
  title: string | null;
  selection: SelectionStatus;
  topic: string;
  note: string;
  calibrationNote: string | null;
  agreed: boolean;
  emailDrafted: boolean;
  emailSent: boolean;
  latestDecision: string | null;
  theme: string | null;
  region: string | null;
  careerStage: string | null;
  under35: boolean | null;
  gender: string | null;
  tickets: string[] | null;
  availability: string[] | null;
};

type Data = {
  applications: Row[];
  demographics: DemographicTable[];
  balance: Pick<BalanceResult, "total" | "outside" | "youth" | "themes" | "groupSize">;
};

type Score = { normalised: number | null; calibrated: boolean };

const location = (r: Row) => (r.region === "england_wales" ? "England and Wales" : "Outside E&W");
const age = (r: Row) => (r.under35 === null ? "" : r.under35 ? "Yes" : "No");
const list = (v: string[] | null) => (v ?? []).join("; ");

const card: CSSProperties = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: 14 };
const button: CSSProperties = {
  fontSize: 13,
  fontWeight: 500,
  background: "var(--surface)",
  color: "var(--text)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "7px 12px",
  cursor: "pointer",
};
const primary: CSSProperties = { ...button, background: "var(--accent)", color: "var(--accent-text)", borderColor: "var(--accent)" };
const input: CSSProperties = {
  fontSize: 12,
  color: "var(--text)",
  background: "var(--surface-sunk)",
  border: "1px solid var(--border)",
  borderRadius: 6,
  padding: "4px 6px",
};
const th: CSSProperties = {
  position: "sticky",
  top: 0,
  background: "var(--surface-sunk)",
  borderBottom: "1px solid var(--border)",
  padding: "8px 10px",
  textAlign: "left",
  fontSize: 11,
  fontWeight: 600,
  whiteSpace: "nowrap",
  zIndex: 2,
};
const td: CSSProperties = { borderBottom: "1px solid var(--border)", padding: "6px 10px", fontSize: 12, verticalAlign: "top" };

const STATUS_W = 132;
const stickyCell = (left: number, header = false): CSSProperties => ({
  position: "sticky",
  left,
  zIndex: header ? 3 : 1,
  background: header ? "var(--surface-sunk)" : "var(--surface)",
});

const STATUS_ORDER: SelectionStatus[] = ["deffo_accept", "likely_accept", "undecided", "on_hold", "likely_reject", "deffo_reject"];
const COLUMNS_KEY = "fa27.selection.columns";
const yesNo = (v: boolean) => (v ? "Yes" : "No");

function sortValue(key: SortKey, r: Row, score: Score | undefined): SortValue {
  switch (key) {
    case "status": return STATUS_ORDER.indexOf(r.selection);
    case "ref": return r.ref_code;
    case "score": return score?.normalised ?? null;
    case "calibrated": return yesNo(Boolean(score?.calibrated));
    case "under35": return age(r);
    case "location": return location(r);
    case "tickets": return list(r.tickets);
    case "availability": return list(r.availability);
    case "agreed":
    case "emailDrafted":
    case "emailSent": return yesNo(r[key]);
    case "decision": return r.latestDecision ? decisionLabel(r.latestDecision) : null;
    default: return r[key];
  }
}

function csv(rows: Row[], scores: Map<string, Score>): string {
  const quote = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // never let a spreadsheet run free text as a formula
    return `"${s.replace(/"/g, '""')}"`;
  };
  const header = [
    "Status", "Application", "Normalised score", "Calibrated", "Calibration note", "Note", "Topic", "Theme",
    "Career stage", "Under 35", "Gender", "Location", "Tickets", "Availability", "Title", "AB & CB agree",
    "Email drafted", "Email sent", "Latest decision",
  ];
  const lines = rows.map((r) => {
    const s = scores.get(r.id);
    return [
      SELECTION_LABELS[r.selection], r.ref_code, s?.normalised?.toFixed(2), s?.calibrated ? "Yes" : "No",
      r.calibrationNote, r.note, r.topic, r.theme, r.careerStage, age(r), r.gender, location(r), list(r.tickets),
      list(r.availability), r.title, r.agreed ? "Yes" : "No", r.emailDrafted ? "Yes" : "No",
      r.emailSent ? "Yes" : "No", r.latestDecision ? decisionLabel(r.latestDecision) : "",
    ];
  });
  return "﻿" + [header, ...lines].map((l) => l.map(quote).join(",")).join("\r\n");
}

export default function SelectionClient() {
  const [data, setData] = useState<Data | null>(null);
  const [scores, setScores] = useState<Map<string, Score>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<SelectionStatus | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "status", desc: false });
  const [columns, setColumns] = useState<ColumnKey[]>(DEFAULT_COLUMNS);
  const [dragged, setDragged] = useState<ColumnKey | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [rationale, setRationale] = useState("Final selection agreed by the selection panel.");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const seq = ++request.current;
    const res = await fetch("/api/selection", { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (seq !== request.current) return;
    if (!res.ok || !json) setError(json?.error ?? "Could not load the selection");
    else setData(json);
  }, []);

  useEffect(() => {
    load();
    fetch("/api/applications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((json) =>
        setScores(
          new Map(
            json.applications.map((a: any) => [
              a.id,
              { normalised: a.normalised_total, calibrated: a.needsCalibration || a.calibrationReviewed },
            ]),
          ),
        ),
      )
      .catch(() => setError("Could not load the scores"));
  }, [load]);

  useEffect(() => {
    try {
      setColumns(restoreColumns(JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "null")));
    } catch {
      // Storage can be blocked; the default order is fine then.
    }
  }, []);

  function arrange(next: ColumnKey[]) {
    setColumns(next);
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(next));
    } catch {
      // The order still applies until the page is closed.
    }
  }

  // Order is fixed until the sort changes, so a row does not jump away while being edited.
  const loaded = data !== null;
  const scored = scores.size > 0;
  useEffect(() => {
    if (!data) return;
    const value = (r: Row) => sortValue(sort.key, r, scores.get(r.id));
    const rows = [...data.applications].sort(
      (a, b) => compareValues(value(a), value(b), sort.desc) || a.ref_code.localeCompare(b.ref_code),
    );
    setOrder(rows.map((r) => r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, loaded, scored]);

  const rows = useMemo(() => {
    const byId = new Map(data?.applications.map((r) => [r.id, r]) ?? []);
    return order.map((id) => byId.get(id)).filter((r): r is Row => Boolean(r));
  }, [data, order]);

  const plan = useMemo(() => planDecisions(data?.applications ?? []), [data]);

  async function save(row: Row, change: Partial<Row> & { selectionStatus?: SelectionStatus }) {
    const { selectionStatus, ...fields } = change;
    const local = selectionStatus ? { ...fields, selection: selectionStatus } : fields;
    setData((d) => d && { ...d, applications: d.applications.map((r) => (r.id === row.id ? { ...r, ...local } : r)) });
    setError(null);
    setNotice(null);
    const res = await fetch("/api/selection", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationId: row.id, ...(selectionStatus ? { selectionStatus } : {}), ...fields }),
    });
    if (!res.ok) setError(`${row.ref_code} was not saved: ${(await res.json().catch(() => null))?.error ?? res.status}`);
    await load();
  }

  async function record() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/selection/finalise", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rationale, expected: plan.toRecord.length }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok) {
      setNotice(`${json.recorded} decisions recorded.`);
      setConfirming(false);
    } else setError(json?.error ?? "Could not record the decisions");
    await load();
    setBusy(false);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([csv(rows, scores)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "final-selection.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!data) {
    return <p style={{ padding: 24, color: error ? "var(--danger)" : "var(--text-muted)" }}>{error ?? "Loading…"}</p>;
  }

  const count = (s: SelectionStatus) => data.applications.filter((r) => r.selection === s).length;
  const visible = filter ? rows.filter((r) => r.selection === filter) : rows;
  const { balance } = data;
  const decisions = (d: string) => plan.toRecord.filter((r) => r.decision === d).length;
  const changed = plan.toRecord.filter((r) => r.previous !== null).length;
  const balanceItems: Array<[string, string, boolean]> = [
    ["In accept group", String(balance.total), true],
    ["Outside England and Wales", `${Math.round(balance.outside.pct)}% (target ${balance.outside.targetPct}%)`, balance.outside.pass],
    ["Under 35", `${Math.round(balance.youth.pct)}% (target ${balance.youth.targetPct}%)`, balance.youth.pass],
    [`Themes (min ${balance.themes.floorPct}% each)`, balance.themes.byTheme.map((t) => `${t.theme} ${t.count}`).join(" · "), balance.themes.pass],
    ["Small rooms", `${balance.groupSize.smallCount} of ${balance.groupSize.slots}`, balance.groupSize.pass],
  ];

  // A second click on the same column reverses it; scores start from the highest.
  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === "score" }));
  const heading = (key: SortKey, label: string, style: CSSProperties, movable?: ColumnKey) => (
    <th
      key={key}
      tabIndex={0}
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined}
      style={{ ...style, cursor: "pointer", userSelect: "none", opacity: dragged === key ? 0.5 : 1 }}
      onClick={() => sortBy(key)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          sortBy(key);
        }
      }}
      draggable={Boolean(movable)}
      onDragStart={(e) => {
        if (!movable) return;
        e.dataTransfer.setData("text/plain", label);
        e.dataTransfer.effectAllowed = "move";
        setDragged(movable);
      }}
      onDragOver={(e) => movable && dragged && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (movable && dragged && dragged !== movable) arrange(moveColumn(columns, dragged, movable));
        setDragged(null);
      }}
      onDragEnd={() => setDragged(null)}
    >
      {label}
      {sort.key === key && <span aria-hidden="true"> {sort.desc ? "↓" : "↑"}</span>}
    </th>
  );

  return (
    <main style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Final selection</h1>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0" }}>
            Changing a status between accept, on hold and reject also moves the application on Programme balance. Emails use
            the recorded decision. Click a column title to sort; drag it to move the column.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {columns.join() !== DEFAULT_COLUMNS.join() && (
            <button type="button" style={button} onClick={() => arrange(DEFAULT_COLUMNS)}>Reset columns</button>
          )}
          <button type="button" style={button} onClick={download}>Export CSV</button>
          <button type="button" style={primary} onClick={() => setConfirming(true)}>Record decisions</button>
        </div>
      </div>

      {error && <p role="alert" style={{ ...card, background: "var(--danger-soft)", color: "var(--danger)", margin: 0, fontSize: 13 }}>{error}</p>}
      {notice && <p style={{ ...card, background: "var(--accent-soft)", margin: 0, fontSize: 13 }}>{notice}</p>}

      {confirming && (
        <section style={{ ...card, fontSize: 13 }}>
          {plan.undecided.length > 0 ? (
            <p style={{ margin: 0 }}>Decide these first: <strong>{plan.undecided.join(", ")}</strong></p>
          ) : plan.toRecord.length === 0 ? (
            <p style={{ margin: 0 }}>Every application already has a matching decision.</p>
          ) : (
            <>
              <p style={{ margin: "0 0 8px" }}>
                This records <strong>{plan.toRecord.length}</strong> decisions: {decisions("accept")} accept, {decisions("defer")} on
                hold, {decisions("decline")} decline. Replacing an earlier decision: {changed}. Already matching: {plan.unchanged}.
              </p>
              <label style={{ display: "block", fontSize: 12, marginBottom: 4 }} htmlFor="rationale">Rationale saved with each decision</label>
              <textarea id="rationale" rows={2} value={rationale} onChange={(e) => setRationale(e.target.value)} style={{ ...input, width: "100%", maxWidth: 560 }} />
            </>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            {plan.undecided.length === 0 && plan.toRecord.length > 0 && (
              <button type="button" style={primary} disabled={busy || rationale.trim().length < 10} onClick={record}>
                {busy ? "Recording…" : `Record ${plan.toRecord.length} decisions`}
              </button>
            )}
            <button type="button" style={button} onClick={() => setConfirming(false)}>Close</button>
          </div>
        </section>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {SELECTION_STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={filter === s} style={filter === s ? primary : button} onClick={() => setFilter(filter === s ? null : s)}>
            {SELECTION_LABELS[s]} <strong>{count(s)}</strong>
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {balanceItems.map(([label, value, pass]) => (
          <div key={label} style={{ ...card, padding: "8px 12px", background: pass ? "var(--surface)" : "var(--warn-soft)" }}>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{value}</div>
          </div>
        ))}
      </div>

      <div style={{ ...card, padding: 0, overflow: "auto", maxHeight: "70vh" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 0, minWidth: "100%" }}>
          <thead>
            <tr>
              {heading("status", "Status", { ...th, ...stickyCell(0, true), minWidth: STATUS_W })}
              {heading("ref", "Application", { ...th, ...stickyCell(STATUS_W, true) })}
              {columns.map((key) => heading(key, COLUMNS.find((c) => c.key === key)!.label, th, key))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const score = scores.get(r.id);
              const group = groupOfSelection(r.selection);
              const tone = r.selection === "undecided" ? "var(--surface-sunk)" : group === "accept" ? "var(--accent-soft)" : group === "hold" ? "var(--warn-soft)" : "var(--danger-soft)";
              const check = (field: "agreed" | "emailDrafted" | "emailSent", label: string) => (
                <td style={{ ...td, textAlign: "center" }}>
                  <input type="checkbox" aria-label={`${label} ${r.ref_code}`} checked={r[field]} onChange={(e) => save(r, { [field]: e.target.checked })} />
                </td>
              );
              const text = (field: "topic" | "note", width: number, max: number) => (
                <input
                  key={`${r.id}-${r[field]}`}
                  aria-label={`${field} ${r.ref_code}`}
                  defaultValue={r[field]}
                  maxLength={max}
                  title={r[field]}
                  style={{ ...input, width }}
                  onBlur={(e) => e.target.value.trim() !== r[field] && save(r, { [field]: e.target.value.trim() })}
                />
              );
              const cells: Record<ColumnKey, ReactNode> = {
                score: <td style={td}>{score?.normalised?.toFixed(2) ?? "—"}</td>,
                calibrated: <td style={td}>{yesNo(Boolean(score?.calibrated))}</td>,
                note: (
                  <td style={td}>
                    {text("note", 220, 2000)}
                    {r.calibrationNote && (
                      <div style={{ fontSize: 11, color: "var(--text-muted)", maxWidth: 220, marginTop: 3 }}>Calibration: {r.calibrationNote}</div>
                    )}
                  </td>
                ),
                topic: <td style={td}>{text("topic", 110, 200)}</td>,
                title: <td style={{ ...td, minWidth: 220 }}>{r.title}</td>,
                theme: <td style={td}>{r.theme}</td>,
                careerStage: <td style={td}>{r.careerStage}</td>,
                under35: <td style={td}>{age(r)}</td>,
                gender: <td style={td}>{r.gender}</td>,
                location: <td style={{ ...td, whiteSpace: "nowrap" }}>{location(r)}</td>,
                tickets: <td style={{ ...td, minWidth: 130 }}>{list(r.tickets)}</td>,
                availability: <td style={{ ...td, minWidth: 100 }}>{list(r.availability)}</td>,
                agreed: check("agreed", "AB and CB agree"),
                emailDrafted: check("emailDrafted", "Email drafted"),
                emailSent: check("emailSent", "Email sent"),
                decision: <td style={{ ...td, whiteSpace: "nowrap" }}>{r.latestDecision ? decisionLabel(r.latestDecision) : "—"}</td>,
              };
              return (
                <tr key={r.id}>
                  <td style={{ ...td, ...stickyCell(0) }}>
                    <select
                      aria-label={`Status ${r.ref_code}`}
                      value={r.selection}
                      onChange={(e) => save(r, { selectionStatus: e.target.value as SelectionStatus })}
                      style={{ ...input, background: tone, fontWeight: 600, width: STATUS_W - 20 }}
                    >
                      {SELECTION_STATUSES.map((s) => (
                        <option key={s} value={s}>{SELECTION_LABELS[s]}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ ...td, ...stickyCell(STATUS_W), whiteSpace: "nowrap" }}>
                    <a href={`/applications/${r.id}`} style={{ color: "inherit", fontWeight: 600 }}>{r.ref_code}</a>
                  </td>
                  {columns.map((key) => (
                    <Fragment key={key}>{cells[key]}</Fragment>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Demographics: received and accepted</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
          {data.demographics.map((t) => (
            <table key={t.title} style={{ ...card, padding: 8, borderCollapse: "separate", borderSpacing: 0, alignSelf: "start" }}>
              <thead>
                <tr>
                  <th style={{ ...td, textAlign: "left" }}>{t.title}</th>
                  <th style={{ ...td, textAlign: "right" }}>Received</th>
                  <th style={{ ...td, textAlign: "right" }}>Accepted</th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row) => (
                  <tr key={row.value}>
                    <td style={td}>{row.value}</td>
                    <td style={{ ...td, textAlign: "right" }}>{row.received}</td>
                    <td style={{ ...td, textAlign: "right" }}>{row.accepted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </section>
    </main>
  );
}
