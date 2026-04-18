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
  ReferenceArea,
} from "recharts";
import { TrendingUp, RefreshCw } from "lucide-react";
import { gssiApi, isBackendConfigured } from "@/lib/api";
import type { GSSITimeseriesPoint } from "@/lib/api-types";

type Props = {
  months?: number;
};

export default function GSSITimeSeries({ months = 120 }: Props) {
  const [data, setData] = useState<GSSITimeseriesPoint[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    try {
      if (isBackendConfigured()) {
        const res = await gssiApi.getTimeseries(months);
        setData(res.timeseries);
      }
    } catch {
      // Will show empty state
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [months]);

  const chartData = data.map((d) => ({
    date: d.date,
    gssi: d.gssi,
    label: new Date(d.date).toLocaleDateString("en-US", {
      month: "short",
      year: "2-digit",
    }),
  }));

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-[#534AB7]" />
          <h3 className="text-white font-semibold text-lg">
            GSSI Historical Trend
          </h3>
        </div>
        <button
          onClick={fetchData}
          className="p-1.5 rounded-lg hover:bg-white/5 transition-colors"
        >
          <RefreshCw
            className={`w-4 h-4 text-gray-400 ${loading ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      <p className="text-sm text-gray-400 mb-4">
        Supply chain stress index with regime zones (standard deviations from
        mean)
      </p>

      {loading && data.length === 0 ? (
        <div className="h-[320px] flex items-center justify-center text-gray-500">
          Loading GSSI data...
        </div>
      ) : data.length === 0 ? (
        <div className="h-[320px] flex items-center justify-center text-gray-500">
          No data available. Start the backend server.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={chartData}>
            {/* Regime zones */}
            <ReferenceArea y1={1} y2={2} fill="#f97316" fillOpacity={0.08} />
            <ReferenceArea y1={2} y2={3} fill="#ef4444" fillOpacity={0.08} />
            <ReferenceArea y1={3} y2={6} fill="#dc2626" fillOpacity={0.12} />

            <XAxis
              dataKey="label"
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#374151" }}
              interval={Math.floor(chartData.length / 8)}
            />
            <YAxis
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#374151" }}
              domain={["auto", "auto"]}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#1a1f26",
                border: "1px solid #374151",
                borderRadius: 8,
                color: "#e7e9ea",
                fontSize: 13,
              }}
              formatter={(value) => [Number(value).toFixed(3), "GSSI"]}
              labelFormatter={(label) => label}
            />

            <ReferenceLine
              y={1}
              stroke="#f97316"
              strokeDasharray="4 4"
              strokeOpacity={0.5}
            />
            <ReferenceLine
              y={2}
              stroke="#ef4444"
              strokeDasharray="4 4"
              strokeOpacity={0.5}
            />
            <ReferenceLine
              y={0}
              stroke="#6b7280"
              strokeDasharray="2 4"
              strokeOpacity={0.3}
            />

            <Line
              type="monotone"
              dataKey="gssi"
              stroke="#534AB7"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: "#534AB7" }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}

      {/* Legend */}
      <div className="flex gap-4 mt-3 text-xs text-gray-400">
        <span className="flex items-center gap-1">
          <span className="w-3 h-1.5 rounded bg-orange-500/40 inline-block" />
          Elevated (1-2σ)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-1.5 rounded bg-red-500/40 inline-block" />
          Severe (2-3σ)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-1.5 rounded bg-red-700/50 inline-block" />
          Critical (3σ+)
        </span>
      </div>
    </div>
  );
}
