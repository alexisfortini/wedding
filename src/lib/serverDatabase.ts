import "server-only";
import { createClient } from "@supabase/supabase-js";
import adminDefaults from "@config/ui/admin.json";
import { databaseFetch } from "./databaseFetch";

export class ApiError extends Error {
  constructor(message: string, public status = 503) { super(message); }
}

type ConfigRow = { value: any; updated_at: string | null };
type CachedEntry = { row: ConfigRow | null; fetchedAt: number };

const CONFIG_FRESH_TTL_MS = 60_000;
const CONFIG_STALE_ON_ERROR_MS = 15 * 60_000;

let cachedDbClient: ReturnType<typeof createClient<any>> | null = null;
let cachedDbFingerprint = "";
const configCache = new Map<string, CachedEntry>();
const inflightConfigReads = new Map<string, Promise<ConfigRow | null>>();
let cachedFundSummary: { summary: { totalRaised: number; initialRaised: number }; fetchedAt: number } | null = null;

export function serverDatabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("placeholder")) throw new ApiError("The database is temporarily unavailable. Please try again later.");
  const fingerprint = `${url}::${key}`;
  if (!cachedDbClient || cachedDbFingerprint !== fingerprint) {
    cachedDbClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: databaseFetch },
    });
    cachedDbFingerprint = fingerprint;
  }
  return cachedDbClient;
}

export function invalidateConfigCache(keys?: string | string[]) {
  if (!keys) {
    configCache.clear();
    cachedFundSummary = null;
    return;
  }
  const list = Array.isArray(keys) ? keys : [keys];
  for (const k of list) {
    configCache.delete(k);
    if (k === "fund_contributions" || k === "registry") {
      cachedFundSummary = null;
    }
  }
}

export function getCachedFundSummary() {
  if (cachedFundSummary && Date.now() - cachedFundSummary.fetchedAt < CONFIG_FRESH_TTL_MS) {
    return cachedFundSummary.summary;
  }
  return null;
}

export function getStaleFundSummary() {
  if (cachedFundSummary && Date.now() - cachedFundSummary.fetchedAt < CONFIG_STALE_ON_ERROR_MS) {
    return cachedFundSummary.summary;
  }
  return null;
}

export function setCachedFundSummary(summary: { totalRaised: number; initialRaised: number }) {
  cachedFundSummary = { summary, fetchedAt: Date.now() };
}

export type ServerDatabase = ReturnType<typeof serverDatabase>;

export async function readAllRows(db: ServerDatabase, table: string) {
  const rows: any[] = [];
  const orderColumn = table === "site_configs" ? "key" : table === "guest_groups" || table === "guest_events" ? "guest_id" : "id";
  for (let offset = 0; ; offset += 1000) {
    let query = db.from(table).select("*").order(orderColumn);
    if (table === "guest_groups") query = query.order("group_id");
    if (table === "guest_events") query = query.order("event_id");
    const { data, error } = await query.range(offset, offset + 999);
    if (error) throw new ApiError("Unable to read all current database records. Please try again.");
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export async function readConfig(db: ServerDatabase, key: string, options?: { bypassCache?: boolean }): Promise<ConfigRow | null> {
  const bypassCache = Boolean(options?.bypassCache) || key.startsWith("backup_");
  const now = Date.now();
  if (!bypassCache) {
    const cached = configCache.get(key);
    if (cached && now - cached.fetchedAt < CONFIG_FRESH_TTL_MS) {
      return cached.row;
    }
    const inflight = inflightConfigReads.get(key);
    if (inflight) return inflight;
  }

  const readPromise = (async (): Promise<ConfigRow | null> => {
    const { data, error } = await db.from("site_configs").select("value, updated_at").eq("key", key).maybeSingle();
    if (error) {
      if (!bypassCache) {
        const stale = configCache.get(key);
        if (stale && Date.now() - stale.fetchedAt < CONFIG_STALE_ON_ERROR_MS) {
          return stale.row;
        }
      }
      throw new ApiError("Unable to load the current website information. Please try again.");
    }
    const row = data ?? null;
    if (!key.startsWith("backup_")) {
      configCache.set(key, { row, fetchedAt: Date.now() });
    }
    return row;
  })();

  if (bypassCache) return readPromise;
  inflightConfigReads.set(key, readPromise);
  try {
    return await readPromise;
  } finally {
    inflightConfigReads.delete(key);
  }
}

export async function readConfigsBatch(db: ServerDatabase, keys: string[]): Promise<Record<string, ConfigRow | null>> {
  const now = Date.now();
  const result: Record<string, ConfigRow | null> = {};
  const missing: string[] = [];
  for (const key of keys) {
    const cached = !key.startsWith("backup_") ? configCache.get(key) : undefined;
    if (cached && now - cached.fetchedAt < CONFIG_FRESH_TTL_MS) {
      result[key] = cached.row;
    } else {
      missing.push(key);
    }
  }
  if (!missing.length) return result;

  const { data, error } = await db.from("site_configs").select("key, value, updated_at").in("key", missing);
  if (error) {
    const allHaveStale = missing.every(k => {
      const stale = configCache.get(k);
      return Boolean(stale && Date.now() - stale.fetchedAt < CONFIG_STALE_ON_ERROR_MS);
    });
    if (allHaveStale) {
      for (const k of missing) result[k] = configCache.get(k)!.row;
      return result;
    }
    throw new ApiError("Unable to load the current website information. Please try again.");
  }

  const foundMap = new Map<string, ConfigRow>();
  for (const item of data ?? []) {
    foundMap.set(item.key, { value: item.value, updated_at: item.updated_at ?? null });
  }
  const fetchedAt = Date.now();
  for (const key of missing) {
    const row = foundMap.get(key) ?? null;
    result[key] = row;
    if (!key.startsWith("backup_")) {
      configCache.set(key, { row, fetchedAt });
    }
  }
  return result;
}

export async function isAdminRequest(req: Request, db: ServerDatabase) {
  const supplied = req.headers.get("x-admin-passcode");
  const guestId = req.headers.get("x-admin-guest-id");
  if (!supplied && !guestId) return false;
  const row = await readConfig(db, "admin", { bypassCache: true });
  const adminConfig = row ? row.value : adminDefaults;
  const expected = adminConfig?.passcode ?? adminDefaults.passcode;
  if (supplied && typeof expected === "string" && expected.length > 0 && supplied === expected) {
    return true;
  }
  if (guestId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(guestId)) {
    const { data: guest } = await db.from("guests").select("first_name, last_name").eq("id", guestId).maybeSingle();
    const admins = Array.isArray(adminConfig?.admins) ? adminConfig.admins : adminDefaults.admins;
    if (guest && Array.isArray(admins)) {
      const first = (guest.first_name || "").toLowerCase().trim();
      const last = (guest.last_name || "").toLowerCase().trim();
      return admins.some((a: any) =>
        (a.first || "").toLowerCase().trim() === first &&
        (a.last || "").toLowerCase().trim() === last
      );
    }
  }
  return false;
}

export async function requireAdmin(req: Request, db: ServerDatabase) {
  if (!await isAdminRequest(req, db)) throw new ApiError("Please sign in to the admin portal again.", 401);
}

/** Compare the revision so simultaneous guest writes cannot erase each other.
 * Filtering by the entire catalog can exceed the database gateway's URL limit.
 */
export async function updateConfig(db: ServerDatabase, key: string, fallback: any, change: (value: any) => any) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await readConfig(db, key, { bypassCache: true });
    const next = change(row?.value ?? fallback);
    const payload = { key, value: next, updated_at: new Date().toISOString() };
    if (!row) {
      const { error } = await db.from("site_configs").insert(payload);
      if (!error) {
        invalidateConfigCache(key);
        return next;
      }
      if (error.code === "23505") continue;
      throw new ApiError("Your change could not be saved. Please try again.");
    }
    let query = db.from("site_configs").update(payload).eq("key", key);
    query = row.updated_at ? query.eq("updated_at", row.updated_at) : query.is("updated_at", null);
    const { data, error } = await query.select("key");
    if (error) throw new ApiError("Your change could not be saved. Please try again.");
    if (data?.length) {
      invalidateConfigCache(key);
      return next;
    }
  }
  throw new ApiError("Someone updated this at the same time. Please refresh and try again.", 409);
}

export function apiFailure(error: unknown) {
  console.error("Wedding API request failed:", error);
  return Response.json({ success: false, error: error instanceof ApiError ? error.message : "Something went wrong. Please try again." },
    { status: error instanceof ApiError ? error.status : error instanceof SyntaxError ? 400 : 500, headers: { "Cache-Control": "no-store" } });
}
