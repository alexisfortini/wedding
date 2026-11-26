import "server-only";
import { giftPrice, type RegistryGift } from "./registry";

export interface MyRegistrySyncResult {
  registryId: string;
  canonicalUrl: string;
  items: RegistryGift[];
  syncedAt: string;
}

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

const STORE_NAME_MAP: Record<string, string> = {
  "awaytravel.com": "Away",
  "purple.com": "Purple",
  "airbnb.com": "Airbnb",
  "oceanographicmagazine.com": "Oceanographic",
  "williams-sonoma.com": "Williams Sonoma",
  "westelm.com": "West Elm",
  "potterybarn.com": "Pottery Barn",
  "target.com": "Target",
  "amazon.com": "Amazon",
  "crateandbarrel.com": "Crate & Barrel",
  "bloomingdales.com": "Bloomingdale’s",
  "nordstrom.com": "Nordstrom",
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&middot;/g, "·")
    .replace(/&times;/g, "×")
    .replace(/&trade;/gi, "™")
    .replace(/&reg;/gi, "®")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractMyRegistryId(urlOrId: string): string | null {
  const trimmed = (urlOrId || "").trim();
  if (!trimmed) return null;
  if (/^\d{4,12}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const qp = parsed.searchParams.get("registryId") || parsed.searchParams.get("registryid");
    if (qp && /^\d{4,12}$/.test(qp)) return qp;
    const pathMatch = parsed.pathname.match(/\/(\d{4,12})(?:\/giftlist)?\/?$/i) || parsed.pathname.match(/\/(\d{4,12})(?:\/|$)/);
    if (pathMatch?.[1]) return pathMatch[1];
  } catch {
    const rawMatch = trimmed.match(/(\d{4,12})/);
    if (rawMatch?.[1]) return rawMatch[1];
  }
  return null;
}

function normalizeStoreName(raw: string): string {
  const cleaned = decodeHtmlEntities(raw).replace(/^www\./i, "");
  if (!cleaned) return "MyRegistry";
  const lower = cleaned.toLowerCase();
  if (STORE_NAME_MAP[lower]) return STORE_NAME_MAP[lower];
  if (lower.includes(".") && !lower.includes(" ")) {
    const base = lower.split(".")[0].replace(/[-_]+/g, " ");
    return base.replace(/\b\w/g, c => c.toUpperCase());
  }
  return cleaned;
}

function formatPrice(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return `$${raw.toFixed(2)}`;
  }
  const str = String(raw || "").trim();
  const match = str.match(/[\d,]+(?:\.\d+)?/);
  if (!match) return "";
  const num = Number(match[0].replaceAll(",", ""));
  return Number.isFinite(num) ? `$${num.toFixed(2)}` : "";
}

function inferCategory(title: string, description: string): string {
  const text = `${title} ${description}`.toLowerCase();
  if (/\b(dutch oven|kettle|sushi|cutting board|carving board|garlic|trivet|cooling rack|bakeware|baking|knife|knives|cleaver|santoku|carving|cutlery|organizer|pan|pot|skillet|blender|mixer|toaster|kitchen)\b/.test(text)) return "Kitchen";
  if (/\b(sheet set|bed sheet|fitted sheet|flat sheet|pillow|duvet|comforter|mattress|blanket|quilt|bedding)\b/.test(text)) return "Bedding";
  if (/\b(towel|bath|robe|shower|soap)\b/.test(text)) return "Bath";
  if (/\b(plate|bowl|coaster|glassware|napkin|fork|spoon|dinnerware|platter|salad|serving|mug|cup)\b/.test(text)) return "Dining";
  if (/\b(carry-on|suitcase|luggage|packing|passport|travel)\b/.test(text)) return "Travel";
  if (/\b(bike|bike rack|roof rack|tennis|pickleball|camp|tent|grill|patio|outdoor|hiking)\b/.test(text)) return "Outdoors";
  if (/\b(airbnb|gift card|park|pass|experience|flight|hotel|honeymoon)\b/.test(text)) return "Experiences";
  return "Home";
}

interface JsonLdGift {
  giftId: string;
  name?: string;
  price?: number;
  seller?: string;
  image?: string;
  desired?: number;
  purchased?: number;
  outOfStock?: boolean;
}

function parseJsonLd(html: string): Map<string, JsonLdGift> {
  const map = new Map<string, JsonLdGift>();
  const matches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1]);
      const elements = parsed?.mainEntity?.itemListElement;
      if (!Array.isArray(elements)) continue;
      for (const el of elements) {
        const demand = el?.item;
        const url = String(demand?.url || "");
        const idMatch = url.match(/giftid=(\d+)/i);
        if (!idMatch?.[1]) continue;
        const giftId = idMatch[1];
        const offered = demand?.itemOffered;
        const offer = Array.isArray(offered?.offers) ? offered.offers[0] : offered?.offers;
        const avail = String(offer?.availability || "");
        map.set(giftId, {
          giftId,
          name: typeof demand?.name === "string" ? decodeHtmlEntities(demand.name) : undefined,
          price: typeof offer?.price === "number" ? offer.price : undefined,
          seller: typeof offer?.seller?.name === "string" ? decodeHtmlEntities(offer.seller.name) : undefined,
          image: typeof offered?.image === "string" ? offered.image : undefined,
          desired: typeof demand?.eligibleQuantity?.maxValue === "number" ? demand.eligibleQuantity.maxValue : undefined,
          purchased: typeof demand?.eligibleQuantity?.value === "number" ? demand.eligibleQuantity.value : undefined,
          outOfStock: /OutOfStock/i.test(avail),
        });
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return map;
}

function parseHtmlCards(
  html: string,
  registryId: string,
  ldMap: Map<string, JsonLdGift>,
  syncedAt: string
): RegistryGift[] {
  const gifts: RegistryGift[] = [];
  const cardStarts = [...html.matchAll(/<div\s+class="itemGiftVisitorList([^"]*)"([^>]*)>/gi)];

  for (let i = 0; i < cardStarts.length; i++) {
    const startMatch = cardStarts[i];
    const classNames = startMatch[1] || "";
    const attrs = startMatch[2] || "";
    if (/\bcashgift\b/i.test(classNames) || /cashgiftid=/i.test(attrs)) continue;

    const giftIdMatch = attrs.match(/giftid=["'](\d+)["']/i);
    if (!giftIdMatch?.[1]) continue;
    const giftId = giftIdMatch[1];

    const startIdx = startMatch.index ?? 0;
    const endIdx = i + 1 < cardStarts.length ? (cardStarts[i + 1].index ?? html.length) : html.length;
    const block = html.slice(startIdx, endIdx);

    const ld = ldMap.get(giftId);

    const titleMatch = block.match(/<div\s+class="gift-title"[^>]*>([\s\S]*?)<\/div>/i);
    const title = decodeHtmlEntities(titleMatch?.[1] || ld?.name || "");
    if (!title) continue;

    const imgMatch = block.match(/background-image:\s*url\(['"]?([^'")\s]+)['"]?\)/i);
    let imageUrl = (imgMatch?.[1] || ld?.image || "").trim();
    if (imageUrl.startsWith("/")) imageUrl = `https://www.myregistry.com${imageUrl}`;
    if (imageUrl.includes("GiftNoImage")) imageUrl = "";

    const priceMatch = block.match(/<div\s+class="gift-price"[^>]*>([\s\S]*?)<\/div>/i);
    const price = formatPrice(priceMatch?.[1] ?? ld?.price);

    const desiredMatch = block.match(/<div\s+class="desiredQty"[^>]*>\s*(\d+)/i);
    const receivedMatch = block.match(/<div\s+class="receivedQty"[^>]*>\s*(\d+)/i);
    const quantityRequested = Math.max(1, Number(desiredMatch?.[1] ?? ld?.desired ?? 1) || 1);
    const isPurchasedAttr = /ispurchased=["']true["']/i.test(attrs);
    const parsedPurchased = Number(receivedMatch?.[1] ?? ld?.purchased ?? 0) || 0;
    const quantityPurchased = isPurchasedAttr ? Math.max(quantityRequested, parsedPurchased) : parsedPurchased;

    const tooltipMatch = block.match(/data-tooltip="([^"]*)"/i);
    let description = tooltipMatch?.[1] ? decodeHtmlEntities(tooltipMatch[1]) : "";
    if (!description) {
      const optParts = [...block.matchAll(/<span\s+class="gift-(?:size|color)"[^>]*>([\s\S]*?)<\/span>/gi)]
        .map(m => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, "")))
        .filter(Boolean);
      if (optParts.length) description = optParts.join(" · ");
    }

    const logoAltMatch = block.match(/<div\s+class="gift-websitelogo"[\s\S]*?<img[^>]+alt=["']([^"']+)["']/i);
    const storeName = normalizeStoreName(logoAltMatch?.[1] || ld?.seller || "MyRegistry");

    const availabilityAttr = attrs.match(/availability=["']([^"']+)["']/i)?.[1] || "";
    const outOfStock = /out\s*of\s*stock|unavailable/i.test(availabilityAttr) || Boolean(ld?.outOfStock);

    gifts.push({
      id: `mr-${giftId}`,
      title,
      price,
      reference_price: price,
      category: inferCategory(title, description),
      description,
      image_url: imageUrl,
      item_url: `https://www.myregistry.com/GetLink.ashx?giftId=${giftId}&mr_apsa=1`,
      store_id: "myregistry",
      store_name: storeName,
      store_url: `https://www.myregistry.com/Visitors/Giftlist/PurchaseAssistant.aspx?registryId=${registryId}&giftid=${giftId}`,
      enabled: true,
      registry_added: true,
      is_purchased: quantityPurchased >= quantityRequested,
      quantity_requested: quantityRequested,
      quantity_purchased: quantityPurchased,
      guest_reported_quantity: 0,
      purchase_source: quantityPurchased > 0 ? "retailer" : undefined,
      stock_status: outOfStock ? "out_of_stock" : undefined,
      sync_source: "myregistry",
      sync_item_id: giftId,
      vendor_verified_at: syncedAt,
    } as RegistryGift);
  }

  return gifts;
}

const AFFILIATE_WRAPPER_HOSTS = [
  "redirectingat.com",
  "7eer.net",
  "goto.target.com",
  "sjv.io",
  "jam.awaytravel.com",
  "pntra.com",
  "pntrac.com",
  "pntrs.com",
  "pxf.io",
  "ojrq.net",
  "evyy.net",
  "linksynergy.com",
];

function unwrapAffiliateUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (AFFILIATE_WRAPPER_HOSTS.some(h => host === h || host.endsWith(`.${h}`))) {
      const dest =
        parsed.searchParams.get("url") ||
        parsed.searchParams.get("u") ||
        parsed.searchParams.get("murl") ||
        parsed.searchParams.get("ulp");
      if (dest && /^https?:\/\//i.test(dest)) {
        return dest;
      }
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

function inferStoreFromUrl(rawUrl: string): string | null {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host.endsWith("myregistry.com")) return null;
    for (const [domain, label] of Object.entries(STORE_NAME_MAP)) {
      if (host === domain || host.endsWith(`.${domain}`)) return label;
    }
    const parts = host.split(".");
    const base = (parts.length >= 2 ? parts[parts.length - 2] : parts[0]).replace(/[-_]+/g, " ");
    return base ? base.replace(/\b\w/g, c => c.toUpperCase()) : null;
  } catch {
    return null;
  }
}

async function resolveDirectGiftUrl(giftId: string, timeoutMs = 4000): Promise<string | null> {
  const fallback = `https://www.myregistry.com/GetLink.ashx?giftId=${giftId}&mr_apsa=1`;
  try {
    const res = await fetch(fallback, {
      method: "GET",
      redirect: "manual",
      headers: DEFAULT_HEADERS,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const loc = res.headers.get("location");
    if (!loc) return null;
    const absoluteLoc = loc.startsWith("/") ? `https://www.myregistry.com${loc}` : loc;
    const unwrapped = unwrapAffiliateUrl(absoluteLoc);
    return /^https:\/\//i.test(unwrapped) ? unwrapped : null;
  } catch {
    return null;
  }
}

export interface KnownDirectGiftMeta {
  url: string;
  title?: string;
  image_url?: string;
  description?: string;
}

export function buildKnownDirectUrlMap(items: unknown): Map<string, KnownDirectGiftMeta> {
  const map = new Map<string, KnownDirectGiftMeta>();
  if (!Array.isArray(items)) return map;
  for (const item of items) {
    const syncId = item?.sync_item_id ? String(item.sync_item_id) : "";
    const url = typeof item?.item_url === "string" ? item.item_url : "";
    if (syncId && url.startsWith("https://") && !url.includes("myregistry.com/GetLink.ashx")) {
      const clean = unwrapAffiliateUrl(url);
      if (clean.startsWith("https://") && !clean.includes("myregistry.com/GetLink.ashx")) {
        map.set(syncId, {
          url: clean,
          title: typeof item?.title === "string" ? item.title : undefined,
          image_url: typeof item?.image_url === "string" ? item.image_url : undefined,
          description: typeof item?.description === "string" ? item.description : undefined,
        });
      }
    }
  }
  return map;
}

export async function fetchMyRegistryGifts(
  registryUrlOrId: string,
  timeoutMs = 10000,
  knownDirectUrls?: Map<string, KnownDirectGiftMeta>
): Promise<MyRegistrySyncResult> {
  const registryId = extractMyRegistryId(registryUrlOrId);
  if (!registryId) {
    throw new Error("Please provide a valid MyRegistry URL or numeric registry ID.");
  }

  const startUrl = `https://www.myregistry.com/wedding-registry/registry/${registryId}/giftlist`;
  const res1 = await fetch(startUrl, {
    headers: DEFAULT_HEADERS,
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res1.ok) {
    throw new Error(`MyRegistry returned HTTP ${res1.status}.`);
  }

  const canonicalUrl = res1.url || startUrl;
  const setCookies = typeof res1.headers.getSetCookie === "function" ? res1.headers.getSetCookie() : [];
  const cookieHeader = setCookies.map(c => c.split(";")[0]).filter(Boolean).join("; ");
  const html1 = await res1.text();
  if (/captcha|access denied|robot/i.test(html1.slice(0, 4000))) {
    throw new Error("MyRegistry temporarily blocked automated access.");
  }

  const syncedAt = new Date().toISOString();
  const ldMap = parseJsonLd(html1);
  const byId = new Map<string, RegistryGift>();

  for (const gift of parseHtmlCards(html1, registryId, ldMap, syncedAt)) {
    const key = (gift as any).sync_item_id || gift.id;
    if (!byId.has(key)) byId.set(key, gift);
  }

  const sortSelectMatch = html1.match(/<select[^>]*id=["']ddlListSortMode["'][^>]*>[\s\S]*?<\/select>/i);
  const activeSortMode =
    sortSelectMatch?.[0].match(/<option[^>]*value=["'](-?\d+)["'][^>]*selected/i)?.[1] ?? "-1";

  let hasMore = html1.includes("lzyGiftNext");
  for (let page = 2; hasMore && page <= 20; page++) {
    const body = new URLSearchParams({
      page: String(page),
      sortmode: activeSortMode,
      categoryId: "-1",
      websiteId: "-1",
      registryId,
      isShowMarkAsPurchased: "0",
    });
    const resPage = await fetch("https://www.myregistry.com/Visitors/Giftlist/UserControls/v2/GridGiftList.aspx", {
      method: "POST",
      headers: {
        ...DEFAULT_HEADERS,
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": canonicalUrl,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
      body: body.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!resPage.ok) {
      throw new Error(`MyRegistry page ${page} returned HTTP ${resPage.status}.`);
    }
    const htmlPage = await resPage.text();
    const pageGifts = parseHtmlCards(htmlPage, registryId, ldMap, syncedAt);
    if (pageGifts.length === 0) break;
    for (const gift of pageGifts) {
      const key = (gift as any).sync_item_id || gift.id;
      if (!byId.has(key)) byId.set(key, gift);
    }
    hasMore = htmlPage.includes("lzyGiftNext");
  }

  const items = Array.from(byId.values());
  if (items.length === 0) {
    throw new Error("No gifts could be read from MyRegistry. Existing website gifts were preserved.");
  }

  // Unwrap MyRegistry GetLink/affiliate redirects into clean, ad-blocker-safe retail URLs & infer missing store badges
  await Promise.all(
    items.map(async (gift) => {
      const syncId = String((gift as any).sync_item_id || "");
      if (!syncId) return;
      const known = knownDirectUrls?.get(syncId);
      const canReuseKnown =
        known &&
        known.title === gift.title &&
        known.image_url === gift.image_url &&
        known.description === gift.description;
      const directUrl = (canReuseKnown ? known.url : null) || (await resolveDirectGiftUrl(syncId));
      if (directUrl) {
        gift.item_url = directUrl;
        if (!gift.store_name || gift.store_name === "MyRegistry") {
          const inferred = inferStoreFromUrl(directUrl);
          if (inferred) gift.store_name = inferred;
        }
      }
    })
  );

  return { registryId, canonicalUrl, items, syncedAt };
}

function normalizeTitleKey(title: string): string {
  return (title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function mergeSyncedRegistry(
  savedConfig: Record<string, any>,
  synced: MyRegistrySyncResult
): Record<string, any> {
  const prevItems: any[] = Array.isArray(savedConfig.items) ? savedConfig.items : [];
  const bySyncId = new Map<string, any>();
  const byTitle = new Map<string, any>();
  for (const prev of prevItems) {
    if (prev?.sync_item_id) bySyncId.set(String(prev.sync_item_id), prev);
    if (prev?.title) byTitle.set(normalizeTitleKey(prev.title), prev);
  }

  const mergedItems = synced.items.map(item => {
    const syncId = (item as any).sync_item_id;
    const prev = (syncId && bySyncId.get(String(syncId))) || byTitle.get(normalizeTitleKey(item.title));
    if (!prev) return item;

    const fulfilledOnRetailer = (item.quantity_purchased ?? 0) >= (item.quantity_requested ?? 1);
    return {
      ...item,
      category: prev.category || item.category,
      ...(prev.image_url && !item.image_url ? { image_url: prev.image_url } : {}),
      ...(fulfilledOnRetailer
        ? {
            guest_reported_quantity: 0,
            guest_reports: prev.guest_reports ?? [],
          }
        : {
            guest_reported_quantity: prev.guest_reported_quantity ?? 0,
            guest_reports: prev.guest_reports ?? [],
            ...(prev.purchased_by ? { purchased_by: prev.purchased_by } : {}),
            ...(prev.purchased_at ? { purchased_at: prev.purchased_at } : {}),
            ...(prev.purchased_note ? { purchased_note: prev.purchased_note } : {}),
          }),
    };
  });

  mergedItems.sort((a, b) => {
    const priceA = giftPrice(a);
    const priceB = giftPrice(b);
    if (priceA === null && priceB === null) return (a.title || "").localeCompare(b.title || "");
    if (priceA === null) return 1;
    if (priceB === null) return -1;
    if (priceA !== priceB) return priceA - priceB;
    return (a.title || "").localeCompare(b.title || "");
  });

  const existingSync = savedConfig.purchase_sync || {};
  return {
    ...savedConfig,
    items: mergedItems,
    sync_mode: "myregistry_auto",
    purchase_sync: {
      enabled: existingSync.enabled !== false,
      myregistry_id: synced.registryId,
      myregistry_url:
        existingSync.myregistry_id === synced.registryId && existingSync.myregistry_url
          ? existingSync.myregistry_url
          : synced.canonicalUrl,
      canonical_url: synced.canonicalUrl,
      status: "ok",
      last_attempt_at: synced.syncedAt,
      last_success_at: synced.syncedAt,
      last_error: null,
      synced_count: mergedItems.length,
      interval_minutes: existingSync.interval_minutes ?? 15,
    },
  };
}
