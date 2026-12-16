import { z } from "zod";
import { getSql } from "@/lib/db/client";
import { getClientIpFromRequest } from "@/lib/audit";
import { effectiveSelection, planDecisions } from "@/lib/final-selection";
import { loadSelectionRows, requireLead } from "@/lib/selection-server";

const Body = z.object({
  rationale: z.string().trim().min(10, "Rationale is required (at least 10 characters)"),
  /** Number of decisions the lead saw in the confirmation; guards against stale pages. */
  expected: z.number().int().min(0),
});

/** Turns the selection statuses into recorded panel decisions. Board statuses are not changed. */
export async function POST(req: Request) {
  const lead = await requireLead(req);
  if (lead instanceof Response) return lead;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.errors[0]?.message ?? "Invalid request", code: "bad_request" }, { status: 400 });
  }
  const { rationale, expected } = parsed.data;

  const rows = await loadSelectionRows();
  const plan = planDecisions(
    rows.map((a) => ({
      id: a.id,
      ref_code: a.ref_code,
      selection: effectiveSelection(a.selection_status, a.status),
      latestDecision: a.latestDecision,
    })),
  );
  if (plan.undecided.length > 0) {
    return Response.json({ error: `Still undecided: ${plan.undecided.join(", ")}`, code: "conflict" }, { status: 409 });
  }
  if (plan.toRecord.length !== expected) {
    return Response.json({ error: "The selection changed since you opened it. Reload and try again.", code: "conflict" }, { status: 409 });
  }

  const sql = getSql();
  const ip = getClientIpFromRequest(req);
  if (plan.toRecord.length > 0) {
    await sql.transaction(
      plan.toRecord.flatMap((r) => [
        sql`insert into panel_decisions (application_id, decision, rationale, override_quality_standard, decided_by)
            values (${r.id}, ${r.decision}, ${rationale}, false, ${lead.id})`,
        sql`insert into audit_log (actor_id, actor_name, action, entity, entity_id, payload, ip)
            values (${lead.id}, ${lead.name}, 'application.decision', 'application', ${r.id},
              ${JSON.stringify({ decision: r.decision, rationale, previousDecision: r.previous, ref_code: r.ref_code, source: "final_selection" })}::jsonb, ${ip})`,
      ]),
    );
  }

  return Response.json({ ok: true, recorded: plan.toRecord.length }, { headers: { "Cache-Control": "no-store" } });
}
