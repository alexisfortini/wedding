import { NextResponse } from "next/server";
import { apiFailure, invalidateConfigCache, requireAdmin, serverDatabase, updateConfig } from "@/lib/serverDatabase";

export async function POST(req: Request) {
  try {
    const { action, key, value, keys, expectedRevision } = await req.json();

    const supabase = serverDatabase();
    await requireAdmin(req, supabase);


    if (action === "delete") {
      if (!keys || !Array.isArray(keys)) {
        return NextResponse.json({ success: false, error: "Missing keys array for delete" }, { status: 400 });
      }
      const { error } = await supabase.from("site_configs").delete().in("key", keys);
      if (error) throw error;
      invalidateConfigCache(keys);
      return NextResponse.json({ success: true });
    }

    // Default action: upsert
    if (!key || value === undefined) {
      return NextResponse.json({ success: false, error: "Missing key or value" }, { status: 400 });
    }

    // Registry items & sync state are managed by MyRegistry sync + guest claims; merge UI/fund settings safely without overwriting live items.
    if (key === "registry") {
      const updated = await updateConfig(supabase, "registry", value, (saved: any) => ({
        ...(saved || {}),
        ...value,
        items: Array.isArray(saved?.items) ? saved.items : (value?.items ?? []),
        purchase_sync: {
          ...(saved?.purchase_sync || {}),
          ...(value?.purchase_sync || {}),
          last_attempt_at: saved?.purchase_sync?.last_attempt_at ?? value?.purchase_sync?.last_attempt_at,
          last_success_at: saved?.purchase_sync?.last_success_at ?? value?.purchase_sync?.last_success_at,
          synced_count: saved?.purchase_sync?.synced_count ?? value?.purchase_sync?.synced_count,
          canonical_url: saved?.purchase_sync?.canonical_url ?? value?.purchase_sync?.canonical_url,
        },
      }));
      return NextResponse.json({ success: true, value: updated, revision: new Date().toISOString() });
    }

    const { error } = await supabase.from("site_configs").upsert({
      key,
      value,
      updated_at: new Date().toISOString()
    });

    if (error) throw error;
    invalidateConfigCache(key);

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to execute site config API:", err);
    return apiFailure(err);
  }
}
