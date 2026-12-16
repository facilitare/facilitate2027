/**
 * One-off import of the selection team's spreadsheet columns (status certainty, topic, note, flags).
 * The input JSON holds application data and lives outside this public repo.
 *
 *   tsx scripts/import_final_selection.ts <file.json>           # dry run, writes nothing
 *   tsx scripts/import_final_selection.ts <file.json> --apply
 *
 * Board statuses are never changed. Values already entered in the app are never overwritten.
 */
import { readFileSync } from "fs";
import { config } from "dotenv";
config({ path: ".env.local" });
import { Client } from "pg";
import { SELECTION_STATUSES, groupOfAppStatus, groupOfSelection, type SelectionStatus } from "../lib/final-selection";

type Item = {
  ref_code: string;
  selection_status: string | null;
  topic: string | null;
  note: string | null;
  agreed: boolean;
  email_drafted: boolean;
  email_sent: boolean;
};

async function run() {
  const [file, flag] = process.argv.slice(2);
  if (!file) throw new Error("usage: tsx scripts/import_final_selection.ts <file.json> [--apply]");
  const apply = flag === "--apply";
  const items = JSON.parse(readFileSync(file, "utf8")) as Item[];

  const client = new Client({ connectionString: process.env.DATABASE_URL!, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query("select ref_code, status, calibration_note from applications");
    const flat = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
    const calibration = new Map<string, string>(rows.map((r) => [r.ref_code, flat(r.calibration_note)]));
    let repeated = 0;
    const board = new Map<string, string>(rows.map((r) => [r.ref_code, r.status]));
    let matched = 0;
    const problems: string[] = [];
    await client.query("begin");
    for (const item of items) {
      const status = board.get(item.ref_code);
      if (!status || status === "withdrawn") {
        problems.push(`${item.ref_code}: ${status ?? "not found"}, skipped`);
        continue;
      }
      let selection = SELECTION_STATUSES.find((s) => s === item.selection_status) ?? null;
      if (selection && groupOfSelection(selection as SelectionStatus) !== groupOfAppStatus(status)) {
        problems.push(`${item.ref_code}: spreadsheet says ${selection}, board says ${status}; status not imported`);
        selection = null;
      }
      matched++;
      // The app already shows the calibration note next to the note field, so do not store it twice.
      let note = item.note;
      if (note && calibration.get(item.ref_code)?.includes(flat(note))) {
        note = null;
        repeated++;
      }
      if (!apply) continue;
      await client.query(
        `update applications set
           selection_status = coalesce(selection_status, $2),
           selection_topic = coalesce(selection_topic, $3),
           selection_note = coalesce(selection_note, $4),
           selection_agreed = selection_agreed or $5,
           email_drafted_at = coalesce(email_drafted_at, case when $6 then now() end),
           email_sent_at = coalesce(email_sent_at, case when $7 then now() end),
           updated_at = now()
         where ref_code = $1`,
        [item.ref_code, selection, item.topic, note, item.agreed, item.email_drafted, item.email_sent],
      );
    }
    await client.query("commit");
    problems.forEach((p) => console.log(p));
    console.log(`${apply ? "Imported" : "Dry run, would import"} ${matched} of ${items.length} applications.`);
    console.log(`${repeated} notes skipped: already in the app as calibration notes.`);
  } finally {
    await client.end(); // an uncommitted transaction is rolled back on disconnect
  }
}

run().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
