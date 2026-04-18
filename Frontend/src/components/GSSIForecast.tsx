"use client";

import { useState, useEffect } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  ReferenceLine,
  Area,
  ComposedChart,
} from "recharts";
import { Activity } from "lucide-react";
import { gssiApi, isBackendConfigured } from "@/lib/api";
import type {
  GSSITimeseriesPoint,
  GSSIForecastPoint,
  GSSIForecastMeta,
  GSSIDataResponse,
} from "@/lib/api-types";
import { PipelineDataStrip } from "@/components/PipelineDataStrip";

type GSSIForecastProps = {
  /** Larger hero layout for dashboard lead section */
  hero?: boolean;
};

export default function GSSIForecast({ hero = false }: GSSIForecastProps) {
  const [historical, setHistorical] = useState<GSSITimeseriesPoint[]>([]);
  const [forecast, setForecast] = useState<GSSIForecastPoint[]>([]);
  const [meta, setMeta] = useState<GSSIForecastMeta | null>(null);
  const [pipelineData, setPipelineData] = useState<GSSIDataResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isBackendConfigured()) {
      setLoading(false);
      return;
    }

    Promise.all([
      gssiApi.getTimeseries(36),
      gssiApi.getForecast(),
      gssiApi.getData().catch(() => null as GSSIDataResponse | null),
    ])
      .then(([tsRes, fcRes, dataRes]) => {
        setHistorical(tsRes.timeseries);
        setForecast(fcRes.forecast);
        setMeta(fcRes.meta ?? null);
        setPipelineData(dataRes);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Merge historical (last 36 months) and forecast for chart
  const chartData = [
    ...historical.map((d) => ({
      date: d.date,
      label: new Date(d.date).toLocaleDateString("en-US", {
        month: "short",
        year: "2-digit",
      }),
      historical: d.gssi,
      forecast: null as number | null,
    })),
    ...forecast.map((d) => ({
      date: d.date,
      label: new Date(d.date).toLocaleDateString("en-US", {
        month: "short",
        year: "2-digit",
      }),
      historical: null as number | null,
      forecast: d.gssi,
    })),
  ];

  // Connect the lines: add forecast start point from last historical
  if (historical.length > 0 && forecast.length > 0) {
    const lastHist = historical[historical.length - 1];
    const bridgeIdx = historical.length - 1;
    if (chartData[bridgeIdx]) {
      chartData[bridgeIdx].forecast = lastHist.gssi;
    }
  }

  const isMlPipeline =
    meta?.source === "pipeline_ml" || meta?.model === "xgboost_multi_horizon";

  const chartH = hero ? 320 : 280;

  const shellClass = hero
    ? "rounded-2xl border border-[var(--accent-orange)]/35 bg-[var(--card-bg)] backdrop-blur-xl p-6 shadow-[0_0_60px_-12px_rgba(249,115,22,0.35)]"
    : "rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5";

  return (
    <div className={shellClass}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Activity
              className={`text-[#D85A30] ${hero ? "h-7 w-7" : "h-5 w-5"}`}
            />
            <h3
              className={`text-white font-semibold ${hero ? "text-2xl tracking-tight" : "text-lg"}`}
            >
              GSSI forecast — next 6 months
            </h3>
          </div>
        </div>
        {meta && (
          <div className="flex flex-col items-start gap-1 shrink-0">
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                isMlPipeline
                  ? "bg-[var(--accent-orange)]/20 text-[var(--accent-orange)] border border-[var(--accent-orange)]/30"
                  : "bg-white/10 text-gray-300 border border-white/10"
              }`}
            >
              {isMlPipeline ? "Model: XGBoost (pipeline)" : "Model: AR baseline"}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          {loading ? (
            <div
              className="flex items-center justify-center text-gray-500"
              style={{ height: chartH }}
            >
              Loading forecast...
            </div>
          ) : chartData.length === 0 ? (
            <div
              className="flex items-center justify-center text-gray-500"
              style={{ height: chartH }}
            >
              No data available
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={chartH}>
              <ComposedChart data={chartData}>
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#9ca3af", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#374151" }}
                  interval={Math.floor(chartData.length / 6)}
                />
                <YAxis
                  tick={{ fill: "#9ca3af", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#374151" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1a1f26",
                    border: "1px solid #374151",
                    borderRadius: 8,
                    color: "#e7e9ea",
                    fontSize: 13,
                  }}
                  formatter={(value, name) => {
                    if (value == null) return ["-", String(name)];
                    return [Number(value).toFixed(3), String(name) === "historical" ? "Historical" : "Forecast"];
                  }}
                />

                <ReferenceLine
                  y={1}
                  stroke="#f97316"
                  strokeDasharray="4 4"
                  strokeOpacity={0.4}
                />
                <ReferenceLine
                  y={2}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  strokeOpacity={0.4}
                />

                <Line
                  type="monotone"
                  dataKey="historical"
                  stroke="#534AB7"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  stroke="#D85A30"
                  strokeWidth={2}
                  strokeDasharray="6 3"
                  dot={{ r: 3, fill: "#D85A30" }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Forecast summary sidebar */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-300 mb-3">
            Forecast Summary
          </p>
          {forecast.map((f) => {
            const d = new Date(f.date);
            const label = d.toLocaleDateString("en-US", {
              month: "short",
              year: "numeric",
            });
            const color =
              f.gssi < 1
                ? "text-green-400"
                : f.gssi < 2
                  ? "text-yellow-400"
                  : "text-red-400";
            const dot =
              f.gssi < 1 ? "bg-green-500" : f.gssi < 2 ? "bg-yellow-500" : "bg-red-500";

            return (
              <div
                key={f.date}
                className="flex items-center justify-between py-1.5 px-2 rounded-lg bg-white/[0.02]"
              >
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${dot}`} />
                  <span className="text-sm text-gray-300">{label}</span>
                </div>
                <span className={`text-sm font-mono font-medium ${color}`}>
                  {f.gssi.toFixed(2)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {!loading && (
        <PipelineDataStrip
          updatedAt={pipelineData?.updated_at}
          forecastMeta={pipelineData?.forecast_meta}
          noBackend={!isBackendConfigured()}
          loadError={isBackendConfigured() && pipelineData === null}
        />
      )}
    </div>
  );
}
