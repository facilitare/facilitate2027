import { z } from "zod";
import { getSql } from "@/lib/db/client";
import { writeAudit, getClientIpFromRequest } from "@/lib/audit";
import { computeBalance, DEFAULT_BALANCE_SETTINGS } from "@/lib/panel-balance";
import {
  SELECTION_STATUSES,
  PRACTICE_REFS,
  appStatusFor,
  demographics,
  effectiveSelection,
  groupOfAppStatus,
} from "@/lib/final-selection";
import { loadSelectionRows, requireLead } from "@/lib/selection-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const lead = await requireLead(req);
  if (lead instanceof Response) return lead;

  const rows = await loadSelectionRows();
  const balance = computeBalance(rows.filter((a) => groupOfAppStatus(a.status) === "accept"), DEFAULT_BALANCE_SETTINGS);

  return Response.json(
    {
      applications: rows.map((a) => ({
        id: a.id,
        ref_code: a.ref_code,
        title: a.session_title,
        selection: effectiveSelection(a.selection_status, a.status),
        topic: a.selection_topic ?? "",
        note: a.selection_note ?? "",
        calibrationNote: a.calibration_note,
        agreed: a.selection_agreed,
        emailDrafted: a.email_drafted_at !== null,
        emailSent: a.email_sent_at !== null,
        latestDecision: a.latestDecision,
        theme: a.q11_theme,
        region: a.q24_region,
        careerStage: a.q26_career_stage,
        under35: a.q27_under_35,
        gender: a.q28_gender,
        tickets: a.q2_ticket_status,
        availability: a.q3_availability,
      })),
      // Ethnicity leaves the server only as aggregate counts, never per application.
      demographics: demographics(rows),
      balance: { total: balance.total, outside: balance.outside, youth: balance.youth, themes: balance.themes, groupSize: balance.groupSize },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

const Patch = z.object({
  applicationId: z.string().uuid(),
  selectionStatus: z.enum(SELECTION_STATUSES).optional(),
  topic: z.string().max(200).optional(),
  note: z.string().max(2000).optional(),
  agreed: z.boolean().optional(),
  emailDrafted: z.boolean().optional(),
  emailSent: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const lead = await requireLead(req);
  if (lead instanceof Response) return lead;

  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.errors[0]?.message ?? "Invalid request", code: "bad_request" }, { status: 400 });
  }
  const { applicationId, selectionStatus, topic, note, agreed, emailDrafted, emailSent } = parsed.data;

  const sql = getSql();
  const found = (await sql`select id, ref_code, status from applications where id = ${applicationId}`) as any[];
  if (found.length === 0) return Response.json({ error: "Application not found", code: "not_found" }, { status: 404 });
  const app = found[0];
  if (app.status === "withdrawn" || PRACTICE_REFS.includes(app.ref_code)) {
    return Response.json({ error: "This application is not part of the selection", code: "conflict" }, { status: 409 });
  }
  const newStatus = selectionStatus ? appStatusFor(selectionStatus, app.status) : app.status;

  await sql`
    update applications set
      status = ${newStatus},
      selection_status = case when ${selectionStatus !== undefined}::boolean then ${selectionStatus ?? null}::text else selection_status end,
      selection_topic = case when ${topic !== undefined}::boolean then ${topic?.trim() || null}::text else selection_topic end,
      selection_note = case when ${note !== undefined}::boolean then ${note?.trim() || null}::text else selection_note end,
      selection_agreed = case when ${agreed !== undefined}::boolean then ${agreed ?? false}::boolean else selection_agreed end,
      email_drafted_at = case when ${emailDrafted !== undefined}::boolean
        then (case when ${emailDrafted ?? false}::boolean then coalesce(email_drafted_at, now()) end) else email_drafted_at end,
      email_sent_at = case when ${emailSent !== undefined}::boolean
        then (case when ${emailSent ?? false}::boolean then coalesce(email_sent_at, now()) end) else email_sent_at end,
      updated_at = now()
    where id = ${applicationId}
  `;

  await writeAudit({
    actorId: lead.id,
    actorName: lead.name,
    action: "selection.update",
    entity: "application",
    entityId: applicationId,
    payload: { ...parsed.data, ref_code: app.ref_code, previousStatus: app.status, newStatus },
    ip: getClientIpFromRequest(req),
  });

  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
