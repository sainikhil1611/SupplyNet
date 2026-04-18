"use client";

import { Globe } from "lucide-react";
import dynamic from "next/dynamic";
import type { HistoricalEvent } from "@/lib/historicalEvents";

const MapComponent = dynamic(
  () => import("./MapView").then((mod) => mod.MapView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[300px] items-center justify-center bg-[#0d1117]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--accent-blue)] border-t-transparent" />
      </div>
    ),
  }
);

import type { MapMarker } from "@/lib/api-types";

type GlobalRiskMapProps = {
  selectedRegion: string;
  onHistoricalEventClick?: (event: HistoricalEvent) => void;
  onNewsMarkerSelect?: (marker: MapMarker) => void;
  selectedNewsMarkerId?: string | null;
  /** When true, skip outer card chrome (parent provides the card). */
  embedded?: boolean;
};

export default function GlobalRiskMap({
  selectedRegion,
  onHistoricalEventClick,
  onNewsMarkerSelect,
  selectedNewsMarkerId,
  embedded,
}: GlobalRiskMapProps) {
  const inner = (
    <>
      {!embedded ? (
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-[var(--accent-blue)]" />
            <h2 className="text-lg font-semibold text-white">Global Risk Map</h2>
          </div>

          <span className="text-sm text-[var(--foreground)]/60">{selectedRegion}</span>
        </div>
      ) : (
        <div className="mb-2 flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-[var(--accent-blue)]" />
            <h2 className="text-base font-semibold text-white">Live news map</h2>
          </div>
          <span className="text-xs text-[var(--foreground)]/55">{selectedRegion}</span>
        </div>
      )}

      <div
        className={`relative z-0 overflow-hidden rounded-lg bg-[#0d1117] ${
          embedded ? "min-h-[480px] h-[min(70vh,620px)]" : "aspect-[4/3] min-h-[300px]"
        }`}
      >
        <MapComponent
          selectedRegion={selectedRegion}
          onHistoricalEventClick={onHistoricalEventClick}
          onNewsMarkerSelect={onNewsMarkerSelect}
          selectedNewsMarkerId={selectedNewsMarkerId}
        />
      </div>
    </>
  );

  if (embedded) {
    return <div className="flex h-full min-h-0 flex-col">{inner}</div>;
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-4">
      {inner}
    </div>
  );
}