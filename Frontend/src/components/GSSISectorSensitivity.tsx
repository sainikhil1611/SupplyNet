"use client";

import { useState, useEffect } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  Cell,
  ReferenceLine,
} from "recharts";
import { PieChart } from "lucide-react";
import { gssiApi, isBackendConfigured } from "@/lib/api";
import type { GSSISector } from "@/lib/api-types";

export default function GSSISectorSensitivity() {
  const [sectors, setSectors] = useState<GSSISector[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isBackendConfigured()) {
      setLoading(false);
      return;
    }

    gssiApi
      .getData()
      .then((res) => setSectors(res.sectors))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const chartData = sectors
    .slice()
    .sort((a, b) => b.sensitivity - a.sensitivity);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5">
      <div className="flex items-center gap-2 mb-4">
        <PieChart className="w-5 h-5 text-[#185FA5]" />
        <h3 className="text-white font-semibold text-lg">
          Sector Sensitivity to GSSI
        </h3>
      </div>
      <p className="text-sm text-gray-400 mb-4">
        Cumulative 12-month impulse response to a 1σ GSSI shock
      </p>

      {loading ? (
        <div className="h-[300px] flex items-center justify-center text-gray-500">
          Loading...
        </div>
      ) : chartData.length === 0 ? (
        <div className="h-[300px] flex items-center justify-center text-gray-500">
          No data
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData} layout="vertical" margin={{ left: 10 }}>
            <XAxis
              type="number"
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#374151" }}
            />
            <YAxis
              dataKey="sector"
              type="category"
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#374151" }}
              width={120}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#1a1f26",
                border: "1px solid #374151",
                borderRadius: 8,
                color: "#e7e9ea",
                fontSize: 13,
              }}
              formatter={(value) => [
                Number(value).toFixed(2),
                "Sensitivity",
              ]}
            />
            <ReferenceLine x={0} stroke="#6b7280" />
            <Bar dataKey="sensitivity" radius={[0, 4, 4, 0]}>
              {chartData.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.sensitivity > 0 ? "#ef4444" : "#3b82f6"}
                  fillOpacity={0.7}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
