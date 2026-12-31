import { Router } from "express";
import { query, queryOne } from "../db.js";
import { requireAuth, requireSiteManager } from "../middleware/auth.js";
import { listScopedDocumentExpiries } from "../services/expiryListing.js";

const r = Router();
r.use(requireAuth, requireSiteManager);

r.get("/", async (req, res) => {
  const sm = await queryOne(
    "SELECT id, client_id FROM site_managers WHERE user_id = ?",
    [req.user.id]
  );
  if (!sm) return res.status(400).json({ error: "Site manager profile missing" });
  const horizonDays = Math.min(90, Math.max(1, Number(req.query.days || 30)));
  const rows = await listScopedDocumentExpiries({
    siteManagerId: sm.id,
    horizonDays,
    includeExpiredDays: 15,
  });

  // Current rejected docs — SM must re-upload (vehicle or driver papers).
  const rejectedDocuments = await query(
    `SELECT vd.id, vd.doc_type, vd.rejection_note, vd.original_filename, vd.reviewed_at,
            v.id AS vehicle_id, v.registration_number, v.approval_status
     FROM vehicle_documents vd
     JOIN vehicles v ON v.id = vd.vehicle_id
     WHERE vd.status = 'rejected'
       AND vd.is_current = 1
       AND v.is_active = 1
       AND (
         v.submitted_by_site_manager_id = ?
         OR v.id IN (SELECT vehicle_id FROM vehicle_site_managers WHERE site_manager_id = ?)
       )
     ORDER BY vd.reviewed_at DESC, vd.id DESC
     LIMIT 50`,
    [sm.id, sm.id]
  );

  res.json({
    site_manager_id: sm.id,
    count: rows.length,
    due_soon: rows.filter((x) => x.days_before >= 0 && x.days_before <= 3).length,
    expired: rows.filter((x) => x.days_before < 0).length,
    items: rows,
    rejected_documents: rejectedDocuments,
  });
});

export default r;
