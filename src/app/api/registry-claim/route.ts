import defaultRegistryConfig from "@config/ui/registry.json";
import { apiFailure, ApiError, requireAdmin, serverDatabase, updateConfig } from "@/lib/serverDatabase";
import { publicRegistry } from "@/lib/registry";

export async function POST(req: Request) {
  try {
    const { itemId, isPurchased = true, purchasedBy = "", purchasedNote = "", quantity = 1 } = await req.json();
    const parsedQuantity = typeof quantity === "number" && Number.isInteger(quantity) ? quantity : Number.NaN;
    if (typeof itemId !== "string" || !itemId || itemId.length > 200 || typeof isPurchased !== "boolean" ||
      typeof purchasedBy !== "string" || purchasedBy.length > 200 || typeof purchasedNote !== "string" || purchasedNote.length > 2000 ||
      !Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > 100) {
      throw new ApiError("Please check the gift details and try again.", 400);
    }
    const db = serverDatabase();
    if (!isPurchased) await requireAdmin(req, db);
    const registryConfig = await updateConfig(db, "registry", defaultRegistryConfig, saved => {
      const config = { ...defaultRegistryConfig, ...saved };
      const item = config.items?.find((entry: any) => entry.id === itemId && entry.enabled !== false);
      if (!item) throw new ApiError("This gift is no longer available. Please refresh the registry.", 404);
      const requested = item.quantity_requested ?? 1;
      const purchased = item.quantity_purchased ?? 0;
      const reported = item.guest_reported_quantity ?? 0;
      const remaining = Math.max(0, requested - purchased - reported);
      if (isPurchased && (item.is_purchased || remaining <= 0)) {
        throw new ApiError("This gift has already been claimed. Please refresh the registry.", 409);
      }
      const claimQty = Math.min(parsedQuantity, remaining);
      return {
        ...config,
        items: config.items.map((entry: any) => {
          if (entry.id !== itemId) return entry;
          if (!isPurchased) {
            const retailerPurchased = entry.quantity_purchased ?? 0;
            const retailerFulfilled = retailerPurchased >= (entry.quantity_requested ?? 1);
            return {
              ...entry,
              is_purchased: retailerFulfilled,
              quantity_purchased: retailerPurchased,
              guest_reported_quantity: 0,
              guest_reports: [],
              purchase_source: retailerPurchased > 0 ? "retailer" : null,
              purchased_by: null,
              purchased_at: null,
              purchased_note: null,
            };
          }
          return {
            ...entry,
            // A guest report is not proof of payment and cannot update a retailer.
            is_purchased: entry.is_purchased ?? false,
            quantity_purchased: entry.quantity_purchased ?? 0,
            guest_reported_quantity: (entry.guest_reported_quantity ?? 0) + claimQty,
            guest_reports: [
              ...(entry.guest_reports ?? []),
              {
                name: purchasedBy.trim() || "A wonderful guest",
                note: purchasedNote.trim(),
                quantity: claimQty,
                at: new Date().toISOString(),
              },
            ],
            purchase_source: entry.purchase_source ?? "guest",
            purchased_by: purchasedBy.trim() || "A wonderful guest",
            purchased_at: new Date().toISOString(),
            purchased_note: purchasedNote.trim(),
          };
        }),
      };
    });
    return Response.json({ success: true, registryConfig: publicRegistry(registryConfig) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiFailure(error); }
}
