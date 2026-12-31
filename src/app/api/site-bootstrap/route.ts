import adminDefaults from "@config/ui/admin.json";
import registryDefaults from "@config/ui/registry.json";
import { publicRegistry } from "@/lib/registry";
import {
  apiFailure,
  getCachedFundSummary,
  getStaleFundSummary,
  readConfigsBatch,
  serverDatabase,
  setCachedFundSummary,
  type ServerDatabase,
} from "@/lib/serverDatabase";
import { triggerBackgroundRegistryRefresh } from "@/app/api/registry/route";

const PUBLIC_KEYS = [
  "general",
  "story",
  "faq",
  "registry",
  "travel",
  "map",
  "images",
  "weekend",
  "dj_lineup",
  "gallery",
  "meals",
  "admin",
] as const;

const missingTable = (error: { code?: string }) =>
  error.code === "42P01" || error.code === "PGRST205";

async function computeFundSummary(
  db: ServerDatabase,
  registryValue: Record<string, any>,
  fundConfigValue: unknown
): Promise<{ totalRaised: number; initialRaised: number }> {
  const cached = getCachedFundSummary();
  if (cached) return cached;

  const fund = registryValue?.cash_fund ?? {};
  const initialRaised = Number(fund.initial_raised ?? 0);

  const entries: Array<{ amount?: number; is_public?: boolean; isPublic?: boolean; is_verified?: boolean; isVerified?: boolean }> = [];
  let useConfigFallback = false;

  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db
      .from("fund_contributions")
      .select("amount, is_public, is_verified")
      .order("created_at", { ascending: false })
      .order("id")
      .range(offset, offset + 999);
    if (error) {
      if (missingTable(error)) {
        useConfigFallback = true;
        break;
      }
      const stale = getStaleFundSummary();
      if (stale) return stale;
      throw error;
    }
    entries.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const list = useConfigFallback
    ? (Array.isArray(fundConfigValue) ? fundConfigValue : [])
    : entries;

  const cents = list
    .filter((entry: any) => (entry.is_public ?? entry.isPublic ?? true) && (entry.is_verified ?? entry.isVerified ?? true))
    .reduce((total: number, entry: any) => total + Math.round(Number(entry.amount ?? 0) * 100), 0);

  const summary = {
    totalRaised: (Math.round(initialRaised * 100) + cents) / 100,
    initialRaised,
  };
  setCachedFundSummary(summary);
  return summary;
}

export async function GET() {
  try {
    const db = serverDatabase();
    const rows = await readConfigsBatch(db, [...PUBLIC_KEYS, "fund_contributions"]);

    const configs: Record<string, any> = {};
    for (const key of PUBLIC_KEYS) {
      let value = rows[key]?.value ?? null;
      if (key === "registry" && value) {
        const mergedRegistry = { ...registryDefaults, ...value };
        triggerBackgroundRegistryRefresh(db, mergedRegistry);
        value = publicRegistry(mergedRegistry);
      } else if (key === "admin") {
        value = value ?? adminDefaults;
        value = { admins: Array.isArray(value.admins) ? value.admins : [] };
      }
      configs[key] = value;
    }

    const mergedRegistry = { ...registryDefaults, ...(rows.registry?.value ?? {}) };
    const fundSummary = await computeFundSummary(db, mergedRegistry, rows.fund_contributions?.value);

    return Response.json(
      { success: true, configs, fundSummary },
      { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=300" } }
    );
  } catch (error) {
    return apiFailure(error);
  }
}
