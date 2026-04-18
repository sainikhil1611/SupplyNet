"use client";

import { useMemo, useState, useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L, { DivIcon } from "leaflet";
import "leaflet/dist/leaflet.css";
import { mapApi, isBackendConfigured } from "@/lib/api";
import type { MapDataResponse, MapMarker } from "@/lib/api-types";
import { HISTORICAL_EVENTS, type HistoricalEvent } from "@/lib/historicalEvents";

type MapViewProps = {
  selectedRegion: string;
  onHistoricalEventClick?: (event: HistoricalEvent) => void;
  onNewsMarkerSelect?: (marker: MapMarker) => void;
  selectedNewsMarkerId?: string | null;
};

type MarkerType = "chokepoint" | "conflict" | "weather" | "shipping" | "historical";

type MapFilterId = "all" | "live" | MarkerType;

type MarkerData = MapMarker & {
  historicalEvent?: HistoricalEvent;
};

function newsErrorBadgeLabel(newsError: string): string {
  if (/too many requests|429|rate limit|limited to \d+ requests/i.test(newsError)) {
    return "No headlines (NewsAPI rate limit)";
  }
  if (/NEWS_API_KEY not set|apiKeyInvalid|Invalid API key/i.test(newsError)) {
    return "No headlines (set NEWS_API_KEY)";
  }
  return "No headlines (NewsAPI error)";
}

function isNewsMarker(m: MarkerData): boolean {
  return Boolean(m.articleUrl);
}

type RegionConfig = {
  center: [number, number];
  zoom: number;
  markers: MarkerData[];
};

/** Static reference: chokepoint only — live incidents come from `/api/map/data` (NewsAPI + domain sentiment + Gemini). */
const REGION_CONFIG: Record<string, RegionConfig> = {
  "Strait of Hormuz": {
    center: [26.566, 56.25],
    zoom: 7,
    markers: [
      {
        position: [26.566, 56.25],
        label: "Strait of Hormuz",
        type: "chokepoint",
        description: "Primary maritime chokepoint for Gulf oil transit.",
      },
    ],
  },

  "Bab el-Mandeb": {
    center: [12.7, 43.3],
    zoom: 7,
    markers: [
      {
        position: [12.7, 43.3],
        label: "Bab el-Mandeb",
        type: "chokepoint",
        description: "Strategic Red Sea shipping chokepoint.",
      },
    ],
  },

  "Suez Canal": {
    center: [30.7, 32.35],
    zoom: 7,
    markers: [
      {
        position: [30.7, 32.35],
        label: "Suez Canal",
        type: "chokepoint",
        description: "Major Europe-Asia maritime corridor.",
      },
    ],
  },

  "Panama Canal": {
    center: [9.08, -79.68],
    zoom: 8,
    markers: [
      {
        position: [9.08, -79.68],
        label: "Panama Canal",
        type: "chokepoint",
        description: "Atlantic-Pacific strategic canal route.",
      },
    ],
  },

  "Strait of Malacca": {
    center: [2.5, 101.0],
    zoom: 7,
    markers: [
      {
        position: [2.5, 101.0],
        label: "Strait of Malacca",
        type: "chokepoint",
        description: "High-volume maritime trade corridor in Southeast Asia.",
      },
    ],
  },

  "Turkish Straits": {
    center: [41.2, 29.1],
    zoom: 8,
    markers: [
      {
        position: [41.2, 29.1],
        label: "Bosporus",
        type: "chokepoint",
        description: "Critical passage linking the Black Sea and Mediterranean.",
      },
    ],
  },
};

function getMarkerIcon(type: MarkerType, opts?: { selected?: boolean }): DivIcon {
  const config = {
    chokepoint: { color: "#3b82f6", symbol: "●" },
    conflict: { color: "#ef4444", symbol: "✦" },
    weather: { color: "#f59e0b", symbol: "☁" },
    shipping: { color: "#22c55e", symbol: "■" },
    historical: { color: "#a855f7", symbol: "📅" },
  }[type];

  const ring = opts?.selected ? "0 0 0 3px rgba(250,204,21,0.95)" : "none";

  return L.divIcon({
    html: `
      <div style="
        width: 22px;
        height: 22px;
        border-radius: 9999px;
        background: ${config.color};
        border: 2px solid white;
        box-shadow: 0 0 12px ${config.color}, ${ring};
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-size: 10px;
        font-weight: bold;
      ">
        ${config.symbol}
      </div>
    `,
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

const FILTERS: MapFilterId[] = [
  "all",
  "live",
  "conflict",
  "weather",
  "shipping",
  "historical",
];

// Single overall weather overlay layer
const WEATHER_OVERLAY_URL = `https://maps.openweathermap.org/maps/2.0/weather/PA0/{z}/{x}/{y}?appid=${process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY}`;

export function MapView({
  selectedRegion,
  onHistoricalEventClick,
  onNewsMarkerSelect,
  selectedNewsMarkerId,
}: MapViewProps) {
  const [activeFilter, setActiveFilter] = useState<MapFilterId>("all");
  const [weatherOverlayOn, setWeatherOverlayOn] = useState(false);
  const [realtimeMarkers, setRealtimeMarkers] = useState<MarkerData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [mapMeta, setMapMeta] = useState<MapDataResponse["meta"] | null>(null);

  const config =
    REGION_CONFIG[selectedRegion] ?? REGION_CONFIG["Strait of Hormuz"];

  useEffect(() => {
    setActiveFilter("all");
  }, [selectedRegion]);

  // Filter historical events for current region
  const historicalMarkers: MarkerData[] = useMemo(() => {
    return HISTORICAL_EVENTS
      .filter(event => event.region === selectedRegion)
      .map(event => ({
        position: event.position,
        label: event.title,
        type: "historical" as MarkerType,
        date: `${event.year} (Historical)`,
        severity: event.severity,
        description: event.description,
        riskScore: event.originalRiskScore,
        predictedOilMove: event.originalOilPriceChange,
        historicalEvent: event,
      }));
  }, [selectedRegion]);

  // Fetch real-time markers from backend
  useEffect(() => {
    if (!isBackendConfigured()) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    mapApi
      .getMapData({ region: selectedRegion })
      .then((res) => {
        if (res.markers && Array.isArray(res.markers)) {
          setRealtimeMarkers(res.markers as MarkerData[]);
        }
        setMapMeta(res.meta ?? null);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("Failed to fetch map data:", err);
        setIsLoading(false);
      });
  }, [selectedRegion]);

  // Chokepoint + historical first; live news last so pins render on top and stay clickable.
  const allMarkers = useMemo(() => {
    return [...config.markers, ...historicalMarkers, ...realtimeMarkers];
  }, [config.markers, realtimeMarkers, historicalMarkers]);

  const visibleMarkers = useMemo(() => {
    if (activeFilter === "all") return allMarkers;
    if (activeFilter === "live") {
      return allMarkers.filter((m) => Boolean(m.articleUrl));
    }
    return allMarkers.filter((marker) => marker.type === activeFilter);
  }, [allMarkers, activeFilter]);

  const hasWeatherKey = Boolean(process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY);

  return (
    <div className="relative h-full w-full">
      {/* Marker filters */}
      <div className="absolute left-3 top-3 z-[1000] flex flex-wrap gap-2">
        {FILTERS.map((filter) => {
          const isActive = activeFilter === filter;
          return (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              className={`rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-sm transition ${isActive
                  ? "border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white"
                  : "border-white/10 bg-black/50 text-white/80 hover:bg-black/70"
                }`}
            >
              {filter === "all"
                ? "All"
                : filter === "live"
                  ? "Live news"
                  : filter.charAt(0).toUpperCase() + filter.slice(1)}
            </button>
          );
        })}
      </div>

      {/* Weather toggle */}
      <div className="absolute right-3 top-3 z-[1000] flex items-center gap-2 rounded-xl border border-white/10 bg-black/65 px-3 py-2 text-xs text-white/85 backdrop-blur-sm">
        <span className="font-medium text-white">Weather Overlay</span>
        <button
          type="button"
          onClick={() => setWeatherOverlayOn((prev) => !prev)}
          className={`rounded-full px-3 py-1 font-medium transition ${weatherOverlayOn
              ? "bg-[var(--accent-blue)] text-white"
              : "bg-white/10 text-white/80"
            }`}
        >
          {weatherOverlayOn ? "On" : "Off"}
        </button>
      </div>

      {/* Status badge */}
      <div className="absolute bottom-3 right-3 z-[1000] rounded-full border border-white/10 bg-black/65 px-3 py-1 text-xs text-white/80 backdrop-blur-sm">
        {isLoading ? (
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 animate-spin rounded-full border border-white border-t-transparent" />
            Loading real-time data...
          </span>
        ) : (
          <span>
            {realtimeMarkers.length > 0
              ? `${realtimeMarkers.length} news-backed events`
              : mapMeta?.newsError
                ? newsErrorBadgeLabel(mapMeta.newsError)
                : "No headlines for filter"}
          </span>
        )}
      </div>

      {/* Legend */}
      <div className="absolute bottom-3 left-3 z-[1000] rounded-xl border border-white/10 bg-black/65 px-3 py-2 text-xs text-white/85 backdrop-blur-sm">
        <div className="mb-2 font-semibold text-white">Legend</div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
            Chokepoint
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            Conflict
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Weather
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
            Shipping
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
            Historical Event
          </div>
          <div className="mt-2 border-t border-white/10 pt-2 text-[10px] text-white/55">
            Use <span className="text-white/80">Live news</span> to show only NewsAPI headlines
            (red / amber / green). They draw on top of historical pins.
          </div>
        </div>
      </div>

      <MapContainer
        key={`${selectedRegion}-${activeFilter}-${weatherOverlayOn}`}
        center={config.center}
        zoom={config.zoom}
        scrollWheelZoom={true}
        className="h-full w-full"
        style={{ position: "relative", zIndex: 0 }}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution="&copy; OpenStreetMap contributors &copy; CARTO"
        />

        {weatherOverlayOn && hasWeatherKey ? (
          <TileLayer
            url={WEATHER_OVERLAY_URL}
            opacity={0.42}
            attribution="&copy; OpenWeather"
          />
        ) : null}

        {visibleMarkers.map((marker) => {
          const mid = marker.id ?? `${marker.label}-${marker.position[0]}-${marker.position[1]}`;
          const selected =
            Boolean(selectedNewsMarkerId && marker.id && selectedNewsMarkerId === marker.id);
          return (
          <Marker
            key={mid}
            position={marker.position}
            icon={getMarkerIcon(marker.type, { selected })}
            zIndexOffset={isNewsMarker(marker) ? 900 : marker.type === "historical" ? 300 : 100}
            eventHandlers={
              marker.historicalEvent && onHistoricalEventClick
                ? {
                    click: () => {
                      onHistoricalEventClick(marker.historicalEvent!);
                    },
                  }
                : isNewsMarker(marker) && onNewsMarkerSelect
                  ? {
                      click: () => {
                        onNewsMarkerSelect(marker);
                      },
                    }
                  : undefined
            }
          >
            <Popup>
              <div className="min-w-[200px] space-y-2">
                <div className="text-sm font-semibold">{marker.label}</div>
                <div className="text-xs uppercase tracking-wide text-gray-500">
                  {marker.type}
                  {marker.source ? ` · ${marker.source}` : ""}
                </div>
                {marker.date ? (
                  <div className="text-xs text-gray-600">Date: {marker.date}</div>
                ) : null}
                {marker.severity ? (
                  <div className="text-xs text-gray-600">
                    Severity: {marker.severity}
                  </div>
                ) : null}
                {marker.sentimentLabel != null && marker.sentimentScore != null ? (
                  <div className="text-xs text-gray-600">
                    Sentiment: {marker.sentimentLabel} ({(marker.sentimentScore * 100).toFixed(0)}%)
                  </div>
                ) : null}
                {marker.riskScore != null ? (
                  <div className="text-xs text-gray-600">
                    Risk score: {marker.riskScore}/100
                  </div>
                ) : null}
                {marker.predictedOilMove != null ? (
                  <div className="text-xs text-gray-600">
                    Est. Brent impact magnitude: {marker.predictedOilMove.toFixed(2)} (model scale)
                  </div>
                ) : null}
                {marker.earlyWarnings && marker.earlyWarnings.length > 0 ? (
                  <div className="text-xs text-amber-800">
                    <span className="font-semibold text-amber-900">Early warnings:</span>
                    <ul className="mt-1 list-disc pl-4">
                      {marker.earlyWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {marker.description ? (
                  <div className="text-xs text-gray-700">
                    {marker.description}
                  </div>
                ) : null}
                {marker.articleUrl ? (
                  <a
                    href={marker.articleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs font-medium text-blue-600 hover:underline"
                  >
                    Open source article
                  </a>
                ) : null}
                {marker.historicalEvent && (
                  <button
                    type="button"
                    onClick={() => onHistoricalEventClick?.(marker.historicalEvent!)}
                    className="mt-2 w-full rounded bg-purple-600 px-2 py-1 text-xs font-medium text-white hover:bg-purple-700"
                  >
                    Analyze Current Impact
                  </button>
                )}
              </div>
            </Popup>
          </Marker>
        );})}
      </MapContainer>
    </div>
  );
}
