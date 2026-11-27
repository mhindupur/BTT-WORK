import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

/** Always load fleet-api/.env from this package, regardless of PM2 cwd.
 *  override: true so file values win over a stale PM2/shell DATABASE_URL. */
const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(apiRoot, ".env"), override: true });

export { apiRoot };
