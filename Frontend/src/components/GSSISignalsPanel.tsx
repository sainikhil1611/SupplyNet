"use client";

import { useState, useEffect } from "react";
import { Shield, TrendingUp, TrendingDown, AlertTriangle } from "lucide-react";
import { gssiApi, isBackendConfigured } from "@/lib/api";
import type { GSSISignals, GSSIMetrics, GSSIDataResponse } from "@/lib/api-types";
import { PipelineDataStrip } from "@/components/PipelineDataStrip";

export default function GSSISignalsPanel() {
  const [signals, setSignals] = useState<GSSISignals | null>(null);
  const [metrics, setMetrics] = useState<GSSIMetrics | null>(null);
  const [pipelineSource, setPipelineSource] =
    useState<GSSIDataResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isBackendConfigured()) {
      setLoading(false);
      return;
    }

    Promise.all([gssiApi.getSignals(), gssiApi.getData()])
      .then(([sig, data]) => {
        setSignals(sig);
        setMetrics(data.metrics);
        setPipelineSource(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5">
        <div className="h-[200px] flex items-center justify-center text-gray-500">
          Loading signals...
        </div>
      </div>
    );
  }

  if (!signals || !metrics) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5">
        <div className="h-[200px] flex items-center justify-center text-gray-500">
          No data available
        </div>
        <PipelineDataStrip
          noBackend={!isBackendConfigured()}
          loadError={isBackendConfigured()}
        />
      </div>
    );
  }

  const regimeConfig: Record<
    string,
    { bg: string; border: string; text: string; icon: React.ReactNode }
  > = {
    CALM: {
      bg: "bg-green-500/10",
      border: "border-green-500/30",
      text: "text-green-400",
      icon: <TrendingDown className="w-5 h-5 text-green-400" />,
    },
    NORMAL: {
      bg: "bg-blue-500/10",
      border: "border-blue-500/30",
      text: "text-blue-400",
      icon: <Shield className="w-5 h-5 text-blue-400" />,
    },
    ELEVATED: {
      bg: "bg-yellow-500/10",
      border: "border-yellow-500/30",
      text: "text-yellow-400",
      icon: <AlertTriangle className="w-5 h-5 text-yellow-400" />,
    },
    "SEVERE STRESS": {
      bg: "bg-red-500/10",
      border: "border-red-500/30",
      text: "text-red-400",
      icon: <AlertTriangle className="w-5 h-5 text-red-400" />,
    },
  };

  const rc = regimeConfig[signals.regime] || regimeConfig["NORMAL"];

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-5 space-y-5">
      <div className="flex items-center gap-2">
        <Shield className="w-5 h-5 text-[#639922]" />
        <h3 className="text-white font-semibold text-lg">Portfolio Signals</h3>
      </div>

      {/* Metrics row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-lg bg-white/[0.03] p-3 text-center">
          <p className="text-xs text-gray-400">Current GSSI</p>
          <p className="text-xl font-mono font-bold text-white">
            {metrics.current_gssi.toFixed(2)}
          </p>
          <p
            className={`text-xs font-mono ${metrics.delta >= 0 ? "text-red-400" : "text-green-400"}`}
          >
            {metrics.delta >= 0 ? "+" : ""}
            {metrics.delta.toFixed(2)}
          </p>
        </div>
        <div className="rounded-lg bg-white/[0.03] p-3 text-center">
          <p className="text-xs text-gray-400">6M Change</p>
          <p
            className={`text-xl font-mono font-bold ${metrics.six_month_change >= 0 ? "text-red-400" : "text-green-400"}`}
          >
            {metrics.six_month_change >= 0 ? "+" : ""}
            {metrics.six_month_change.toFixed(2)}
          </p>
        </div>
        <div className="rounded-lg bg-white/[0.03] p-3 text-center">
          <p className="text-xs text-gray-400">12M Volatility</p>
          <p className="text-xl font-mono font-bold text-white">
            {metrics.twelve_month_vol.toFixed(2)}
          </p>
        </div>
        <div className="rounded-lg bg-white/[0.03] p-3 text-center">
          <p className="text-xs text-gray-400">Regime</p>
          <p className={`text-lg font-bold ${rc.text}`}>
            {signals.regime}
          </p>
        </div>
      </div>

      {/* Regime alert */}
      <div className={`rounded-lg ${rc.bg} border ${rc.border} p-4`}>
        <div className="flex items-center gap-2 mb-2">
          {rc.icon}
          <span className={`font-semibold ${rc.text}`}>{signals.regime}</span>
        </div>
        <p className="text-sm text-gray-300">{signals.advice}</p>
      </div>

      {/* Overweight / Underweight */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-sm font-medium text-green-400 mb-2 flex items-center gap-1">
            <TrendingUp className="w-4 h-4" /> Overweight
          </p>
          <div className="space-y-1.5">
            {signals.overweight.map((s) => (
              <div
                key={s}
                className="text-sm py-1.5 px-3 rounded-md bg-green-500/10 text-green-300 border border-green-500/20"
              >
                {s}
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-red-400 mb-2 flex items-center gap-1">
            <TrendingDown className="w-4 h-4" /> Underweight
          </p>
          <div className="space-y-1.5">
            {signals.underweight.map((s) => (
              <div
                key={s}
                className="text-sm py-1.5 px-3 rounded-md bg-red-500/10 text-red-300 border border-red-500/20"
              >
                {s}
              </div>
            ))}
          </div>
        </div>
      </div>

      <PipelineDataStrip
        updatedAt={pipelineSource?.updated_at}
        forecastMeta={pipelineSource?.forecast_meta}
        noBackend={!isBackendConfigured()}
        loadError={false}
      />
    </div>
  );
}
