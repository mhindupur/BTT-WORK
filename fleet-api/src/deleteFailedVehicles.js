/**
 * Delete failed / incomplete vehicles from the SM Add Vehicle upload bug:
 * draft (or rejected) vehicles with ZERO current documents.
 *
 * Vehicles with indent history are skipped (FK RESTRICT).
 *
 * Preview (no deletes):
 *   npm run delete:failed-vehicles
 *
 * Delete for real:
 *   CONFIRM=YES npm run delete:failed-vehicles
 *
 * Options:
 *   --include-rejected   also delete rejected vehicles with 0 current docs
 *   --all-drafts         delete ALL drafts (even if they have docs)
 */
import "./loadEnv.js";
import { query, execute, pool } from "./db.js";

function hasFlag(name) {
  return process.argv.includes(name);
}

async function main() {
  const confirm = String(process.env.CONFIRM || "").trim().toUpperCase() === "YES";
  const includeRejected = hasFlag("--include-rejected");
  const allDrafts = hasFlag("--all-drafts");

  const statuses = allDrafts
    ? ["draft"]
    : includeRejected
      ? ["draft", "rejected"]
      : ["draft"];

  const statusList = statuses.map((s) => `'${s}'`).join(", ");

  const candidates = await query(
    `SELECT v.id, v.registration_number, v.approval_status, v.is_active, v.created_at,
            c.name AS client_name, c.site_code,
            (SELECT COUNT(*) FROM vehicle_documents vd
              WHERE vd.vehicle_id = v.id AND vd.is_current = 1) AS current_docs,
            (SELECT COUNT(*) FROM vehicle_documents vd
              WHERE vd.vehicle_id = v.id) AS all_docs,
            (SELECT COUNT(*) FROM indents i WHERE i.vehicle_id = v.id) AS indent_count
     FROM vehicles v
     JOIN clients c ON c.id = v.client_id
     WHERE v.approval_status IN (${statusList})
       ${allDrafts ? "" : "AND (SELECT COUNT(*) FROM vehicle_documents vd WHERE vd.vehicle_id = v.id AND vd.is_current = 1) = 0"}
     ORDER BY v.id`
  );

  console.log(
    `[delete:failed-vehicles] Found ${candidates.length} candidate(s)` +
      (allDrafts ? " (all drafts)" : " (0 current docs)") +
      ` status=${statuses.join("|")}`
  );

  if (!candidates.length) {
    console.log("[delete:failed-vehicles] Nothing to do.");
    return;
  }

  const deletable = [];
  const skipped = [];
  for (const row of candidates) {
    if (Number(row.indent_count) > 0) {
      skipped.push({ ...row, reason: "has indents" });
      continue;
    }
    deletable.push(row);
  }

  for (const row of candidates) {
    const mark =
      Number(row.indent_count) > 0
        ? "SKIP(indents)"
        : confirm
          ? "DELETE"
          : "WOULD DELETE";
    console.log(
      `  [${mark}] id=${row.id} ${row.registration_number} status=${row.approval_status}` +
        ` docs=${row.current_docs}/${row.all_docs} site=${row.site_code || row.client_name}` +
        ` created=${String(row.created_at).slice(0, 19)}`
    );
  }

  if (skipped.length) {
    console.log(`[delete:failed-vehicles] Skipped ${skipped.length} (indent history).`);
  }

  if (!confirm) {
    console.log(`
Preview only. To delete ${deletable.length} vehicle(s):

  CONFIRM=YES npm run delete:failed-vehicles

Optional flags:
  --include-rejected
  --all-drafts
`);
    return;
  }

  let deleted = 0;
  for (const row of deletable) {
    await execute("DELETE FROM vehicle_site_managers WHERE vehicle_id = ?", [row.id]);
    await execute("DELETE FROM vehicle_documents WHERE vehicle_id = ?", [row.id]);
    await execute("UPDATE drivers SET vehicle_id = NULL WHERE vehicle_id = ?", [row.id]);
    await execute("DELETE FROM vehicles WHERE id = ?", [row.id]);
    deleted += 1;
    console.log(`  deleted id=${row.id} ${row.registration_number}`);
  }

  console.log(`[delete:failed-vehicles] Deleted ${deleted} vehicle(s).`);
}

main()
  .catch((e) => {
    console.error("[delete:failed-vehicles] FAILED:", e.message || e);
    process.exit(1);
  })
  .finally(() => pool.end());
