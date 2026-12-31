"use client";

import React, { useState, useEffect, useRef } from "react";
import { Plane, Hotel, Coffee, MapPin, Compass } from "lucide-react";
import dynamic from 'next/dynamic';
import { mockDatabase } from "@/lib/mockDatabase";
import travelConfigDefault from "@config/ui/travel.json";

const MapSection = dynamic(() => import("./MapSection"), {
    ssr: false,
    loading: () => (
        <div className="w-full h-[450px] sm:h-[520px] lg:h-[600px] rounded-sm bg-surface-muted border border-line shadow-card flex flex-col items-center justify-center gap-3 text-muted font-sans text-copy">
            <Compass size={26} className="text-olive/70 animate-pulse" aria-hidden="true" />
            <span>Loading interactive desert map…</span>
        </div>
    ),
});

function LazyMapContainer() {
    const containerRef = useRef<HTMLDivElement>(null);
    const [shouldLoadMap, setShouldLoadMap] = useState(false);

    useEffect(() => {
        if (shouldLoadMap) return;
        const el = containerRef.current;
        if (!el) return;
        if (typeof IntersectionObserver === "undefined") {
            setShouldLoadMap(true);
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setShouldLoadMap(true);
                    observer.disconnect();
                }
            },
            { rootMargin: "600px 0px" }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [shouldLoadMap]);

    return (
        <div ref={containerRef} className="w-full h-[450px] sm:h-[520px] lg:h-[600px]">
            {shouldLoadMap ? (
                <MapSection />
            ) : (
                <div className="w-full h-full rounded-sm bg-surface-muted border border-line shadow-card flex flex-col items-center justify-center gap-4 px-6 text-center">
                    <div className="w-12 h-12 rounded-full bg-cream border border-line flex items-center justify-center text-olive">
                        <MapPin size={22} aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                        <p className="font-serif text-2xl text-charcoal">Interactive Desert Map</p>
                        <p className="font-sans text-copy text-muted max-w-sm">
                            Explore the estate, airports, hotels, dining, and golf courses across Indio and Palm Springs.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShouldLoadMap(true)}
                        className="px-6 py-3 bg-action text-cream font-sans text-label uppercase tracking-label rounded-sm hover:bg-action-hover transition-colors font-semibold shadow-card cursor-pointer"
                    >
                        Load Interactive Map
                    </button>
                </div>
            )}
        </div>
    );
}

const iconMap = { Plane, Hotel, Coffee, MapPin };

const InfoCard = ({ title, icon: Icon, children }: any) => (
    <div
        className="w-full h-full p-6 lg:p-8 border border-line bg-surface rounded-sm flex flex-col items-center text-center space-y-4"
    >
        <div className="h-10 flex items-center justify-center text-action mb-2" aria-hidden="true">
            <Icon size={22} strokeWidth={1.5} />
        </div>
        <h3 className="text-xl font-serif text-charcoal tracking-normal text-balance">{title}</h3>
        <div className="font-sans text-copy text-charcoal/80 leading-relaxed space-y-2">
            {children}
        </div>
    </div>
);

export default function RestAndRecharge() {
    const [config, setConfig] = useState(travelConfigDefault);

    useEffect(() => {
        mockDatabase.getSiteConfig("travel", travelConfigDefault).then(setConfig);
    }, []);

    return (
        <section id="travel" className="py-16 md:py-24 bg-cream px-6 border-t border-olive/10">
            <div className="max-w-6xl mx-auto space-y-10 md:space-y-12">
                <div className="text-center">
                    <span className="font-sans text-label uppercase tracking-label text-action block mb-3 font-medium">Logistics</span>
                    <h2 className="text-4xl md:text-5xl font-serif text-charcoal mb-4 text-balance">
                        {config.title}
                    </h2>
                    <p className="text-olive font-serif italic text-lg max-w-md mx-auto leading-relaxed">
                        {config.description}
                    </p>
                </div>

                {/* Airports Row */}
                <div>
                    <h3 className="text-olive text-center mb-6 uppercase tracking-label text-xs font-semibold text-balance">Airports</h3>
                    <div className="flex flex-wrap justify-center gap-6 max-w-6xl mx-auto">
                        {config.airports.map((airport: any, idx: number) => (
                            <div key={airport.title} className="flex w-full max-w-md sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]">
                                <InfoCard title={airport.title} icon={Plane}>
                                    <p>{airport.description}</p>
                                    {airport.tag && (
                                        <p className="text-label uppercase tracking-label text-action font-medium mt-3">{airport.tag}</p>
                                    )}
                                </InfoCard>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Accommodations Row */}
                <div>
                    <h3 className="text-olive text-center mb-6 uppercase tracking-label text-xs font-semibold text-balance">Recommended Accommodations</h3>
                    <div className="flex flex-wrap justify-center gap-6 max-w-6xl mx-auto">
                        {config.hotels.map((hotel: any, idx: number) => (
                            <div key={hotel.title} className="flex w-full max-w-md sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]">
                                <InfoCard title={hotel.title} icon={Hotel}>
                                    <p>{hotel.description}</p>
                                    {hotel.book_url && (
                                        <a href={hotel.book_url} target="_blank" rel="noopener noreferrer" className="inline-block mt-4 text-label uppercase tracking-label text-action hover:text-olive transition-colors font-medium border-b border-terracotta/20 pb-0.5">
                                            Book Room
                                        </a>
                                    )}
                                </InfoCard>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Desert Favorites Row */}
                <div>
                    <h3 className="text-olive text-center mb-6 uppercase tracking-label text-xs font-semibold text-balance">Desert Favorites</h3>
                    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-6 max-w-md sm:max-w-none mx-auto">
                        {config.favorites.map((fav: any, idx: number) => {
                            const IconComponent = iconMap[fav.icon as keyof typeof iconMap] || MapPin;
                            return (
                                <InfoCard key={fav.title} title={fav.title} icon={IconComponent}>
                                    <p>{fav.description}</p>
                                </InfoCard>
                            );
                        })}
                    </div>
                </div>

                {/* Map Section */}
                <div className="pt-10 md:pt-12 border-t border-olive/10">
                    <h3 className="text-olive text-center mb-4 uppercase tracking-label text-xs font-semibold text-balance">Explore the Desert Map</h3>
                    <p className="text-center text-muted font-sans text-copy tracking-label mb-8 md:mb-10">Use our interactive guide to find your way around.</p>
                    <LazyMapContainer />
                </div>
            </div>
        </section>
    );
}
