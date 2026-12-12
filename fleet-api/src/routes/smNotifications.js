import { Router } from "express";
import { queryOne } from "../db.js";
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
  res.json({
    site_manager_id: sm.id,
    count: rows.length,
    due_soon: rows.filter((x) => x.days_before >= 0 && x.days_before <= 3).length,
    expired: rows.filter((x) => x.days_before < 0).length,
    items: rows,
  });
});

export default r;
