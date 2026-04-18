"use client";

import { useState } from "react";
import GlobalRiskMap from "@/components/GlobalRiskMap";
import ShippingStatus from "@/components/ShippingStatus";
import CrisisBriefing from "@/components/CrisisBriefing";
import ChatBot from "@/components/ChatBot";
import TrendingNewsSentiment from "@/components/TrendingNewsSentiment";

import type { HistoricalEvent } from "@/lib/historicalEvents";
import type { MapMarker } from "@/lib/api-types";

const REGIONS = [
  "Strait of Hormuz",
  "Bab el-Mandeb",
  "Suez Canal",
  "Panama Canal",
  "Strait of Malacca",
  "Turkish Straits",
] as const;

export default function MaritimePage() {
  const [selectedRegion, setSelectedRegion] = useState("Strait of Hormuz");
  const [selectedHistoricalEvent, setSelectedHistoricalEvent] =
    useState<HistoricalEvent | null>(null);
  const [selectedNewsEvent, setSelectedNewsEvent] = useState<MapMarker | null>(
    null,
  );

  return (
    <div className="min-h-screen">
      <main className="relative z-0 p-4 sm:p-6">
        <div className="mx-auto max-w-[1600px]">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-white sm:text-2xl">
                Maritime risk & supply intelligence
              </h1>
            </div>
            <label className="flex flex-col gap-1 text-xs text-[var(--foreground)]/60">
              Chokepoint region
              <select
                value={selectedRegion}
                onChange={(e) => {
                  setSelectedRegion(e.target.value);
                  setSelectedNewsEvent(null);
                  setSelectedHistoricalEvent(null);
                }}
                className="min-w-[200px] rounded-lg border border-[var(--border)] bg-[var(--card-bg)] px-3 py-2 text-sm text-white"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px] xl:items-start">
            <section className="flex min-h-[560px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card-bg)] shadow-lg">
              <GlobalRiskMap
                embedded
                selectedRegion={selectedRegion}
                onHistoricalEventClick={(event) => {
                  setSelectedHistoricalEvent(event);
                  setSelectedNewsEvent(null);
                }}
                onNewsMarkerSelect={(m) => {
                  setSelectedNewsEvent(m);
                  setSelectedHistoricalEvent(null);
                }}
                selectedNewsMarkerId={selectedNewsEvent?.id ?? null}
              />
            </section>

            <aside className="flex max-h-[calc(100vh-6rem)] flex-col gap-4 overflow-y-auto pr-1">
              <CrisisBriefing
                selectedHistoricalEvent={selectedHistoricalEvent}
                selectedNewsEvent={selectedNewsEvent}
                selectedRegion={selectedRegion}
              />
              <TrendingNewsSentiment />
              <ShippingStatus
                selectedHistoricalEvent={selectedHistoricalEvent}
                selectedRegion={selectedRegion}
              />
            </aside>
          </div>
        </div>

        <ChatBot />
      </main>
    </div>
  );
}
