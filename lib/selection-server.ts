/** Server helpers shared by the /api/selection routes. */
import { verifySession } from "@/lib/auth";
import { getSql } from "@/lib/db/client";
import { PRACTICE_REFS } from "@/lib/final-selection";

export async function requireLead(req: Request): Promise<{ id: string; name: string } | Response> {
  const token = req.headers.get("cookie")?.match(/fa27_session=([^;]+)/)?.[1];
  const session = token ? await verifySession(token) : null;
  if (!session?.authed || !session.evaluatorId) {
    return Response.json({ error: "Not authenticated", code: "unauthorized" }, { status: 401 });
  }
  const sql = getSql();
  const rows = (await sql`select id, name, role from evaluators where id = ${session.evaluatorId} and active = true`) as any[];
  if (rows.length === 0) return Response.json({ error: "Evaluator not found", code: "not_found" }, { status: 404 });
  if (rows[0].role !== "lead") {
    return Response.json({ error: "Only leads can use the final selection", code: "forbidden" }, { status: 403 });
  }
  return { id: rows[0].id, name: rows[0].name };
}

/** Real, non-withdrawn applications with their latest recorded decision. */
export async function loadSelectionRows(): Promise<any[]> {
  const sql = getSql();
  const apps = (await sql`
    select id, ref_code, status, session_title, q11_theme, q24_region, q25_ethnicity, q26_career_stage,
      q27_under_35, q28_gender, q8_group_setup, q10_delivery_mode, q2_ticket_status, q3_availability,
      calibration_note, selection_status, selection_topic, selection_note, selection_agreed,
      email_drafted_at, email_sent_at
    from applications
    where status <> 'withdrawn'
    order by ref_code
  `) as any[];
  const decisions = (await sql`
    select distinct on (application_id) application_id, decision
    from panel_decisions order by application_id, decided_at desc
  `) as any[];
  const latest = new Map<string, string>(decisions.map((d) => [d.application_id, d.decision]));
  return apps
    .filter((a) => !PRACTICE_REFS.includes(a.ref_code))
    .map((a) => ({ ...a, latestDecision: latest.get(a.id) ?? null }));
}
