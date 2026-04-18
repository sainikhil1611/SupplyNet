"use client";

import { useState, useEffect } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { eventsApi, isBackendConfigured } from "@/lib/api";
import type { EventItem, EventActivityPoint } from "@/lib/api-types";
import { getRegionMultiplier, getRegionEvents } from "@/lib/regionData";

const defaultChartData: EventActivityPoint[] = [
  { time: "12:00", value: 45 },
  { time: "13:00", value: 52 },
  { time: "14:00", value: 48 },
  { time: "15:00", value: 58 },
  { time: "16:00", value: 55 },
  { time: "17:00", value: 62 },
  { time: "18:00", value: 68 },
];

type EventFeedProps = {
  selectedRegion?: string;
};

export default function EventFeed({ selectedRegion = "Strait of Hormuz" }: EventFeedProps) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [chartData, setChartData] = useState<EventActivityPoint[]>(defaultChartData);

  // Get region-specific events
  const getRegionSpecificEvents = (region: string): EventItem[] => {
    const regionEventTexts = getRegionEvents(region);
    const multiplier = getRegionMultiplier(region);
    const now = new Date();
    
    return regionEventTexts.slice(0, 4).map((text, i) => {
      const time = new Date(now.getTime() - i * 15 * 60 * 1000);
      const baseRisk = 50;
      const adjustedRisk = Math.min(95, Math.round(baseRisk * multiplier.risk));
      return {
        time: time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text,
        severity: adjustedRisk > 70 ? "High" : adjustedRisk > 50 ? "Med." : "Low",
        predictedOilMove: (Math.random() - 0.3) * multiplier.priceVolatility * 2,
      };
    });
  };

  useEffect(() => {
    const multiplier = getRegionMultiplier(selectedRegion);

    if (isBackendConfigured()) {
      eventsApi
        .getEventFeed({ region: selectedRegion })
        .then((res) => {
          if (res.events?.length) {
            setEvents(res.events);
          } else {
            setEvents(getRegionSpecificEvents(selectedRegion));
          }
          if (res.activityChart?.length) {
            setChartData(
              res.activityChart.map((d) => ({
                ...d,
                value: Math.min(90, Math.round(d.value * multiplier.risk)),
              })),
            );
          } else {
            setChartData(
              defaultChartData.map((d) => ({
                ...d,
                value: Math.min(80, Math.round(d.value * multiplier.risk)),
              })),
            );
          }
        })
        .catch(() => {
          setEvents(getRegionSpecificEvents(selectedRegion));
          setChartData(
            defaultChartData.map((d) => ({
              ...d,
              value: Math.min(80, Math.round(d.value * multiplier.risk)),
            })),
          );
        });
      return;
    }

    setEvents(getRegionSpecificEvents(selectedRegion));
    setChartData(
      defaultChartData.map((d) => ({
        ...d,
        value: Math.min(80, Math.round(d.value * multiplier.risk)),
      })),
    );
  }, [selectedRegion]);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-4">
      <h2 className="mb-4 text-lg font-semibold text-white">Event Feed: {selectedRegion}</h2>

      <div className="space-y-4">
        {events.map((event, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)]/50 bg-[var(--surface-inset)] p-3 backdrop-blur-sm transition-colors hover:bg-[var(--surface-inset-hover)]"
          >
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-[var(--foreground)]/70">
                {event.time}
              </span>
              <span className="text-sm text-white">{event.text}</span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span
                className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
                  event.severity === "High"
                    ? "bg-[var(--accent-red)]/20 text-[var(--accent-red)]"
                    : "bg-[var(--accent-orange)]/20 text-[var(--accent-orange)]"
                }`}
              >
                {event.severity}
              </span>
              {event.predictedOilMove !== undefined && (
                <span className={`text-[10px] font-semibold tracking-wider ${event.predictedOilMove > 0 ? "text-red-400" : event.predictedOilMove < 0 ? "text-green-400" : "text-gray-400"}`}>
                  {event.predictedOilMove > 0 ? "+" : ""}{event.predictedOilMove.toFixed(2)}% OIL
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 h-24 min-h-[96px] w-full">
        <ResponsiveContainer width="100%" height={96}>
          <LineChart data={chartData}>
            <XAxis
              dataKey="time"
              tick={{ fill: "#94a3b8", fontSize: 10 }}
              axisLine={{ stroke: "#2f3336" }}
            />
            <YAxis
              hide
              domain={[30, 80]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#1a1f26",
                border: "1px solid #2f3336",
                borderRadius: "8px",
              }}
              labelStyle={{ color: "#fff" }}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
