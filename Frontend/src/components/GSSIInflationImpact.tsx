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
} from "recharts";
import { ArrowDownRight } from "lucide-react";
import { gssiApi, isBackendConfigured } from "@/lib/api";
import type { GSSIInflationImpact } from "@/lib/api-types";

export default function GSSIInflationImpactChart() {
  const [impacts, setImpacts] = useState<GSSIInflationImpact[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isBackendConfigured()) {
      setLoading(false);
      return;
    }

    gssiApi
      .getData()
      .then((res) => setImpacts(res.inflation_impact))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const colors = ["#E24B4A", "#D85A30", "#BA7517", "#639922", "#1D9E75"];

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5">
      <div className="flex items-center gap-2 mb-4">
        <ArrowDownRight className="w-5 h-5 text-[#BA7517]" />
        <h3 className="text-white font-semibold text-lg">
          Inflation Pipeline Impact
        </h3>
      </div>
      <p className="text-sm text-gray-400 mb-4">
        Estimated passthrough effect at current GSSI level (percentage points)
      </p>

      {loading ? (
        <div className="h-[300px] flex items-center justify-center text-gray-500">
          Loading...
        </div>
      ) : impacts.length === 0 ? (
        <div className="h-[300px] flex items-center justify-center text-gray-500">
          No data
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart
            data={impacts}
            layout="vertical"
            margin={{ left: 10 }}
          >
            <XAxis
              type="number"
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#374151" }}
              label={{
                value: "Impact (pp)",
                position: "insideBottom",
                fill: "#6b7280",
                fontSize: 11,
                offset: -5,
              }}
            />
            <YAxis
              dataKey="stage"
              type="category"
              tick={{ fill: "#9ca3af", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#374151" }}
              width={140}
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
                `${Number(value).toFixed(2)} pp`,
                "Impact",
              ]}
            />
            <Bar dataKey="impact" radius={[0, 4, 4, 0]}>
              {impacts.map((_, idx) => (
                <Cell
                  key={idx}
                  fill={colors[idx % colors.length]}
                  fillOpacity={0.75}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
