"use client";

import { useState, useEffect, useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  ReferenceLine,
  Tooltip,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { chartsApi, isBackendConfigured } from "@/lib/api";
import { generateRealTimeOilData, type RiskOilDataPoint } from "@/lib/realTimeOilData";
import { getRegionMultiplier } from "@/lib/regionData";
import type { MapMarker } from "@/lib/api-types";

type RiskOilPriceChartProps = {
  onPointClick?: (dataPoint: RiskOilDataPoint) => void;
  selectedRegion?: string;
  /** When a map news marker is selected, last points shift to reflect event impact. */
  selectedNewsEvent?: MapMarker | null;
};

export default function RiskOilPriceChart({
  onPointClick,
  selectedRegion = "Strait of Hormuz",
  selectedNewsEvent,
}: RiskOilPriceChartProps) {
  const [chartData, setChartData] = useState<RiskOilDataPoint[]>([]);
  const [eventMarker, setEventMarker] = useState<{ time: string; label: string } | undefined>();
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [isUpdating, setIsUpdating] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<RiskOilDataPoint | null>(null);

  // Get region multiplier for adjusting data
  const regionMultiplier = getRegionMultiplier(selectedRegion);

  // Apply region multiplier to data
  const applyRegionMultiplier = (data: RiskOilDataPoint[]): RiskOilDataPoint[] => {
    return data.map(point => ({
      ...point,
      risk: Math.min(95, Math.round(point.risk * regionMultiplier.risk)),
      oilPrice: parseFloat((point.oilPrice * (1 + (regionMultiplier.priceVolatility - 1) * 0.1)).toFixed(2)),
    }));
  };

  const applyNewsImpact = (data: RiskOilDataPoint[]): RiskOilDataPoint[] => {
    if (!selectedNewsEvent || data.length === 0) return data;
    const r = selectedNewsEvent.riskScore ?? 50;
    const oil = selectedNewsEvent.predictedOilMove ?? 0;
    const riskBoost = Math.round((r / 100) * 14);
    return data.map((point, i, arr) => {
      if (i !== arr.length - 1) return point;
      return {
        ...point,
        risk: Math.min(95, point.risk + riskBoost),
        oilPrice: parseFloat((point.oilPrice + oil * 0.12).toFixed(2)),
      };
    });
  };

  const displayData = useMemo(() => {
    return applyNewsImpact(chartData);
  }, [chartData, selectedNewsEvent]);

  const handlePointClick = (dataPoint: RiskOilDataPoint) => {
    console.log('Point clicked:', dataPoint);
    setSelectedPoint(dataPoint);
    onPointClick?.(dataPoint);
  };

  useEffect(() => {
    // Try to load from backend API first
    if (isBackendConfigured()) {
      chartsApi
        .getRiskOilTrend()
        .then((res) => {
          if (res.data?.length) {
            const mapped = res.data.map(d => ({
              ...d,
              timestamp: Date.now()
            }));
            setChartData(applyRegionMultiplier(mapped));
          }
          if (res.eventMarker) setEventMarker(res.eventMarker);
        })
        .catch(() => {
          // Fallback to real-time generated data
          setChartData(applyRegionMultiplier(generateRealTimeOilData(6)));
        });
    } else {
      // Use real-time generated data
      setChartData(applyRegionMultiplier(generateRealTimeOilData(6)));
    }
  }, [selectedRegion]);

  // Update data every 5-8 seconds with real-time prices
  useEffect(() => {
    const updateData = () => {
      setIsUpdating(true);
      
      // Generate new real-time data with region adjustment
      const newData = generateRealTimeOilData(6);
      setChartData(applyRegionMultiplier(newData));
      setLastUpdate(new Date());
      
      setTimeout(() => setIsUpdating(false), 500);
    };

    const getRandomInterval = () => 5000 + Math.random() * 3000; // 5-8 seconds
    
    let timeoutId: NodeJS.Timeout;
    const scheduleNext = () => {
      timeoutId = setTimeout(() => {
        updateData();
        scheduleNext();
      }, getRandomInterval());
    };
    
    scheduleNext();

    return () => clearTimeout(timeoutId);
  }, []);

  const chartSeries = displayData.length ? displayData : chartData;

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-4">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[var(--accent-orange)]" />
          <h2 className="text-lg font-semibold text-white">
            Risk & Oil Price: {selectedRegion}
          </h2>
          {selectedNewsEvent ? (
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
              Adjusted for selected headline
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <div className={`h-2 w-2 rounded-full ${isUpdating ? 'bg-green-500 animate-pulse' : 'bg-green-500'}`} />
          <span className="text-xs text-[var(--text-muted)]">
            Live Data
          </span>
        </div>
      </div>

      <div className="h-48 min-h-[192px] w-full">
        <ResponsiveContainer width="100%" height={192}>
          <LineChart 
            data={chartSeries}
          >
            <XAxis
              dataKey="time"
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              axisLine={{ stroke: "#2f3336" }}
            />
            <YAxis
              domain={[30, 95]}
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              axisLine={{ stroke: "#2f3336" }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--card-bg)",
                border: "1px solid var(--border)",
                borderRadius: "8px",
              }}
              labelStyle={{ color: "#fff" }}
              labelFormatter={(label) => label}
              formatter={(value: any, name: any) => {
                if (typeof value !== 'number') return [value, name];
                return [
                  name === 'oilPrice' ? `$${value.toFixed(2)}` : value.toFixed(0),
                  name === 'oilPrice' ? 'WTI Crude' : 'Risk Level'
                ];
              }}
            />
            {eventMarker && (
              <ReferenceLine
                x={eventMarker.time}
                stroke="#94a3b8"
                strokeDasharray="3 3"
                label={{
                  value: eventMarker.label,
                  position: "top",
                  fill: "#94a3b8",
                  fontSize: 10,
                }}
              />
            )}
            <Line
              type="monotone"
              dataKey="risk"
              stroke="#f97316"
              strokeWidth={2}
              dot={{ 
                r: 4, 
                fill: "#f97316", 
                cursor: "pointer",
                onClick: (e: any, payload: any) => {
                  if (payload && payload.payload) {
                    handlePointClick(payload.payload as RiskOilDataPoint);
                  }
                }
              }}
              activeDot={{ 
                r: 6, 
                cursor: "pointer",
                onClick: (e: any, payload: any) => {
                  if (payload && payload.payload) {
                    handlePointClick(payload.payload as RiskOilDataPoint);
                  }
                }
              }}
              name="Risk Level"
            />
            <Line
              type="monotone"
              dataKey="oilPrice"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={{ 
                r: 4, 
                fill: "#3b82f6", 
                cursor: "pointer",
                onClick: (e: any, payload: any) => {
                  if (payload && payload.payload) {
                    handlePointClick(payload.payload as RiskOilDataPoint);
                  }
                }
              }}
              activeDot={{ 
                r: 6, 
                cursor: "pointer",
                onClick: (e: any, payload: any) => {
                  if (payload && payload.payload) {
                    handlePointClick(payload.payload as RiskOilDataPoint);
                  }
                }
              }}
              name="WTI Crude"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Current Values */}
      {chartSeries.length > 0 && (
        <div className="mt-4 flex items-center justify-around border-t border-[var(--border)] pt-3">
          <div className="text-center">
            <div className="text-xs text-[var(--text-muted)] mb-1">Current WTI Price</div>
            <div className="text-lg font-bold text-[var(--accent-blue)]">
              ${chartSeries[chartSeries.length - 1]?.oilPrice.toFixed(2)}
            </div>
          </div>
          <div className="h-8 w-px bg-[var(--border)]" />
          <div className="text-center">
            <div className="text-xs text-[var(--text-muted)] mb-1">Risk Level</div>
            <div className="text-lg font-bold text-[var(--accent-orange)]">
              {chartSeries[chartSeries.length - 1]?.risk}%
            </div>
          </div>
          <div className="h-8 w-px bg-[var(--border)]" />
          <div className="text-center">
            <div className="text-xs text-[var(--text-muted)] mb-1">{selectedPoint ? 'Selected' : 'Last Update'}</div>
            <div className="text-xs font-medium text-white">
              {selectedPoint ? selectedPoint.time : lastUpdate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
