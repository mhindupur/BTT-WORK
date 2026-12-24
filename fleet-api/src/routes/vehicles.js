import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { resolveUploadRoot } from "../loadEnv.js";
import { query, queryOne, execute } from "../db.js";
import { requireAuth, requireAdmin, requireSiteManager } from "../middleware/auth.js";
import {
  addYearsMinusOneDay,
  normalizeVehicleRegistration,
  rcCoversFitness,
  rcCoversPuc,
} from "../utils/vehicleReg.js";
import { assertVehicleSla, SLA_SELECT } from "../utils/vehicleSla.js";
import { isValidDocType, VEHICLE_DOC_TYPES, DOC_TYPE_VEHICLE_DATE } from "../constants/vehicleDocs.js";
import {
  resolveVehicleType,
  resolveGpsVendor,
  pickVehicleFields,
  vehicleFieldValues,
  VEHICLE_INSERT_COLS,
  persistDriverExtraFields,
} from "../utils/vehiclePayload.js";
import { notifyAdmin } from "../services/notifications.js";

const uploadRoot = resolveUploadRoot();
const vehicleDocDir = path.join(uploadRoot, "vehicles");
fs.mkdirSync(vehicleDocDir, { recursive: true });

/** Express 4: forward async errors to the error middleware (keeps API alive). */
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

const uploadDoc = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, vehicleDocDir),
    filename: (_req, file, cb) => {
      const safe = String(file.originalname || "doc").replace(/[^\w.\-]+/g, "_").slice(0, 80);
      cb(null, `${Date.now()}_${safe}`);
    },
  }),
  limits: { fileSize: 12 * 1024 * 1024 },
});

const VEHICLE_ADMIN_ROW = `SELECT v.*, c.name AS client_name, ${SLA_SELECT}, vt.name AS vehicle_type_name,
  (SELECT GROUP_CONCAT(u.full_name ORDER BY u.full_name SEPARATOR ', ') FROM vehicle_site_managers vsm
    JOIN site_managers sm ON sm.id = vsm.site_manager_id
    JOIN users u ON u.id = sm.user_id WHERE vsm.vehicle_id = v.id) AS site_manager_names,
  (SELECT MIN(vsm2.site_manager_id) FROM vehicle_site_managers vsm2 WHERE vsm2.vehicle_id = v.id) AS site_manager_id,
  (SELECT u2.full_name FROM site_managers sm2 JOIN users u2 ON u2.id = sm2.user_id
    WHERE sm2.id = v.submitted_by_site_manager_id) AS submitted_by_name,
  (SELECT COUNT(*) FROM vehicle_documents vd WHERE vd.vehicle_id = v.id) AS doc_count,
  (SELECT COUNT(*) FROM vehicle_documents vd WHERE vd.vehicle_id = v.id AND vd.status = 'pending') AS pending_doc_count
 FROM vehicles v JOIN clients c ON c.id = v.client_id
 LEFT JOIN vehicle_types vt ON vt.id = v.vehicle_type_id`;

async function listDocs(vehicleId, { history = false } = {}) {
  const currentFilter = history ? "" : "AND vd.is_current = 1";
  const rows = await query(
    `SELECT vd.*, u.full_name AS uploaded_by_name
     FROM vehicle_documents vd
     LEFT JOIN users u ON u.id = vd.uploaded_by_user_id
     WHERE vd.vehicle_id = ?
       ${currentFilter}
     ORDER BY vd.doc_type, vd.is_current DESC, vd.id DESC`,
    [vehicleId]
  );
  if (history) return rows;

  // Driver files uploaded before is_current was set still need to be visible for preview.
  const have = new Set(
    rows.filter((d) => d.file_path).map((d) => String(d.doc_type || "").toUpperCase())
  );
  const missing = ["DL", "POLICE", "DPHOTO", "DAADHAAR"].filter((t) => !have.has(t));
  if (!missing.length) return rows;
  const extra = await query(
    `SELECT vd.*, u.full_name AS uploaded_by_name
     FROM vehicle_documents vd
     LEFT JOIN users u ON u.id = vd.uploaded_by_user_id
     WHERE vd.vehicle_id = ?
       AND vd.doc_type IN (${missing.map(() => "?").join(",")})
       AND vd.file_path IS NOT NULL AND vd.file_path <> ''
     ORDER BY vd.id DESC`,
    [vehicleId, ...missing]
  );
  const seen = new Set();
  for (const d of extra) {
    const t = String(d.doc_type || "").toUpperCase();
    if (seen.has(t)) continue;
    seen.add(t);
    rows.push(d);
  }
  return rows;
}

function todayIsoDate() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function isExpiryStillValid(expiry) {
  if (!expiry) return true;
  return String(expiry).slice(0, 10) > todayIsoDate();
}

/** Keep legacy vehicles.driver_license_path in sync when DL is uploaded as a document. */
async function syncLegacyDriverLicensePath(vehicleId, docType, filePath, originalFilename) {
  if (docType !== "DL") return;
  await execute(
    `UPDATE vehicles SET driver_license_path=?, driver_license_original_filename=? WHERE id=?`,
    [filePath, originalFilename || null, vehicleId]
  );
}

async function assertSmBelongsToClient(siteManagerIds, clientId) {
  for (const smid of siteManagerIds) {
    const sm = await queryOne("SELECT id, client_id FROM site_managers WHERE id = ?", [smid]);
    if (!sm) return { error: "Site manager not found", status: 404 };
    if (Number(sm.client_id) !== Number(clientId)) {
      return { error: "Site manager must belong to the selected client", status: 400 };
    }
  }
  return null;
}

async function smCanAccessVehicle(smId, vehicleId) {
  const v = await queryOne("SELECT * FROM vehicles WHERE id = ?", [vehicleId]);
  if (!v) return { error: "Not found", status: 404 };
  if (Number(v.submitted_by_site_manager_id) === Number(smId)) return { vehicle: v };
  const link = await queryOne(
    "SELECT 1 FROM vehicle_site_managers WHERE vehicle_id = ? AND site_manager_id = ?",
    [vehicleId, smId]
  );
  if (!link) return { error: "Vehicle not assigned to you", status: 403 };
  return { vehicle: v };
}

async function allocateVehicleSerial(clientId) {
  const c = await queryOne("SELECT site_code FROM clients WHERE id = ?", [clientId]);
  // Site codes are 8–10 alphanumeric; serial prefix uses up to 8 chars for stable uniqueness.
  const full = String(c?.site_code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (full.length < 8 || full.length > 10) {
    return {
      error: "Site must have an 8–10 character alphanumeric site code before adding vehicles",
      status: 400,
    };
  }
  const code = full.slice(0, 8);
  const rows = await query("SELECT vehicle_serial FROM vehicles WHERE client_id = ? AND vehicle_serial LIKE ?", [
    clientId,
    `${code}%`,
  ]);
  let maxN = 0;
  const re = new RegExp(`^${code}(\\d+)$`);
  for (const row of rows) {
    const m = String(row.vehicle_serial || "").match(re);
    if (m) maxN = Math.max(maxN, Number(m[1]));
  }
  return { serial: `${code}${String(maxN + 1).padStart(4, "0")}` };
}

const admin = Router();
admin.use(requireAuth, requireAdmin);

admin.get("/", async (req, res) => {
  const status = String(req.query.approval_status || "").trim();
  const clientId =
    req.query.client_id != null && String(req.query.client_id).trim() !== ""
      ? Number(req.query.client_id)
      : null;
  let sql = `${VEHICLE_ADMIN_ROW}`;
  const params = [];
  const where = [];
  if (status) {
    where.push(`v.approval_status = ?`);
    params.push(status);
  }
  if (clientId) {
    where.push(`v.client_id = ?`);
    params.push(clientId);
  }
  if (where.length) sql += ` WHERE ${where.join(" AND ")}`;
  sql += ` ORDER BY v.id DESC`;
  res.json(await query(sql, params));
});

admin.get("/pending-review", async (_req, res) => {
  res.json(
    await query(
      `${VEHICLE_ADMIN_ROW} WHERE v.approval_status = 'pending_review' ORDER BY v.submitted_at DESC, v.id DESC`
    )
  );
});

admin.get("/:id/documents", async (req, res) => {
  const v = await queryOne("SELECT id FROM vehicles WHERE id = ?", [req.params.id]);
  if (!v) return res.status(404).json({ error: "Not found" });
  const history = String(req.query.history || "") === "1" || String(req.query.history || "") === "true";
  res.json(await listDocs(req.params.id, { history }));
});

/** Admin upload / replace a vehicle document (same storage as SM uploads). */
admin.post("/:id/documents", (req, res, next) => {
  uploadDoc.single("file")(req, res, (err) => {
    if (err) {
      console.error("[admin/documents] multer error:", err.message);
      return res.status(400).json({ error: err.message || "File upload failed" });
    }
    next();
  });
}, asyncHandler(async (req, res) => {
  const existing = await queryOne("SELECT * FROM vehicles WHERE id = ?", [req.params.id]);
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (!req.file) return res.status(400).json({ error: "file required" });
  const docType = String(req.body?.doc_type || "").toUpperCase();
  if (!isValidDocType(docType)) {
    return res.status(400).json({ error: `doc_type must be one of: ${VEHICLE_DOC_TYPES.join(", ")}` });
  }
  const expiry = req.body?.expiry_date ? String(req.body.expiry_date).slice(0, 10) : null;
  if (expiry) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
      return res.status(400).json({ error: "Invalid expiry_date" });
    }
    if (expiry <= todayIsoDate()) {
      return res.status(400).json({ error: "Document expiry must be after today" });
    }
  }
  const filePath = `/uploads/vehicles/${req.file.filename}`;
  await execute(
    `UPDATE vehicle_documents SET is_current = 0, superseded_at = NOW()
     WHERE vehicle_id = ? AND doc_type = ? AND is_current = 1`,
    [existing.id, docType]
  );
  const result = await execute(
    `INSERT INTO vehicle_documents
      (vehicle_id, doc_type, file_path, original_filename, expiry_date, status, is_current, uploaded_by_user_id)
     VALUES (?,?,?,?,?,'pending',1,?)`,
    [existing.id, docType, filePath, req.file.originalname || req.file.filename, expiry, req.user.id]
  );
  const vehicleDateCol = DOC_TYPE_VEHICLE_DATE[docType];
  if (vehicleDateCol && expiry) {
    await execute(`UPDATE vehicles SET ${vehicleDateCol} = ? WHERE id = ?`, [expiry, existing.id]);
  }
  await syncLegacyDriverLicensePath(
    existing.id,
    docType,
    filePath,
    req.file.originalname || req.file.filename
  );
  res.status(201).json(await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [result.insertId]));
}));

admin.post("/", asyncHandler(async (req, res) => {
  const { client_id, registration_number, site_manager_id, site_manager_ids } = req.body || {};
  if (!client_id) return res.status(400).json({ error: "client_id required" });
  const cid = Number(client_id);
  if (registration_number == null || String(registration_number).trim() === "") {
    return res.status(400).json({ error: "Vehicle registration is required" });
  }
  const reg = normalizeVehicleRegistration(registration_number);
  if (!reg) {
    return res.status(400).json({
      error: "Invalid vehicle number. Use CAPS without hyphen, e.g. KA01MM1234",
    });
  }
  const dup = await queryOne("SELECT id FROM vehicles WHERE registration_number = ?", [reg]);
  if (dup) return res.status(409).json({ error: "This vehicle number is already registered" });

  let smIds = [];
  if (site_manager_id != null && site_manager_id !== "") smIds = [Number(site_manager_id)];
  else if (Array.isArray(site_manager_ids)) smIds = site_manager_ids.map(Number).filter(Boolean);

  const smErr = await assertSmBelongsToClient(smIds, cid);
  if (smErr) return res.status(smErr.status).json({ error: smErr.error });

  const f = pickVehicleFields(req.body || {});
  const typeRes = await resolveVehicleType(req.body || {}, {});
  if (typeRes.error) return res.status(typeRes.status).json({ error: typeRes.error });
  const gpsRes = await resolveGpsVendor(req.body || {}, {}, f.gps_installed);
  if (gpsRes.error) return res.status(gpsRes.status).json({ error: gpsRes.error });
  f.gps_vendor_id = gpsRes.gps_vendor_id;
  f.gps_vendor = gpsRes.gps_vendor;
  const client = await queryOne("SELECT * FROM clients WHERE id = ?", [cid]);
  if (!client) return res.status(404).json({ error: "Site / client not found" });
  const slaErr = assertVehicleSla(client, f);
  if (slaErr) return res.status(slaErr.status).json({ error: slaErr.error });
  const serialRes = await allocateVehicleSerial(cid);
  if (serialRes.error) return res.status(serialRes.status).json({ error: serialRes.error });
  const result = await execute(
    `INSERT INTO vehicles (
      client_id, registration_number, vehicle_serial, ${VEHICLE_INSERT_COLS},
      is_active, approval_status, notes
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'approved', ?)`,
    [cid, reg, serialRes.serial, ...vehicleFieldValues(f, typeRes), f.is_active, f.notes]
  );
  const vid = result.insertId;
  await persistDriverExtraFields(execute, vid, f);
  for (const smid of smIds) {
    await execute("INSERT IGNORE INTO vehicle_site_managers (vehicle_id, site_manager_id) VALUES (?,?)", [vid, smid]);
  }
  res.status(201).json(await queryOne(`${VEHICLE_ADMIN_ROW} WHERE v.id = ?`, [vid]));
}));

admin.patch("/:id", asyncHandler(async (req, res) => {
  const id = req.params.id;
  const existing = await queryOne("SELECT * FROM vehicles WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "Not found" });

  const body = req.body || {};
  const bodyKeys = Object.keys(body).filter((k) => body[k] !== undefined);
  // Lightweight activate/deactivate — skip full SLA rewrite so over-age fleet can still be toggled.
  if (bodyKeys.length === 1 && bodyKeys[0] === "is_active") {
    const nextActive = body.is_active ? 1 : 0;
    await execute("UPDATE vehicles SET is_active = ? WHERE id = ?", [nextActive, id]);
    return res.json(await queryOne(`${VEHICLE_ADMIN_ROW} WHERE v.id = ?`, [id]));
  }

  let client_id = existing.client_id;
  let registration_number = existing.registration_number;

  if (body.client_id !== undefined && body.client_id !== null && body.client_id !== "") {
    client_id = Number(body.client_id);
  }
  if (body.registration_number !== undefined && body.registration_number !== null && String(body.registration_number).trim() !== "") {
    const reg = normalizeVehicleRegistration(body.registration_number);
    if (!reg) return res.status(400).json({ error: "Invalid vehicle number" });
    registration_number = reg;
  }

  const dup = await queryOne(
    "SELECT id FROM vehicles WHERE registration_number = ? AND id <> ?",
    [registration_number, id]
  );
  if (dup) return res.status(409).json({ error: "This vehicle number is already registered" });

  const f = pickVehicleFields(body, existing);
  const typeRes = await resolveVehicleType(body, existing);
  if (typeRes.error) return res.status(typeRes.status).json({ error: typeRes.error });
  const gpsRes = await resolveGpsVendor(body, existing, f.gps_installed);
  if (gpsRes.error) return res.status(gpsRes.status).json({ error: gpsRes.error });
  f.gps_vendor_id = gpsRes.gps_vendor_id;
  f.gps_vendor = gpsRes.gps_vendor;
  const client = await queryOne("SELECT * FROM clients WHERE id = ?", [client_id]);
  if (!client) return res.status(404).json({ error: "Site / client not found" });
  const slaErr = assertVehicleSla(client, f);
  if (slaErr) return res.status(slaErr.status).json({ error: slaErr.error });
  await execute(
    `UPDATE vehicles SET client_id=?, registration_number=?,
      owner_name=?, owner_phone=?, driver_name=?, driver_phone=?, ownership=?, make_model=?, vehicle_type_id=?, fuel_type=?,
      seating_capacity=?, registration_date=?, registered_date=?, manufacture_year=?, attach_date=?, sub_vendor=?, sub_vendor_phone=?,
      contractual_name=?, contractual_phone=?, account_holder_name=?, account_number=?, account_ifsc=?, account_bank_name=?,
      engine_number=?, chassis_number=?, ac_type=?,
      gps_installed=?, gps_imei=?, gps_vendor=?, gps_vendor_id=?,
      insurance_expiry=?, fitness_expiry=?, puc_expiry=?, tax_expiry=?, permit_expiry=?,
      form_42_47_expiry=?, form_49_expiry=?, is_active=?, notes=? WHERE id=?`,
    [client_id, registration_number, ...vehicleFieldValues(f, typeRes), f.is_active, f.notes, id]
  );
  await persistDriverExtraFields(execute, id, f);

  const assignSm =
    Object.prototype.hasOwnProperty.call(body, "site_manager_id") || Array.isArray(body.site_manager_ids);

  if (assignSm) {
    if (existing.approval_status !== "approved") {
      return res.status(400).json({ error: "Assign site manager only after the vehicle is approved" });
    }
    await execute("DELETE FROM vehicle_site_managers WHERE vehicle_id = ?", [id]);
    let smIds = [];
    if (body.site_manager_id != null && body.site_manager_id !== "") smIds = [Number(body.site_manager_id)];
    else if (Array.isArray(body.site_manager_ids)) smIds = body.site_manager_ids.map(Number).filter(Boolean);
    const smErr = await assertSmBelongsToClient(smIds, client_id);
    if (smErr) return res.status(smErr.status).json({ error: smErr.error });
    for (const smid of smIds) {
      await execute("INSERT INTO vehicle_site_managers (vehicle_id, site_manager_id) VALUES (?,?)", [id, smid]);
    }
  }

  res.json(await queryOne(`${VEHICLE_ADMIN_ROW} WHERE v.id = ?`, [id]));
}));

admin.post("/:id/approve", async (req, res) => {
  const id = req.params.id;
  const existing = await queryOne("SELECT * FROM vehicles WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (!["pending_review", "rejected"].includes(existing.approval_status)) {
    return res.status(400).json({ error: "Vehicle is not awaiting approval" });
  }
  const currentDocs = await listDocs(id);
  if (!currentDocs.length) {
    return res.status(400).json({ error: "No documents uploaded — cannot approve" });
  }
  const today = new Date();
  const regProof = existing.registered_date || existing.registration_date || null;
  const hasRc = currentDocs.some((d) => String(d.doc_type || "").toUpperCase() === "RC");
  // One row per doc_type (listDocs can surface legacy driver rows alongside is_current).
  const byType = new Map();
  for (const d of currentDocs) {
    if (!d?.file_path) continue;
    const dtype = String(d.doc_type || "").toUpperCase();
    if (!dtype) continue;
    const prev = byType.get(dtype);
    if (!prev) {
      byType.set(dtype, d);
      continue;
    }
    const score = Number(d.is_current) === 1 ? 1 : 0;
    const prevScore = Number(prev.is_current) === 1 ? 1 : 0;
    if (score > prevScore || (score === prevScore && Number(d.id) > Number(prev.id))) {
      byType.set(dtype, d);
    }
  }
  // While RC covers FC (≤2y) / PUC (≤1y), those docs are not required for approval.
  // Optional OTHER never blocks vehicle approve.
  const notVerified = [...byType.values()].filter((d) => {
    if (d.status === "approved") return false;
    const dtype = String(d.doc_type || "").toUpperCase();
    if (dtype === "OTHER") return false;
    if (dtype === "FC" && hasRc && rcCoversFitness(regProof, today)) return false;
    if (dtype === "PUC" && hasRc && rcCoversPuc(regProof, today)) return false;
    return true;
  });
  if (notVerified.length) {
    const names = notVerified.map((d) => String(d.doc_type || "").toUpperCase()).join(", ");
    return res.status(400).json({
      error: `Verify OK on every uploaded document before approving (${notVerified.length} still pending or rejected: ${names})`,
    });
  }
  // Backfill auto FC/PUC expiry from Registered Date when RC covers and values are empty.
  const patches = [];
  const patchVals = [];
  if (regProof && hasRc && rcCoversFitness(regProof, today)) {
    const autoFc = addYearsMinusOneDay(regProof, 2);
    if (autoFc && !existing.fitness_expiry) {
      patches.push("fitness_expiry=?");
      patchVals.push(autoFc);
    }
  }
  if (regProof && hasRc && rcCoversPuc(regProof, today)) {
    const autoPuc = addYearsMinusOneDay(regProof, 1);
    if (autoPuc && !existing.puc_expiry) {
      patches.push("puc_expiry=?");
      patchVals.push(autoPuc);
    }
  }
  if (patches.length) {
    await execute(`UPDATE vehicles SET ${patches.join(", ")} WHERE id=?`, [...patchVals, id]);
  }
  await execute(
    `UPDATE vehicles SET approval_status='approved', reviewed_by_user_id=?, reviewed_at=NOW(),
      rejection_note=NULL, is_active=1 WHERE id=?`,
    [req.user.id, id]
  );
  if (existing.submitted_by_site_manager_id) {
    await execute("INSERT IGNORE INTO vehicle_site_managers (vehicle_id, site_manager_id) VALUES (?,?)", [
      id,
      existing.submitted_by_site_manager_id,
    ]);
  }
  res.json(await queryOne(`${VEHICLE_ADMIN_ROW} WHERE v.id = ?`, [id]));
});

admin.post("/:id/reject", async (req, res) => {
  const note = String(req.body?.rejection_note || req.body?.note || "").trim();
  if (!note) return res.status(400).json({ error: "rejection_note required" });
  const existing = await queryOne("SELECT * FROM vehicles WHERE id = ?", [req.params.id]);
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (existing.approval_status !== "pending_review") {
    return res.status(400).json({ error: "Only pending_review vehicles can be rejected" });
  }
  await execute(
    `UPDATE vehicles SET approval_status='rejected', reviewed_by_user_id=?, reviewed_at=NOW(),
      rejection_note=? WHERE id=?`,
    [req.user.id, note, req.params.id]
  );
  res.json(await queryOne(`${VEHICLE_ADMIN_ROW} WHERE v.id = ?`, [req.params.id]));
});

admin.post("/documents/:docId/approve", async (req, res) => {
  const doc = await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [req.params.docId]);
  if (!doc) return res.status(404).json({ error: "Not found" });
  await execute(
    `UPDATE vehicle_documents SET status='approved', rejection_note=NULL,
      reviewed_by_user_id=?, reviewed_at=NOW() WHERE id=?`,
    [req.user.id, doc.id]
  );
  res.json(await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [doc.id]));
});

admin.post("/documents/:docId/reject", async (req, res) => {
  const note = String(req.body?.rejection_note || req.body?.note || "").trim();
  if (!note) return res.status(400).json({ error: "rejection_note required" });
  const doc = await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [req.params.docId]);
  if (!doc) return res.status(404).json({ error: "Not found" });
  await execute(
    `UPDATE vehicle_documents SET status='rejected', rejection_note=?,
      reviewed_by_user_id=?, reviewed_at=NOW() WHERE id=?`,
    [note, req.user.id, doc.id]
  );
  res.json(await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [doc.id]));
});

admin.delete("/:id", async (req, res) => {
  const row = await queryOne("SELECT id, registration_number, is_active FROM vehicles WHERE id = ?", [
    req.params.id,
  ]);
  if (!row) return res.status(404).json({ error: "Not found" });

  const indentUse = await queryOne("SELECT COUNT(*) AS c FROM indents WHERE vehicle_id = ?", [row.id]);
  if (Number(indentUse?.c || 0) > 0) {
    await execute("UPDATE vehicles SET is_active = 0 WHERE id = ?", [row.id]);
    return res.status(200).json({
      soft_disabled: true,
      message: `Vehicle ${row.registration_number} has indent history — deactivated instead of deleted.`,
    });
  }

  try {
    await execute("DELETE FROM vehicles WHERE id = ?", [row.id]);
    return res.status(204).end();
  } catch (e) {
    await execute("UPDATE vehicles SET is_active = 0 WHERE id = ?", [row.id]);
    return res.status(200).json({
      soft_disabled: true,
      message: `Could not hard-delete vehicle ${row.registration_number} — deactivated instead.`,
      error: e.message,
    });
  }
});

const sm = Router();
sm.use(requireAuth, requireSiteManager);

sm.get("/mine", async (req, res) => {
  const smRow = await queryOne("SELECT id, client_id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const forWork = String(req.query.for_work || "") === "1";
  if (forWork) {
    return res.json(
      await query(
        `SELECT v.*, c.name AS client_name, ${SLA_SELECT}
         FROM vehicles v
         JOIN vehicle_site_managers vsm ON vsm.vehicle_id = v.id
         JOIN clients c ON c.id = v.client_id
         WHERE vsm.site_manager_id = ? AND v.approval_status = 'approved' AND v.is_active = 1
         ORDER BY v.registration_number`,
        [smRow.id]
      )
    );
  }
  res.json(
    await query(
      `SELECT v.*, c.name AS client_name, ${SLA_SELECT},
         (SELECT COUNT(*) FROM vehicle_documents vd
           WHERE vd.vehicle_id = v.id AND vd.is_current = 1) AS doc_count,
         (SELECT COUNT(*) FROM vehicle_documents vd
           WHERE vd.vehicle_id = v.id AND vd.is_current = 1 AND vd.status = 'rejected') AS rejected_doc_count
       FROM vehicles v
       JOIN clients c ON c.id = v.client_id
       WHERE v.is_active = 1
         AND (
           v.submitted_by_site_manager_id = ?
           OR v.id IN (SELECT vehicle_id FROM vehicle_site_managers WHERE site_manager_id = ?)
         )
       ORDER BY v.id DESC`,
      [smRow.id, smRow.id]
    )
  );
});

sm.get("/doc-types", (_req, res) => res.json(VEHICLE_DOC_TYPES));

sm.post("/", asyncHandler(async (req, res) => {
  const smRow = await queryOne("SELECT id, client_id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const { registration_number } = req.body || {};
  if (!registration_number || String(registration_number).trim() === "") {
    return res.status(400).json({ error: "Vehicle registration is required" });
  }
  const reg = normalizeVehicleRegistration(registration_number);
  if (!reg) return res.status(400).json({ error: "Invalid vehicle number. Use CAPS without hyphen, e.g. KA01MM1234" });
  const dup = await queryOne("SELECT * FROM vehicles WHERE registration_number = ?", [reg]);
  if (dup) {
    if (!Number(dup.is_active)) {
      const hist = await listDocs(dup.id, { history: true });
      return res.status(409).json({
        error: "This vehicle number exists but is inactive. You can re-register it for review.",
        can_reactivate: true,
        inactive_vehicle_id: dup.id,
        inactive_vehicle: {
          id: dup.id,
          registration_number: dup.registration_number,
          owner_name: dup.owner_name,
          approval_status: dup.approval_status,
        },
        reusable_documents: hist.filter((d) => isExpiryStillValid(d.expiry_date)),
      });
    }
    return res.status(409).json({ error: "This vehicle number is already registered" });
  }

  const f = pickVehicleFields(req.body || {});
  const typeRes = await resolveVehicleType(req.body || {}, {});
  if (typeRes.error) return res.status(typeRes.status).json({ error: typeRes.error });
  const gpsRes = await resolveGpsVendor(req.body || {}, {}, f.gps_installed);
  if (gpsRes.error) return res.status(gpsRes.status).json({ error: gpsRes.error });
  f.gps_vendor_id = gpsRes.gps_vendor_id;
  f.gps_vendor = gpsRes.gps_vendor;
  const client = await queryOne("SELECT * FROM clients WHERE id = ?", [smRow.client_id]);
  const slaErr = assertVehicleSla(client, f);
  if (slaErr) return res.status(slaErr.status).json({ error: slaErr.error });
  const serialRes = await allocateVehicleSerial(smRow.client_id);
  if (serialRes.error) return res.status(serialRes.status).json({ error: serialRes.error });
  const result = await execute(
    `INSERT INTO vehicles (
      client_id, registration_number, vehicle_serial, ${VEHICLE_INSERT_COLS},
      is_active, approval_status, submitted_by_site_manager_id, notes
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'draft',?,?)`,
    [smRow.client_id, reg, serialRes.serial, ...vehicleFieldValues(f, typeRes), smRow.id, f.notes]
  );
  await persistDriverExtraFields(execute, result.insertId, f);
  // Link SM so list/access/work queries that join vehicle_site_managers stay consistent.
  await execute(
    "INSERT IGNORE INTO vehicle_site_managers (vehicle_id, site_manager_id) VALUES (?,?)",
    [result.insertId, smRow.id]
  );
  res.status(201).json(
    await queryOne(
      `SELECT v.*, c.name AS client_name,
         (SELECT COUNT(*) FROM vehicle_documents vd WHERE vd.vehicle_id = v.id AND vd.is_current = 1) AS doc_count
       FROM vehicles v JOIN clients c ON c.id = v.client_id WHERE v.id = ?`,
      [result.insertId]
    )
  );
}));

sm.patch("/:id", asyncHandler(async (req, res) => {
  const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const access = await smCanAccessVehicle(smRow.id, req.params.id);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const existing = access.vehicle;
  if (!["draft", "rejected"].includes(existing.approval_status)) {
    return res.status(400).json({ error: "Only draft or rejected vehicles can be edited by site manager" });
  }
  if (Number(existing.submitted_by_site_manager_id) !== Number(smRow.id)) {
    return res.status(403).json({ error: "You can only edit vehicles you submitted" });
  }

  const body = req.body || {};
  let registration_number = existing.registration_number;
  if (body.registration_number != null && String(body.registration_number).trim() !== "") {
    const reg = normalizeVehicleRegistration(body.registration_number);
    if (!reg) return res.status(400).json({ error: "Invalid vehicle number" });
    registration_number = reg;
  }
  const dup = await queryOne(
    "SELECT id FROM vehicles WHERE registration_number = ? AND id <> ?",
    [registration_number, existing.id]
  );
  if (dup) return res.status(409).json({ error: "This vehicle number is already registered" });

  const f = pickVehicleFields(body, existing);
  const typeRes = await resolveVehicleType(body, existing);
  if (typeRes.error) return res.status(typeRes.status).json({ error: typeRes.error });
  const gpsRes = await resolveGpsVendor(body, existing, f.gps_installed);
  if (gpsRes.error) return res.status(gpsRes.status).json({ error: gpsRes.error });
  f.gps_vendor_id = gpsRes.gps_vendor_id;
  f.gps_vendor = gpsRes.gps_vendor;
  const client = await queryOne("SELECT * FROM clients WHERE id = ?", [existing.client_id]);
  const slaErr = assertVehicleSla(client, f);
  if (slaErr) return res.status(slaErr.status).json({ error: slaErr.error });
  await execute(
    `UPDATE vehicles SET registration_number=?,
      owner_name=?, owner_phone=?, driver_name=?, driver_phone=?, ownership=?, make_model=?, vehicle_type_id=?, fuel_type=?,
      seating_capacity=?, registration_date=?, registered_date=?, manufacture_year=?, attach_date=?, sub_vendor=?, sub_vendor_phone=?,
      contractual_name=?, contractual_phone=?, account_holder_name=?, account_number=?, account_ifsc=?, account_bank_name=?,
      engine_number=?, chassis_number=?, ac_type=?,
      gps_installed=?, gps_imei=?, gps_vendor=?, gps_vendor_id=?,
      insurance_expiry=?, fitness_expiry=?, puc_expiry=?, tax_expiry=?, permit_expiry=?,
      form_42_47_expiry=?, form_49_expiry=?, notes=?,
      approval_status='draft', rejection_note=NULL WHERE id=?`,
    [registration_number, ...vehicleFieldValues(f, typeRes), f.notes, existing.id]
  );
  await persistDriverExtraFields(execute, existing.id, f);
  res.json(
    await queryOne(
      `SELECT v.*, c.name AS client_name FROM vehicles v JOIN clients c ON c.id = v.client_id WHERE v.id = ?`,
      [existing.id]
    )
  );
}));


/** Re-register an inactive vehicle: reactivate, optionally restore valid docs, send through review again. */
sm.post("/:id/reactivate", asyncHandler(async (req, res) => {
  const smRow = await queryOne("SELECT id, client_id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const existing = await queryOne("SELECT * FROM vehicles WHERE id = ?", [req.params.id]);
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (Number(existing.is_active)) {
    return res.status(400).json({ error: "Vehicle is already active" });
  }
  if (Number(existing.client_id) !== Number(smRow.client_id)) {
    return res.status(403).json({ error: "Vehicle belongs to another site" });
  }

  const body = req.body || {};
  const f = pickVehicleFields({ ...existing, ...body }, existing);
  const typeRes = await resolveVehicleType(body, existing);
  if (typeRes.error) return res.status(typeRes.status).json({ error: typeRes.error });
  const gpsRes = await resolveGpsVendor(body, existing, f.gps_installed);
  if (gpsRes.error) return res.status(gpsRes.status).json({ error: gpsRes.error });
  f.gps_vendor_id = gpsRes.gps_vendor_id;
  f.gps_vendor = gpsRes.gps_vendor;

  await execute(
    `UPDATE vehicles SET
      owner_name=?, owner_phone=?, driver_name=?, driver_phone=?, ownership=?, make_model=?, vehicle_type_id=?, fuel_type=?,
      seating_capacity=?, registration_date=?, registered_date=?, manufacture_year=?, attach_date=?, sub_vendor=?, sub_vendor_phone=?,
      contractual_name=?, contractual_phone=?, account_holder_name=?, account_number=?, account_ifsc=?, account_bank_name=?,
      engine_number=?, chassis_number=?, ac_type=?,
      gps_installed=?, gps_imei=?, gps_vendor=?, gps_vendor_id=?,
      insurance_expiry=?, fitness_expiry=?, puc_expiry=?, tax_expiry=?, permit_expiry=?,
      form_42_47_expiry=?, form_49_expiry=?, notes=?,
      is_active=1, approval_status='draft', rejection_note=NULL,
      submitted_by_site_manager_id=?, submitted_at=NULL, reviewed_at=NULL, reviewed_by_user_id=NULL
     WHERE id=?`,
    [...vehicleFieldValues(f, typeRes), f.notes, smRow.id, existing.id]
  );
  await persistDriverExtraFields(execute, existing.id, f);

  const restoreIds = Array.isArray(body.restore_doc_ids)
    ? body.restore_doc_ids.map(Number).filter(Boolean)
    : [];
  if (restoreIds.length) {
    for (const docId of restoreIds) {
      const doc = await queryOne(
        "SELECT * FROM vehicle_documents WHERE id = ? AND vehicle_id = ?",
        [docId, existing.id]
      );
      if (!doc || !isExpiryStillValid(doc.expiry_date)) continue;
      await execute(
        `UPDATE vehicle_documents SET is_current = 0, superseded_at = NOW()
         WHERE vehicle_id = ? AND doc_type = ? AND is_current = 1`,
        [existing.id, doc.doc_type]
      );
      await execute(
        `UPDATE vehicle_documents SET is_current = 1, superseded_at = NULL, status = 'pending',
          rejection_note = NULL, reviewed_at = NULL, reviewed_by_user_id = NULL
         WHERE id = ?`,
        [doc.id]
      );
    }
  } else if (body.restore_valid_docs) {
    const hist = await listDocs(existing.id, { history: true });
    const byType = {};
    for (const d of hist) {
      if (!isExpiryStillValid(d.expiry_date)) continue;
      if (!byType[d.doc_type] || Number(d.id) > Number(byType[d.doc_type].id)) byType[d.doc_type] = d;
    }
    for (const doc of Object.values(byType)) {
      await execute(
        `UPDATE vehicle_documents SET is_current = 0, superseded_at = NOW()
         WHERE vehicle_id = ? AND doc_type = ? AND is_current = 1 AND id <> ?`,
        [existing.id, doc.doc_type, doc.id]
      );
      await execute(
        `UPDATE vehicle_documents SET is_current = 1, superseded_at = NULL, status = 'pending',
          rejection_note = NULL, reviewed_at = NULL, reviewed_by_user_id = NULL
         WHERE id = ?`,
        [doc.id]
      );
    }
  }

  await execute(
    "INSERT IGNORE INTO vehicle_site_managers (vehicle_id, site_manager_id) VALUES (?,?)",
    [existing.id, smRow.id]
  );

  res.json({
    ...(await queryOne(
      `SELECT v.*, c.name AS client_name FROM vehicles v JOIN clients c ON c.id = v.client_id WHERE v.id = ?`,
      [existing.id]
    )),
    documents: await listDocs(existing.id),
    message: "Vehicle re-activated as draft. Review documents and submit for admin approval again.",
  });
}));

sm.get("/:id/documents", async (req, res) => {
  const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const access = await smCanAccessVehicle(smRow.id, req.params.id);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const history = String(req.query.history || "") === "1" || String(req.query.history || "") === "true";
  res.json(await listDocs(req.params.id, { history }));
});

sm.post("/:id/documents", (req, res, next) => {
  uploadDoc.single("file")(req, res, (err) => {
    if (err) {
      console.error("[sm/documents] multer error:", err.message);
      return res.status(400).json({ error: err.message || "File upload failed" });
    }
    next();
  });
}, async (req, res) => {
  try {
    const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
    if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
    const access = await smCanAccessVehicle(smRow.id, req.params.id);
    if (access.error) return res.status(access.status).json({ error: access.error });
    const existing = access.vehicle;
    if (!["draft", "rejected", "pending_review", "approved"].includes(existing.approval_status)) {
      return res.status(400).json({ error: "Cannot upload documents in the current vehicle status" });
    }
    if (!req.file) return res.status(400).json({ error: "file required" });
    const docType = String(req.body?.doc_type || "").toUpperCase();
    if (!isValidDocType(docType)) {
      return res.status(400).json({ error: `doc_type must be one of: ${VEHICLE_DOC_TYPES.join(", ")}` });
    }
    const expiry = req.body?.expiry_date ? String(req.body.expiry_date).slice(0, 10) : null;
    if (expiry) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
        return res.status(400).json({ error: "Invalid expiry_date" });
      }
      const today = new Date();
      const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      if (expiry <= todayIso) {
        return res.status(400).json({ error: "Document expiry must be after today" });
      }
    }
    const filePath = `/uploads/vehicles/${req.file.filename}`;

    // Keep history: mark previous current docs of this type as superseded (do not delete files)
    await execute(
      `UPDATE vehicle_documents SET is_current = 0, superseded_at = NOW()
       WHERE vehicle_id = ? AND doc_type = ? AND is_current = 1`,
      [existing.id, docType]
    );

    const result = await execute(
      `INSERT INTO vehicle_documents
        (vehicle_id, doc_type, file_path, original_filename, expiry_date, status, is_current, uploaded_by_user_id)
       VALUES (?,?,?,?,?,'pending',1,?)`,
      [existing.id, docType, filePath, req.file.originalname || req.file.filename, expiry, req.user.id]
    );

    const vehicleDateCol = DOC_TYPE_VEHICLE_DATE[docType];
    if (vehicleDateCol && expiry) {
      await execute(`UPDATE vehicles SET ${vehicleDateCol} = ? WHERE id = ?`, [expiry, existing.id]);
    }
    await syncLegacyDriverLicensePath(
      existing.id,
      docType,
      filePath,
      req.file.originalname || req.file.filename
    );

    // Keep rejected vehicles rejected until SM explicitly clicks Submit for review.
    // (Previously auto-flipped to draft on upload, which hid the submit step.)
    res.status(201).json(await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [result.insertId]));
  } catch (e) {
    console.error("[sm/documents] save failed:", e.message);
    return res.status(500).json({ error: e.message || "Document save failed" });
  }
});

/** Update document expiry after file is already uploaded. */
sm.patch("/:id/documents/:docId", async (req, res) => {
  const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const access = await smCanAccessVehicle(smRow.id, req.params.id);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const existing = access.vehicle;
  if (!["draft", "rejected", "pending_review"].includes(existing.approval_status)) {
    return res.status(400).json({ error: "Cannot update documents for an approved vehicle here" });
  }
  if (Number(existing.submitted_by_site_manager_id) !== Number(smRow.id)) {
    return res.status(403).json({ error: "You can only manage docs for vehicles you submitted" });
  }
  const doc = await queryOne("SELECT * FROM vehicle_documents WHERE id = ? AND vehicle_id = ?", [
    req.params.docId,
    existing.id,
  ]);
  if (!doc) return res.status(404).json({ error: "Document not found" });

  const expiry = req.body?.expiry_date ? String(req.body.expiry_date).slice(0, 10) : null;
  if (!expiry || !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
    return res.status(400).json({ error: "expiry_date required (YYYY-MM-DD)" });
  }
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  if (expiry <= todayIso) {
    return res.status(400).json({ error: "Document expiry must be after today" });
  }

  await execute("UPDATE vehicle_documents SET expiry_date = ? WHERE id = ?", [expiry, doc.id]);
  const vehicleDateCol = DOC_TYPE_VEHICLE_DATE[doc.doc_type];
  if (vehicleDateCol) {
    await execute(`UPDATE vehicles SET ${vehicleDateCol} = ? WHERE id = ?`, [expiry, existing.id]);
  }
  res.json(await queryOne("SELECT * FROM vehicle_documents WHERE id = ?", [doc.id]));
});

/** Remove a document from a draft/rejected/pending vehicle (site manager who submitted it). */
sm.delete("/:id/documents/:docId", async (req, res) => {
  const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const access = await smCanAccessVehicle(smRow.id, req.params.id);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const existing = access.vehicle;
  if (!["draft", "rejected", "pending_review"].includes(existing.approval_status)) {
    return res.status(400).json({ error: "Cannot remove documents for an approved vehicle here" });
  }
  if (Number(existing.submitted_by_site_manager_id) !== Number(smRow.id)) {
    return res.status(403).json({ error: "You can only manage docs for vehicles you submitted" });
  }
  const doc = await queryOne("SELECT * FROM vehicle_documents WHERE id = ? AND vehicle_id = ?", [
    req.params.docId,
    existing.id,
  ]);
  if (!doc) return res.status(404).json({ error: "Document not found" });
  await execute("DELETE FROM vehicle_documents WHERE id = ?", [doc.id]);
  if (doc.file_path) {
    const abs = path.join(uploadRoot, String(doc.file_path).replace(/^\/uploads\/?/, ""));
    fs.unlink(abs, () => {});
  }
  res.status(204).end();
});

sm.post("/:id/submit", async (req, res) => {
  const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const access = await smCanAccessVehicle(smRow.id, req.params.id);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const existing = access.vehicle;
  if (Number(existing.submitted_by_site_manager_id) !== Number(smRow.id)) {
    return res.status(403).json({ error: "You can only submit vehicles you created" });
  }
  if (!["draft", "rejected", "pending_review"].includes(existing.approval_status)) {
    return res.status(400).json({ error: "Vehicle is already approved or cannot be submitted" });
  }
  const docs = await query(
    "SELECT id, doc_type, expiry_date, status FROM vehicle_documents WHERE vehicle_id = ? AND is_current = 1",
    [existing.id]
  );
  if (!docs.length) {
    return res.status(400).json({ error: "Upload at least one supporting document before submit" });
  }
  const rejectedCurrent = docs.filter((d) => String(d.status || "") === "rejected");
  if (rejectedCurrent.length) {
    return res.status(400).json({
      error: `Re-upload rejected document(s) first: ${rejectedCurrent
        .map((d) => String(d.doc_type || "").toUpperCase())
        .join(", ")}`,
    });
  }
  // pending_review re-submit is only for after SM replaced rejected docs (or refresh notify).
  if (existing.approval_status === "pending_review") {
    const hasPending = docs.some((d) => String(d.status || "") === "pending");
    if (!hasPending) {
      return res.status(400).json({
        error: "Vehicle is already waiting for admin — no new documents to re-submit",
      });
    }
  }
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const regProof = existing.registered_date || existing.registration_date || null;
  const hasRc = docs.some((d) => String(d.doc_type || "").toUpperCase() === "RC");
  const needsExpiryTypes = new Set(["INS", "FC", "PUC", "TAX", "PERMIT"]);
  for (const d of docs) {
    const dtype = String(d.doc_type || "").toUpperCase();
    if (!needsExpiryTypes.has(dtype)) continue;
    // Within RC proof windows, separate FC/PUC files are optional — skip their expiry gate.
    if (dtype === "FC" && hasRc && rcCoversFitness(regProof, today)) continue;
    if (dtype === "PUC" && hasRc && rcCoversPuc(regProof, today)) continue;
    const exp = d.expiry_date ? String(d.expiry_date).slice(0, 10) : "";
    if (!exp || exp <= todayIso) {
      return res.status(400).json({
        error: `${d.doc_type} expiry must be set and after today before submit`,
      });
    }
  }

  // Persist auto FC/PUC expiry from Registered Date when RC covers (read-only on forms).
  const expiryPatches = [];
  const expiryVals = [];
  if (regProof && hasRc && rcCoversFitness(regProof, today)) {
    const autoFc = addYearsMinusOneDay(regProof, 2);
    if (autoFc) {
      expiryPatches.push("fitness_expiry=?");
      expiryVals.push(autoFc);
    }
  }
  if (regProof && hasRc && rcCoversPuc(regProof, today)) {
    const autoPuc = addYearsMinusOneDay(regProof, 1);
    if (autoPuc) {
      expiryPatches.push("puc_expiry=?");
      expiryVals.push(autoPuc);
    }
  }

  await execute(
    `UPDATE vehicles SET approval_status='pending_review', submitted_at=NOW(),
      submitted_by_site_manager_id=?, rejection_note=NULL${
        expiryPatches.length ? `, ${expiryPatches.join(", ")}` : ""
      } WHERE id=?`,
    [smRow.id, ...expiryVals, existing.id]
  );

  const smUser = await queryOne("SELECT full_name FROM users WHERE id = ?", [req.user.id]);
  await notifyAdmin({
    type: "vehicle_submitted",
    title: `Vehicle pending approval: ${existing.registration_number}`,
    body: `${smUser?.full_name || "Site manager"} submitted vehicle ${existing.registration_number} with documents for review.`,
    entityType: "vehicle",
    entityId: existing.id,
  });

  res.json(
    await queryOne(
      `SELECT v.*, c.name AS client_name FROM vehicles v JOIN clients c ON c.id = v.client_id WHERE v.id = ?`,
      [existing.id]
    )
  );
});

sm.get("/:vehicleId/indent-history", async (req, res) => {
  const smRow = await queryOne("SELECT id FROM site_managers WHERE user_id = ?", [req.user.id]);
  if (!smRow) return res.status(400).json({ error: "Site manager profile missing" });
  const access = await queryOne(
    "SELECT 1 FROM vehicle_site_managers WHERE vehicle_id = ? AND site_manager_id = ?",
    [req.params.vehicleId, smRow.id]
  );
  if (!access) return res.status(403).json({ error: "Vehicle not assigned to you" });
  const veh = await queryOne("SELECT approval_status FROM vehicles WHERE id = ?", [req.params.vehicleId]);
  if (!veh || veh.approval_status !== "approved") {
    return res.status(403).json({ error: "Vehicle is not approved for work yet" });
  }
  const rows = await query(
    `SELECT i.id, i.serial_number, i.amount_rs, i.status, i.created_at,
            u.full_name AS issued_by_name
     FROM indents i
     JOIN site_managers sm ON sm.id = i.site_manager_id
     JOIN users u ON u.id = sm.user_id
     WHERE i.vehicle_id = ? AND i.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
     ORDER BY i.created_at DESC`,
    [req.params.vehicleId]
  );
  const sumRow = await queryOne(
    `SELECT COALESCE(SUM(amount_rs),0) AS total_rs, COUNT(*) AS cnt FROM indents
     WHERE vehicle_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) AND status != 'cancelled'`,
    [req.params.vehicleId]
  );
  res.json({ indents: rows, summary: sumRow });
});

export { admin as vehiclesAdmin, sm as vehiclesSm };
