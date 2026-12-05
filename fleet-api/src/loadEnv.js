import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

/** Always load fleet-api/.env from this package, regardless of PM2 cwd.
 *  override: true so file values win over a stale PM2/shell DATABASE_URL. */
const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(apiRoot, ".env"), override: true });

/** Resolve UPLOAD_DIR against fleet-api root so PM2 cwd cannot scatter files. */
function resolveUploadRoot() {
  const raw = String(process.env.UPLOAD_DIR || "uploads").trim() || "uploads";
  return path.isAbsolute(raw) ? raw : path.resolve(apiRoot, raw);
}

export { apiRoot, resolveUploadRoot };
