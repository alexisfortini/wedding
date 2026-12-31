"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Gift, ExternalLink, Check,
  Loader2, CheckCircle2, X, ArrowRight, MapPin, Copy
} from "lucide-react";
import { giftPrice, giftStatus } from "@/lib/registry";
import defaultRegistryConfig from "@config/ui/registry.json";

import { useDialog } from "@/lib/useDialog";

export default function RegistryItemsPage() {
  const [config, setConfig] = useState<any>(defaultRegistryConfig);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [sortOrder, setSortOrder] = useState<"price-asc" | "price-desc">("price-asc");
  const [loadError, setLoadError] = useState("");
  const [loaded, setLoaded] = useState(false);

  // Claim modal state
  const [claimingItem, setClaimingItem] = useState<any | null>(null);
  const [claimName, setClaimName] = useState<string>("");
  const [claimQuantity, setClaimQuantity] = useState<number>(1);
  const [isSubmittingClaim, setIsSubmittingClaim] = useState<boolean>(false);
  const [claimSuccessMessage, setClaimSuccessMessage] = useState<string | null>(null);

  const [claimError, setClaimError] = useState("");
  const closeClaim = () => { if (!isSubmittingClaim) { setClaimingItem(null); setClaimQuantity(1); setClaimSuccessMessage(null); setClaimError(""); } };
  const dialogRef = useDialog(claimingItem !== null, closeClaim);

  // Shipping & e-gift info modal + MyRegistry return-focus sync tracker
  const [showShippingModal, setShowShippingModal] = useState(false);
  const [copiedShippingKey, setCopiedShippingKey] = useState<string | null>(null);
  const shippingDialogRef = useDialog(showShippingModal, () => setShowShippingModal(false));
  const clickedRegistryRef = useRef(false);

  const handleCopyShipping = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShippingKey(key);
      setTimeout(() => setCopiedShippingKey(null), 2000);
    } catch {
      // ignore if clipboard blocked
    }
  };

  useEffect(() => {
    let active = true;
    const refresh = async (forceFresh = false) => {
      try {
        const url = forceFresh ? "/api/registry?fresh=1" : "/api/registry";
        const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error("Unable to check the registry. Please refresh or visit a store registry.");
        if (active) { setConfig(data.value); setLoaded(true); setLoadError(""); }
      } catch (error) { if (active) setLoadError(error instanceof Error ? error.message : "Unable to check the registry."); }
    };
    const handleReturnFocus = () => {
      const wantFresh = clickedRegistryRef.current;
      clickedRegistryRef.current = false;
      refresh(wantFresh);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && clickedRegistryRef.current) {
        clickedRegistryRef.current = false;
        refresh(true);
      }
    };
    refresh(false);
    const timer = window.setInterval(() => refresh(false), 60000);
    window.addEventListener("focus", handleReturnFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    // Auto pre-fill guest name if session exists
    try {
      const savedGuestStr = localStorage.getItem("wedding_guest");
      if (savedGuestStr) {
        const g = JSON.parse(savedGuestStr);
        if (g?.first_name) {
          setClaimName(`${g.first_name} ${g.last_name || ""}`.trim());
        }
      }
    } catch {
      // ignore
    }
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", handleReturnFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const handleConfirmClaim = async () => {
    if (!claimingItem || isSubmittingClaim) return;
    setIsSubmittingClaim(true); setClaimError("");
    try {
      const res = await fetch("/api/registry-claim", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          itemId: claimingItem.id,
          isPurchased: true,
          purchasedBy: claimName.trim(),
          quantity: claimQuantity,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.registryConfig) throw new Error(data.error || "Your claim couldn't be saved. Please try again.");
      setConfig(data.registryConfig);
      setClaimSuccessMessage(`Thank you! "${claimingItem.title}" has been marked as claimed.`);
    } catch (error) {
      setClaimError(error instanceof Error ? error.message : "Your claim couldn't be saved. Please try again.");
    } finally { setIsSubmittingClaim(false); }
  };

  const rawItems = config.items || (defaultRegistryConfig as any).items || [];
  const itemsList = useMemo(() => {
    return loaded ? rawItems.filter((item: any) => item.enabled !== false) : [];
  }, [rawItems, loaded]);

  const purchasedItemsCount = useMemo(() => {
    return itemsList.filter((item: any) => ["purchased", "reported"].includes(giftStatus(item))).length;
  }, [itemsList]);
  const totalItemsCount = itemsList.length;

  // Categories extracted from items
  const categories = useMemo(() => {
    const set = new Set<string>();
    itemsList.forEach((item: any) => {
      if (item.category && item.category.trim()) {
        set.add(item.category.trim());
      }
    });
    return ["All", ...Array.from(set)];
  }, [itemsList]);

  const filteredItems = useMemo(() => {
    const filtered = itemsList.filter((item: any) =>
      selectedCategory === "All" || item.category?.trim().toLowerCase() === selectedCategory.toLowerCase()
    );
    return [...filtered].sort((a: any, b: any) => {
      const priceA = giftPrice(a);
      const priceB = giftPrice(b);
      if (priceA === null && priceB === null) return 0;
      if (priceA === null) return 1;
      if (priceB === null) return -1;
      return sortOrder === "price-desc" ? priceB - priceA : priceA - priceB;
    });
  }, [itemsList, selectedCategory, sortOrder]);

  const mainCards = config.main_cards || (defaultRegistryConfig as any).main_cards || {};
  const storeCard = mainCards.store || {
    title: "Gift Registry",
    description: "Browse curated items for our home and adventures together."
  };
  const myRegistryUrl = config.purchase_sync?.myregistry_url || config.purchase_sync?.canonical_url || "";
  const isItemsHidden = Boolean(config.hide_registry || config.hide_registry_items);

  return (
    <main className="min-h-screen bg-cream text-charcoal py-8 md:py-12 px-4 sm:px-6 md:px-12">
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Navigation & Header */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
            <Link
              href="/#registry"
              className="inline-flex items-center gap-2 text-xs uppercase tracking-label text-muted hover:text-action transition-colors group"
            >
              <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
              <span>Back to Wedding Site</span>
            </Link>

            {!isItemsHidden && (
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowShippingModal(true)}
                  className="inline-flex items-center gap-1.5 text-xs uppercase tracking-label text-charcoal hover:text-action font-semibold cursor-pointer px-3 py-1.5 bg-surface border border-line rounded-full shadow-2xs transition-colors"
                >
                  <MapPin size={13} className="text-action" />
                  <span>Shipping Info</span>
                </button>

                {myRegistryUrl && (
                  <a
                    href={myRegistryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => { clickedRegistryRef.current = true; }}
                    className="inline-flex items-center gap-1.5 text-xs uppercase tracking-label text-action hover:underline font-semibold"
                  >
                    <span>View Full Registry on MyRegistry</span>
                    <ExternalLink size={13} />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="text-center max-w-2xl mx-auto space-y-3">
            <div className="inline-flex items-center gap-2 text-action text-xs font-semibold uppercase tracking-label">
              <Gift size={13} />
              <span>Curated Wishlist</span>
            </div>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-serif text-charcoal text-balance">
              {storeCard.title || "Gift Registry"}
            </h1>
            <p className="text-charcoal/80 font-sans text-copy md:text-base leading-relaxed">
              {storeCard.description || "Browse curated items for our home and adventures together. Thank you for thinking of us as we build our lives together!"}
            </p>
          </div>
        </div>

        {loadError && <p role="alert" className="text-center text-danger">{loadError}</p>}

        {loaded && isItemsHidden ? (
          <div className="max-w-xl mx-auto text-center py-14 px-6 bg-surface border border-line rounded-sm shadow-card space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-cream flex items-center justify-center text-action border border-line">
              <Gift size={22} />
            </div>
            <h2 className="text-2xl md:text-3xl font-serif text-charcoal text-balance">
              {config.coming_soon_title || "Gift Registry Coming Soon"}
            </h2>
            <p className="text-copy font-sans text-charcoal/80 leading-relaxed max-w-md mx-auto">
              {config.coming_soon_message || "We are currently putting the finishing touches on our gift list. Please check back soon!"}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              {!config.hide_registry && (
                <Link
                  href="/registry/fund"
                  className="px-5 py-3 bg-action text-cream text-xs uppercase tracking-label font-semibold rounded-sm hover:bg-action-hover transition-colors inline-flex items-center gap-2"
                >
                  <span>Contribute to Honeymoon Fund</span>
                  <ArrowRight size={13} />
                </Link>
              )}
              <Link
                href="/#registry"
                className="px-5 py-3 border border-line text-charcoal text-xs uppercase tracking-label font-semibold rounded-sm hover:bg-cream/50 transition-colors"
              >
                Return to Wedding Site
              </Link>
            </div>
          </div>
        ) : (
          <>
        {loaded && <p className="text-center text-sm text-muted">{totalItemsCount} gift ideas · {purchasedItemsCount} claimed</p>}

        <p className="font-sans text-copy text-charcoal/80 text-center max-w-2xl mx-auto">
          <strong>Shipping address:</strong> 1720 Villa St, Apt 170, Mountain View, CA 94041. Please ship gifts to our home rather than the venue.
        </p>

        <p className="font-sans text-copy text-muted text-center max-w-2xl mx-auto">Use <strong>Buy on Registry</strong> to view store options and automatically check off your gift on MyRegistry. If you buy directly from a store website, tap <strong>I Bought This</strong> so no one orders a duplicate. Prices and availability are confirmed at checkout.</p>

        {/* Category Filters */}
        {categories.length > 2 && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`font-sans text-xs px-4 py-2 rounded-full transition-all cursor-pointer whitespace-nowrap font-medium ${
                  selectedCategory === cat
                    ? "bg-action text-cream shadow-card font-semibold"
                    : "bg-surface text-charcoal/80 hover:bg-cream/70 border border-line"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Grid of Curated Items */}
        {itemsList.length === 0 ? (
          <div className="text-center py-16 bg-surface border border-line rounded-sm">
            <p className="font-serif text-xl text-muted leading-relaxed">{!loaded ? "Checking our gift list…" : "We're putting the finishing touches on our gift list. Please check back soon."}</p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
              <h3 className="font-serif text-2xl text-charcoal flex items-center gap-2 text-balance">
                <span>Curated Registry Items</span>
                <span className="text-sm font-sans font-normal text-muted">({filteredItems.length})</span>
              </h3>
              <div className="flex items-center gap-2 font-sans text-xs">
                <label htmlFor="registry-sort" className="text-muted uppercase tracking-label font-medium whitespace-nowrap">
                  Sort by
                </label>
                <select
                  id="registry-sort"
                  aria-label="Sort gifts"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as "price-asc" | "price-desc")}
                  className="py-1.5 px-3 bg-surface border border-line rounded-sm text-charcoal text-xs font-medium cursor-pointer outline-none focus:border-action"
                >
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
              {filteredItems.map((item: any, index: number) => {
                const status = giftStatus(item);
                const requested = item.quantity_requested ?? 1;
                const claimedCount = (item.quantity_purchased ?? 0) + (item.guest_reported_quantity ?? 0);
                const isPurchased = status === "purchased" || (status === "reported" && claimedCount >= requested);
                const storeName = item.store_name || item.store || "Store Registry";
                const registryLink = item.store_url || item.item_url || item.url || "#";
                const productLink = item.item_url && item.item_url !== registryLink ? item.item_url : null;
                const itemDescription = item.description || item.notes || "";

                return (
                  <div
                    key={item.id || item.title}
                    className={`h-full bg-surface border border-line rounded-sm flex flex-col justify-between overflow-hidden transition-all duration-300 hover:border-terracotta/40 hover:shadow-card group ${
                      isPurchased ? "bg-cream/10" : ""
                    }`}
                  >
                    {/* Top Image Container */}
                    <div className="relative aspect-square w-full shrink-0 bg-cream/30 overflow-hidden border-b border-line flex items-center justify-center">
                      {item.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.image_url}
                          alt={item.title}
                          loading={index < 4 ? "eager" : "lazy"}
                          decoding="async"
                          className={`w-full h-full object-cover transition-transform duration-500 ${
                            isPurchased ? "opacity-75 grayscale-[25%]" : "group-hover:scale-105"
                          }`}
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-cream/50 flex items-center justify-center text-charcoal/30">
                          <Gift size={28} />
                        </div>
                      )}

                      {/* Store Badge */}
                      <span className="absolute top-3 left-3 bg-surface/90 backdrop-blur-xs px-2.5 py-1 text-label font-sans uppercase tracking-label text-charcoal/80 rounded-sm border border-line shadow-card font-medium">
                        {storeName}
                      </span>

                      {/* Claimed / Partial Claim Badge */}
                      {(status === "purchased" || status === "reported") && (
                        <div className="absolute top-3 right-3 bg-success text-cream px-2.5 py-1 text-label font-sans uppercase tracking-label rounded-sm shadow-card flex items-center gap-1 font-semibold">
                          <Check size={11} />
                          <span>{status === "purchased" ? "Purchased" : "Reported gifted"}</span>
                        </div>
                      )}
                      {status === "available" && claimedCount > 0 && claimedCount < requested && (
                        <span className="absolute top-3 right-3 bg-surface/95 backdrop-blur-xs text-charcoal px-2.5 py-1 text-label font-sans uppercase tracking-label rounded-sm border border-line shadow-card font-semibold">
                          {claimedCount} of {requested} claimed
                        </span>
                      )}
                      {status === "unavailable" && <span className="absolute top-3 right-3 bg-surface text-muted px-2.5 py-1 text-label rounded-sm border border-line">Out of stock</span>}
                    </div>

                    {/* Middle: Title, Description & Price */}
                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <h4 className="font-serif text-lg text-charcoal leading-snug group-hover:text-action transition-colors line-clamp-2 min-h-[2.75rem]">
                          {item.title}
                        </h4>
                        <p className="font-sans text-copy text-muted mt-1.5 line-clamp-2 min-h-[2.25rem] leading-relaxed">
                          {itemDescription}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-xs font-sans pt-3 mt-3 border-t border-sage/10">
                        <span className="font-sans tabular-nums font-semibold text-charcoal">
                          {item.price ? (item.price.startsWith("$") ? item.price : `$${item.price}`) : ""}
                        </span>
                        <span className="text-label uppercase tracking-label text-muted font-medium">
                          {item.category || ""}
                        </span>
                      </div>
                      {requested > 1 && <p className="mt-2 text-caption text-muted">{item.quantity_purchased ?? 0} of {requested} purchased at the store{item.guest_reported_quantity ? ` · ${item.guest_reported_quantity} reported by guests` : ""}</p>}
                    </div>

                    {/* Bottom: Action Buttons */}
                    <div className="p-5 pt-0 space-y-2.5">
                      {isPurchased ? (
                        <div className="h-10 px-3 bg-success-soft border border-success-line rounded-sm flex items-center justify-between gap-2">
                          <span className="text-caption font-serif italic text-success truncate">
                            {status === "purchased" ? "Purchased — thank you!" : "Reported · awaiting confirmation"}
                          </span>
                          {registryLink && registryLink !== "#" && (
                            <a
                              href={registryLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 text-label uppercase tracking-label text-success hover:text-charcoal font-sans font-semibold transition-colors flex items-center gap-1"
                            >
                              <span>View</span>
                              <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={registryLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => { clickedRegistryRef.current = true; }}
                              className="flex-1 basis-32 min-h-11 py-2 font-sans text-label uppercase tracking-normal bg-action text-cream px-3 rounded-sm hover:bg-action-hover transition-colors font-semibold text-center flex items-center justify-center gap-1.5 shadow-card group/btn whitespace-nowrap"
                            >
                              <span>{status === "unavailable" ? "Check Registry" : "Buy on Registry"}</span>
                              <ExternalLink size={12} className="group-hover/btn:translate-x-0.5 transition-transform shrink-0" />
                            </a>

                            <button
                              type="button"
                              onClick={() => {
                                setClaimQuantity(1);
                                setClaimingItem(item);
                              }}
                              className="flex-1 basis-32 min-h-11 py-2 font-sans text-label uppercase tracking-normal bg-cream/30 hover:bg-cream/80 text-charcoal border border-line px-3 rounded-sm transition-colors font-semibold whitespace-nowrap cursor-pointer flex items-center justify-center"
                              title="Only needed if you bought directly from a store without marking it on MyRegistry"
                            >
                              I Bought This
                            </button>
                          </div>
                          {productLink && (
                            <div className="text-center pt-0.5">
                              <a
                                href={productLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-caption text-muted hover:text-charcoal underline underline-offset-2 transition-colors font-sans inline-flex items-center gap-1"
                              >
                                <span>View directly at {storeName}</span>
                                <ExternalLink size={10} />
                              </a>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {itemsList.length > 0 && filteredItems.length === 0 && <p role="status" className="text-center text-muted">No gifts found in this category.</p>}

        {/* Footer Alternative Link */}
        <div className="pt-8 border-t border-line text-center">
          <p className="text-copy font-sans text-charcoal/80">
            Prefer to contribute directly toward our honeymoon fund?{" "}
            <Link
              href="/registry/fund"
              className="font-semibold text-action hover:underline inline-flex items-center gap-1"
            >
              <span>Contribute to Honeymoon Fund</span>
              <ArrowRight size={13} />
            </Link>
          </p>
        </div>
          </>
        )}

      </div>

      {/* CLAIM CONFIRMATION MODAL */}
      <AnimatePresence>
        {claimingItem && (
          <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain flex min-h-full items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeClaim}
              className="fixed inset-0 bg-charcoal/80 backdrop-blur-md"
            />

            {/* Dialog Box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.25 }}
              className="relative w-full max-w-md bg-surface border border-line rounded-sm shadow-floating overflow-hidden z-10 p-6 md:p-7 space-y-5 my-auto"
              ref={dialogRef} tabIndex={-1} aria-label="Claim registry gift"
              role="dialog"
              aria-modal="true"
            >
              {claimSuccessMessage ? (
                <div className="py-6 text-center space-y-3">
                  <div className="w-14 h-14 mx-auto rounded-full bg-success-soft text-success flex items-center justify-center">
                    <CheckCircle2 size={32} />
                  </div>
                  <h4 className="font-serif text-2xl text-charcoal">Thank you for your gift!</h4>
                  <p className="font-sans text-copy text-charcoal/80 max-w-xs mx-auto leading-relaxed">
                    {claimSuccessMessage}
                  </p>
                  <button onClick={closeClaim} className="px-5 py-3 bg-action text-cream rounded-sm">Done</button>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-success-soft text-success flex items-center justify-center shrink-0">
                        <Check size={16} />
                      </div>
                      <div>
                        <span className="font-sans text-label uppercase tracking-label text-success font-semibold block">Guest Self-Report</span>
                        <h4 className="font-serif text-lg text-charcoal">Report a Gift</h4>
                      </div>
                    </div>
                    <button
                      onClick={closeClaim}
                      aria-label="Close gift confirmation"
                      className="text-muted hover:text-charcoal p-2 cursor-pointer"
                      disabled={isSubmittingClaim}
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="space-y-4 text-copy font-sans text-charcoal/80">
                    <p className="leading-relaxed">
                      Thank you so much! Did you purchase <strong className="font-serif text-lg text-charcoal font-semibold">{claimingItem.title}</strong>?
                    </p>
                    <div className="p-3 bg-cream/50 border border-line rounded-sm text-xs text-charcoal/85 leading-relaxed">
                      <strong>Already clicked “I Bought This” on MyRegistry?</strong> You’re all set—our website syncs from MyRegistry automatically, so there’s no need to submit here too! Only use this form if you ordered directly on a store website without marking it on MyRegistry.
                    </div>

                    {(() => {
                      const remaining = Math.max(
                        1,
                        (claimingItem.quantity_requested ?? 1) -
                          (claimingItem.quantity_purchased ?? 0) -
                          (claimingItem.guest_reported_quantity ?? 0)
                      );
                      if (remaining <= 1) return null;
                      return (
                        <div>
                          <label htmlFor="claim-quantity" className="block text-label uppercase tracking-label text-muted mb-1.5 font-semibold">
                            Quantity Purchased ({remaining} remaining):
                          </label>
                          <select
                            id="claim-quantity"
                            value={Math.min(claimQuantity, remaining)}
                            onChange={(e) => setClaimQuantity(Number(e.target.value) || 1)}
                            disabled={isSubmittingClaim}
                            className="w-full border border-line p-2.5 bg-cream/20 text-base outline-none focus:border-action rounded-sm"
                          >
                            {Array.from({ length: remaining }, (_, i) => i + 1).map((qty) => (
                              <option key={qty} value={qty}>
                                {qty}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })()}

                    <div>
                      <label className="block text-label uppercase tracking-label text-muted mb-1.5 font-semibold">
                        Your Name (Optional — so the couple can thank you!):
                      </label>
                      <input
                        type="text"
                        aria-label="Your name for the gift"
                        maxLength={200}
                        value={claimName}
                        onChange={(e) => setClaimName(e.target.value)}
                        placeholder="e.g. Grandma Helen or The Fortini Family"
                        className="w-full border border-line p-2.5 bg-cream/20 text-base outline-none focus:border-action rounded-sm"
                        disabled={isSubmittingClaim}
                      />
                    </div>
                  </div>

                  {claimError && <p role="alert" className="font-sans text-copy text-danger">{claimError}</p>}
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      onClick={handleConfirmClaim}
                      disabled={isSubmittingClaim}
                      className="flex-1 font-sans text-label uppercase tracking-normal bg-action hover:bg-action-hover text-cream py-3 px-4 rounded-sm transition-colors font-medium flex items-center justify-center gap-2 cursor-pointer shadow-card disabled:opacity-50"
                    >
                      {isSubmittingClaim ? (
                        <>
                          <Loader2 size={13} className="animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Check size={13} />
                          <span>Confirm I Bought This</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={closeClaim}
                      disabled={isSubmittingClaim}
                      className="font-sans text-label uppercase tracking-label text-muted hover:text-charcoal py-3 px-4 border border-line hover:bg-cream/40 rounded-sm transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SHIPPING & E-GIFT DELIVERY INFO MODAL */}
      <AnimatePresence>
        {showShippingModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain flex min-h-full items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowShippingModal(false)}
              className="fixed inset-0 bg-charcoal/80 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.25 }}
              className="relative w-full max-w-md bg-surface border border-line rounded-sm shadow-floating overflow-hidden z-10 p-6 md:p-7 space-y-5 my-auto"
              ref={shippingDialogRef}
              tabIndex={-1}
              aria-label="Shipping and e-gift delivery information"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-cream text-action flex items-center justify-center shrink-0 border border-line">
                    <MapPin size={16} />
                  </div>
                  <div>
                    <span className="font-sans text-label uppercase tracking-label text-action font-semibold block">Delivery Details</span>
                    <h4 className="font-serif text-lg text-charcoal">Shipping &amp; E-Gift Info</h4>
                  </div>
                </div>
                <button
                  onClick={() => setShowShippingModal(false)}
                  aria-label="Close shipping information"
                  className="text-muted hover:text-charcoal p-2 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4 text-copy font-sans text-charcoal/85">
                <p className="text-xs text-muted leading-relaxed">
                  Since we’re celebrating in the desert in Indio, please have physical gifts shipped directly to our home in Mountain View.
                </p>

                <div className="bg-cream/30 border border-line p-4 rounded-sm space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="block text-label uppercase tracking-label text-muted font-semibold mb-1">Home Shipping Address</span>
                      <p className="font-serif text-base text-charcoal leading-snug">
                        Alexis Fortini &amp; Kelsey Hartfelder<br />
                        1720 Villa St Apt 170<br />
                        Mountain View, CA 94041
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyShipping("Alexis Fortini\n1720 Villa St Apt 170\nMountain View, CA 94041", "address")}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans font-medium rounded-sm bg-surface border border-line text-charcoal hover:bg-cream/50 transition-colors cursor-pointer"
                    >
                      {copiedShippingKey === "address" ? (
                        <>
                          <Check size={13} className="text-success" />
                          <span className="text-success font-semibold">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="bg-cream/30 border border-line p-4 rounded-sm flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-label uppercase tracking-label text-muted font-semibold mb-0.5">Digital Gift Card Email</span>
                    <span className="font-sans text-sm font-semibold text-charcoal truncate block">axs.fortini@gmail.com</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyShipping("axs.fortini@gmail.com", "email")}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-sans font-medium rounded-sm bg-surface border border-line text-charcoal hover:bg-cream/50 transition-colors cursor-pointer"
                  >
                    {copiedShippingKey === "email" ? (
                      <>
                        <Check size={13} className="text-success" />
                        <span className="text-success font-semibold">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowShippingModal(false)}
                  className="px-5 py-2.5 bg-action text-cream text-label uppercase tracking-label font-semibold rounded-sm hover:bg-action-hover transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </main>
  );
}
