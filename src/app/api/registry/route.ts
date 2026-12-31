import defaults from "@config/ui/registry.json";
import { apiFailure, ApiError, invalidateConfigCache, readConfig, serverDatabase, updateConfig } from "@/lib/serverDatabase";
import { publicRegistry } from "@/lib/registry";
import { buildKnownDirectUrlMap, fetchMyRegistryGifts, mergeSyncedRegistry } from "@/lib/myregistrySync";

let inflightSync: Promise<Record<string, unknown> | null> | null = null;

function isRegistryStale(current: Record<string, any>, forceFresh = false): boolean {
  const syncCfg = current.purchase_sync;
  if (current.sync_mode !== "myregistry_auto" || syncCfg?.enabled === false) {
    return false;
  }
  const target = syncCfg?.myregistry_url || syncCfg?.myregistry_id;
  if (!target) return false;
  const intervalMs = forceFresh
    ? 15 * 1000
    : Math.max(5, Number(syncCfg?.interval_minutes) || 15) * 60 * 1000;
  const lastAttemptMs = syncCfg?.last_attempt_at ? Date.parse(syncCfg.last_attempt_at) : 0;
  return !(Number.isFinite(lastAttemptMs) && Date.now() - lastAttemptMs < intervalMs);
}

async function refreshIfStale(
  db: ReturnType<typeof serverDatabase>,
  current: Record<string, any>,
  forceFresh = false
): Promise<Record<string, any>> {
  if (!isRegistryStale(current, forceFresh)) {
    return current;
  }
  const target = current.purchase_sync?.myregistry_url || current.purchase_sync?.myregistry_id;
  if (!target) return current;

  if (!inflightSync) {
    inflightSync = (async () => {
      try {
        const knownUrls = buildKnownDirectUrlMap(current.items);
        const synced = await fetchMyRegistryGifts(target, 7000, knownUrls);
        const updated = await updateConfig(db, "registry", defaults, saved =>
          mergeSyncedRegistry({ ...defaults, ...saved }, synced)
        );
        invalidateConfigCache("registry");
        return updated;
      } catch (err) {
        console.error("Background MyRegistry refresh failed:", err);
        await updateConfig(db, "registry", defaults, saved => ({
          ...defaults,
          ...saved,
          purchase_sync: {
            ...(saved?.purchase_sync || {}),
            status: "error",
            last_attempt_at: new Date().toISOString(),
            last_error: err instanceof Error ? err.message : "Sync failed",
          },
        })).catch(() => {});
        return null;
      } finally {
        inflightSync = null;
      }
    })();
  }

  const updated = await inflightSync;
  return updated || current;
}

export function triggerBackgroundRegistryRefresh(
  db: ReturnType<typeof serverDatabase>,
  current: Record<string, any>
): void {
  if (!isRegistryStale(current, false) || inflightSync) return;
  void refreshIfStale(db, current, false).catch(() => {});
}

export async function GET(req: Request) {
  try {
    const forceFresh = new URL(req.url).searchParams.get("fresh") === "1";
    const db = serverDatabase();
    const row = await readConfig(db, "registry", { bypassCache: forceFresh });
    const current = { ...defaults, ...(row?.value ?? {}) };
    if (forceFresh) {
      const value = await refreshIfStale(db, current, true);
      return Response.json(
        { success: true, value: publicRegistry(value) },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    triggerBackgroundRegistryRefresh(db, current);
    return Response.json(
      { success: true, value: publicRegistry(current) },
      { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=300" } }
    );
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST() {
  return apiFailure(
    new ApiError("Registry gifts are managed in MyRegistry and synced automatically.", 410)
  );
}
