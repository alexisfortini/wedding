import { z } from "zod";
import defaults from "@config/ui/registry.json";
import { apiFailure, ApiError, isAdminRequest, readConfig, requireAdmin, serverDatabase, updateConfig } from "@/lib/serverDatabase";
import { buildKnownDirectUrlMap, extractMyRegistryId, fetchMyRegistryGifts, mergeSyncedRegistry } from "@/lib/myregistrySync";

const configureSchema = z.object({
  action: z.literal("configure"),
  registryUrl: z.string().trim().min(1).max(500),
  enabled: z.boolean().default(true),
  intervalMinutes: z.number().int().min(5).max(1440).default(15),
});

export async function GET(req: Request) {
  try {
    const db = serverDatabase();
    await requireAdmin(req, db);
    const row = await readConfig(db, "registry");
    const value = { ...defaults, ...(row?.value ?? {}) };
    return Response.json(
      {
        success: true,
        value,
        mode: value.sync_mode || "myregistry_auto",
        automaticSync: value.purchase_sync?.enabled !== false,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(req: Request) {
  try {
    const db = serverDatabase();
    const cronSecret = req.headers.get("x-sync-secret");
    const isCronAuthorized = Boolean(process.env.EXPORT_SECRET_KEY && cronSecret && cronSecret === process.env.EXPORT_SECRET_KEY);
    const isAdmin = await isAdminRequest(req, db);
    if (!isAdmin && !isCronAuthorized) {
      throw new ApiError("Please sign in to the admin portal again.", 401);
    }

    const body = await req.json().catch(() => ({}));

    if (body?.action === "configure") {
      if (!isAdmin) throw new ApiError("Admin access required to change sync settings.", 401);
      const parsed = configureSchema.safeParse(body);
      if (!parsed.success) {
        throw new ApiError("Please enter a valid MyRegistry URL or registry ID and sync interval.", 400);
      }
      const registryId = extractMyRegistryId(parsed.data.registryUrl);
      if (!registryId) {
        throw new ApiError("Could not find a valid MyRegistry numeric ID in that URL.", 400);
      }
      const cleanUrl = parsed.data.registryUrl.startsWith("http")
        ? parsed.data.registryUrl
        : `https://www.myregistry.com/wedding-registry/registry/${registryId}/giftlist`;

      const next = await updateConfig(db, "registry", defaults, saved => {
        const config = { ...defaults, ...saved };
        return {
          ...config,
          sync_mode: "myregistry_auto",
          purchase_sync: {
            ...(config.purchase_sync || {}),
            enabled: parsed.data.enabled,
            myregistry_id: registryId,
            myregistry_url: cleanUrl,
            interval_minutes: parsed.data.intervalMinutes,
          },
        };
      });

      return Response.json(
        { success: true, value: next },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const row = await readConfig(db, "registry");
    const current = { ...defaults, ...(row?.value ?? {}) };
    const targetUrl =
      (isAdmin && typeof body?.registryUrl === "string" && body.registryUrl.trim()) ||
      current.purchase_sync?.myregistry_url ||
      current.purchase_sync?.myregistry_id ||
      "5692339";

    let synced;
    try {
      const knownUrls = buildKnownDirectUrlMap(current.items);
      synced = await fetchMyRegistryGifts(targetUrl, 15000, knownUrls);
    } catch (syncError) {
      const errMessage = syncError instanceof Error ? syncError.message : "MyRegistry sync failed.";
      await updateConfig(db, "registry", defaults, saved => {
        const config = { ...defaults, ...saved };
        return {
          ...config,
          purchase_sync: {
            ...(config.purchase_sync || {}),
            status: "error",
            last_attempt_at: new Date().toISOString(),
            last_error: errMessage,
          },
        };
      }).catch(() => {});
      throw new ApiError(errMessage, 502);
    }

    const next = await updateConfig(db, "registry", defaults, saved => {
      const config = { ...defaults, ...saved };
      return mergeSyncedRegistry(config, synced);
    });

    return Response.json(
      {
        success: true,
        syncedCount: synced.items.length,
        syncedAt: synced.syncedAt,
        value: next,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return apiFailure(error);
  }
}
