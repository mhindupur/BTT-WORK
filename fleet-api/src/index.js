import { resolveUploadRoot } from "./loadEnv.js";
import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";

import auth from "./routes/auth.js";
import clients from "./routes/clients.js";
import siteManagers from "./routes/siteManagers.js";
import accountManagers from "./routes/accountManagers.js";
import { vehiclesAdmin, vehiclesSm } from "./routes/vehicles.js";
import { indentsAdmin, indentsSm } from "./routes/indents.js";
import fuel from "./routes/fuel.js";
import { paymentsAdmin, paymentsPublic } from "./routes/payments.js";
import dashboard from "./routes/dashboard.js";
import indentBatches from "./routes/indentBatches.js";
import notifications from "./routes/notifications.js";
import vehicleTypes from "./routes/vehicleTypes.js";
import gpsVendors from "./routes/gpsVendors.js";
import smDashboard from "./routes/smDashboard.js";
import amSites from "./routes/amSites.js";
import { driversAdmin, driversSm } from "./routes/drivers.js";
import expiryReminders from "./routes/expiryReminders.js";
import smNotifications from "./routes/smNotifications.js";
import ifsc, { ifscProviderStatus } from "./routes/ifsc.js";
import { startExpiryReminderScheduler } from "./services/expiryReminders.js";
import { ensureVehicleSchema } from "./ensureVehicleSchema.js";
import { ensurePaymentSchema } from "./ensurePaymentSchema.js";
import { ensureClientSchema } from "./ensureClientSchema.js";
import { ensureExpirySchema } from "./ensureExpirySchema.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const uploadRoot = resolveUploadRoot();

for (const sub of ["indents", "fuel", "vehicles", "drivers"]) {
  fs.mkdirSync(path.join(uploadRoot, sub), { recursive: true });
}

app.use(
  cors({
    origin: process.env.PUBLIC_WEB_ORIGIN?.split(",") || true,
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(uploadRoot));

app.get("/api/health", (_req, res) => res.json({ status: "ok", app: "btt-fleet-api" }));

// Auth
app.use("/api/auth", auth);

// Admin / shared masters
app.use("/api/clients", clients);
app.use("/api/site-managers", siteManagers);
app.use("/api/account-managers", accountManagers);
app.use("/api/vehicle-types", vehicleTypes);
app.use("/api/gps-vendors", gpsVendors);
app.use("/api/admin/dashboard", dashboard);
app.use("/api/admin/notifications", notifications);
app.use("/api/admin/expiry-reminders", expiryReminders);
app.use("/api/admin/vehicles", vehiclesAdmin);
app.use("/api/admin/drivers", driversAdmin);
app.use("/api/admin/indents", indentsAdmin);
app.use("/api/admin/indent-batches", indentBatches);
app.use("/api/admin/fuel", fuel);
app.use("/api/admin/payments", paymentsAdmin);

// Site manager
app.use("/api/sm/vehicles", vehiclesSm);
app.use("/api/sm/drivers", driversSm);
app.use("/api/sm/indents", indentsSm);
app.use("/api/sm/dashboard", smDashboard);
app.use("/api/sm/notifications", smNotifications);

// Account manager (read-only sites view)
app.use("/api/am", amSites);

// Shared utilities + public
app.use("/api/ifsc", ifsc);
app.use("/api/public/payments", paymentsPublic);

app.use((err, _req, res, _next) => {
  // Scanner/bots often POST non-JSON with Content-Type: application/json — not an app bug.
  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    console.warn(`[bad-json] ${err.statusCode || 400}: ${String(err.body || err.message).slice(0, 80)}`);
    return res.status(err.statusCode || 400).json({ error: "Invalid JSON body" });
  }
  console.error(err);
  res.status(err.status || err.statusCode || 500).json({ error: err.message || "Server error" });
});

async function boot() {
  try {
    await ensureVehicleSchema();
    await ensurePaymentSchema();
    await ensureClientSchema();
    await ensureExpirySchema();
  } catch (e) {
    console.error("[schema] ensure schema failed:", e.message || e);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`BTT Fleet API http://127.0.0.1:${PORT}`);
    console.log(
      `[cors] PUBLIC_WEB_ORIGIN=${process.env.PUBLIC_WEB_ORIGIN || "(unset → reflect any)"}`
    );
    const ifscStatus = ifscProviderStatus();
    console.log(
      `[ifsc] configured=${ifscStatus.configured} key=${ifscStatus.key_fingerprint} url=${ifscStatus.url}`
    );
    startExpiryReminderScheduler();
  });
}

boot();

process.on("unhandledRejection", (err) => {
  console.error("[unhandledRejection]", err?.message || err);
});
