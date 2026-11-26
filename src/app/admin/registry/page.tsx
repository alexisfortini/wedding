"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RegistryGift, giftStatus } from "@/lib/registry";

type SyncConfig = {
  enabled?: boolean;
  myregistry_id?: string;
  myregistry_url?: string;
  canonical_url?: string;
  status?: string;
  last_attempt_at?: string;
  last_success_at?: string;
  last_error?: string | null;
  synced_count?: number;
  interval_minutes?: number;
};

type Catalog = {
  sync_mode?: string;
  purchase_sync?: SyncConfig;
  items: (RegistryGift & {
    purchased_by?: string;
    guest_reports?: { name: string; note?: string; at: string }[];
  })[];
};

export default function RegistryAdminPage() {
  const [passcode, setPasscode] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [registryUrl, setRegistryUrl] = useState("https://www.myregistry.com/wedding-registry/alexis-fortini-and-kelsey-hartfelder-/5692339");
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const applyCatalog = useCallback((val: Catalog) => {
    setCatalog(val);
    if (val.purchase_sync?.myregistry_url) setRegistryUrl(val.purchase_sync.myregistry_url);
    if (typeof val.purchase_sync?.enabled === "boolean") setSyncEnabled(val.purchase_sync.enabled);
    if (typeof val.purchase_sync?.interval_minutes === "number") setIntervalMinutes(val.purchase_sync.interval_minutes);
  }, []);

  const load = useCallback(async (code: string) => {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/registry/sync", {
        headers: { "x-admin-passcode": code },
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to load registry sync settings.");
      applyCatalog(data.value);
      sessionStorage.setItem("wedding_admin_passcode", code);
    } catch (error) {
      setCatalog(null);
      setMessage(error instanceof Error ? error.message : "Unable to load registry.");
    } finally {
      setBusy(false);
    }
  }, [applyCatalog]);

  useEffect(() => {
    const code = sessionStorage.getItem("wedding_admin_passcode");
    if (code) {
      setPasscode(code);
      load(code);
    }
  }, [load]);

  async function saveSettings() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/registry/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-passcode": passcode },
        body: JSON.stringify({
          action: "configure",
          registryUrl,
          enabled: syncEnabled,
          intervalMinutes: Number(intervalMinutes) || 15,
        }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to save settings.");
      applyCatalog(data.value);
      setMessage("MyRegistry connection settings saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save settings.");
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setBusy(true);
    setMessage("");
    try {
      const cfgRes = await fetch("/api/registry/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-passcode": passcode },
        body: JSON.stringify({
          action: "configure",
          registryUrl,
          enabled: syncEnabled,
          intervalMinutes: Number(intervalMinutes) || 15,
        }),
        signal: AbortSignal.timeout(20000),
      });
      const cfgData = await cfgRes.json();
      if (!cfgRes.ok || !cfgData.success) throw new Error(cfgData.error || "Unable to save registry URL.");

      const response = await fetch("/api/registry/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-passcode": passcode },
        body: JSON.stringify({ action: "sync", registryUrl }),
        signal: AbortSignal.timeout(25000),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Sync from MyRegistry failed.");
      applyCatalog(data.value);
      setMessage(`Synced ${data.syncedCount} gifts directly from MyRegistry.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sync from MyRegistry failed.");
    } finally {
      setBusy(false);
    }
  }

  async function clearGuestReports(itemId: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/registry-claim", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-admin-passcode": passcode },
        body: JSON.stringify({ itemId, isPurchased: false }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Unable to clear guest self-reports.");
      await load(passcode);
      setMessage("Cleared guest self-report(s) for that gift.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to clear guest self-reports.");
    } finally {
      setBusy(false);
    }
  }

  const syncInfo = catalog?.purchase_sync;

  return (
    <main className="min-h-screen bg-cream text-charcoal p-5 md:p-12">
      <div className="max-w-5xl mx-auto space-y-7">
        <Link href="/admin" className="text-action underline">Back to admin portal</Link>
        <h1 className="font-serif text-4xl">MyRegistry Connection &amp; Sync</h1>
        <p className="max-w-3xl text-muted">
          Gifts on the wedding website sync automatically from your connected MyRegistry account. Add, edit, or remove gifts directly in MyRegistry (or any retailer linked to MyRegistry) and they will update here.
        </p>

        {!catalog && (
          <form onSubmit={e => { e.preventDefault(); load(passcode); }} className="flex gap-3 flex-wrap">
            <input
              aria-label="Admin passcode"
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={e => setPasscode(e.target.value)}
              className="p-3 border border-line bg-surface rounded-sm"
            />
            <button disabled={busy} className="p-3 bg-action text-cream rounded-sm cursor-pointer disabled:opacity-50">
              {busy ? "Loading…" : "Sign in"}
            </button>
          </form>
        )}

        {message && <p role="status" className="p-4 border border-line bg-surface rounded-sm">{message}</p>}

        {catalog && (
          <>
            <section className="bg-surface border border-line rounded-sm p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="font-serif text-2xl">Connected Registry</h2>
                  <p className="text-sm text-muted">
                    Status: <strong>{syncInfo?.status || "ready"}</strong>
                    {syncInfo?.last_success_at ? ` · Last synced ${new Date(syncInfo.last_success_at).toLocaleString()}` : ""}
                    {typeof syncInfo?.synced_count === "number" ? ` · ${syncInfo.synced_count} items` : ""}
                  </p>
                  {syncInfo?.last_error && <p className="text-sm text-danger mt-1">Last error: {syncInfo.last_error}</p>}
                </div>
                {registryUrl && (
                  <a href={registryUrl} target="_blank" rel="noreferrer" className="text-action underline text-sm">
                    Open MyRegistry ↗
                  </a>
                )}
              </div>

              <div className="grid md:grid-cols-3 gap-4">
                <label className="md:col-span-2 text-sm space-y-1">
                  <span className="font-semibold block">MyRegistry URL or Registry ID</span>
                  <input
                    type="text"
                    value={registryUrl}
                    onChange={e => setRegistryUrl(e.target.value)}
                    placeholder="https://www.myregistry.com/wedding-registry/.../5692339"
                    className="w-full p-2.5 border border-line bg-cream/20 rounded-sm font-mono text-xs"
                    disabled={busy}
                  />
                </label>

                <label className="text-sm space-y-1">
                  <span className="font-semibold block">Auto-sync interval (minutes)</span>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={intervalMinutes}
                    onChange={e => setIntervalMinutes(Number(e.target.value) || 15)}
                    className="w-full p-2.5 border border-line bg-cream/20 rounded-sm"
                    disabled={busy}
                  />
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncEnabled}
                  onChange={e => setSyncEnabled(e.target.checked)}
                  disabled={busy}
                />
                <span>Enable automatic background sync from MyRegistry</span>
              </label>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={syncNow}
                  className="px-5 py-3 bg-action text-cream rounded-sm cursor-pointer disabled:opacity-50 font-medium"
                >
                  {busy ? "Syncing…" : "Sync from MyRegistry Now"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveSettings}
                  className="px-5 py-3 border border-line bg-surface rounded-sm cursor-pointer disabled:opacity-50"
                >
                  Save Connection Settings
                </button>
              </div>
            </section>

            <section className="bg-surface border border-line rounded-sm p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h2 className="font-serif text-2xl">Synced Gifts ({catalog.items.length})</h2>
                <span className="text-xs text-muted uppercase tracking-label">Read-only · Managed in MyRegistry</span>
              </div>
              <div className="divide-y divide-line">
                {catalog.items.map(item => {
                  const hasGuestReports = (item.guest_reported_quantity ?? 0) > 0 || (item.guest_reports?.length ?? 0) > 0;
                  return (
                  <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        {item.item_url ? (
                          <a href={item.item_url} target="_blank" rel="noreferrer" className="text-action hover:underline">
                            {item.title}
                          </a>
                        ) : item.title}
                      </p>
                      <p className="text-sm text-muted">
                        {item.store_name || "MyRegistry"} · {item.price || "Price at store"} · Desired: {item.quantity_requested ?? 1} · Purchased: {item.quantity_purchased ?? 0} · Status: {giftStatus(item)}
                      </p>
                      {item.guest_reports?.map((report: any, index: number) => (
                        <p key={index} className="text-xs text-muted mt-0.5">
                          Guest self-report by {report.name}{report.quantity && report.quantity > 1 ? ` (qty ${report.quantity})` : ""} on {new Date(report.at).toLocaleDateString()}
                          {report.note ? `: ${report.note}` : ""}
                        </p>
                      ))}
                    </div>
                    {hasGuestReports && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => clearGuestReports(item.id)}
                        className="shrink-0 px-3 py-1.5 text-xs border border-line bg-cream/30 hover:bg-cream rounded-sm text-charcoal cursor-pointer disabled:opacity-50"
                      >
                        Clear guest reports
                      </button>
                    )}
                  </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
