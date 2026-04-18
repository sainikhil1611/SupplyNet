"use client";

import { useState, useEffect } from "react";
import { crisisApi, isBackendConfigured } from "@/lib/api";
import type { CrisisBriefingResponse, MapMarker } from "@/lib/api-types";
import type { RiskOilDataPoint } from "@/lib/realTimeOilData";
import { type HistoricalEvent, calculateCurrentImpact } from "@/lib/historicalEvents";
import { getRegionMultiplier } from "@/lib/regionData";

type CrisisBriefingProps = {
  selectedDataPoint?: RiskOilDataPoint | null;
  selectedHistoricalEvent?: HistoricalEvent | null;
  selectedNewsEvent?: MapMarker | null;
  selectedRegion?: string;
};

const defaultBriefing: CrisisBriefingResponse = {
  event: "Tanker Security Incident",
  riskScore: 82,
  predictedImpact: {
    oilPriceChange: "+3.4%",
    supplyChainDisruption: "Moderate",
  },
  topFactors: [
    "Multiple Tanker Reroutes",
    "Surge in News Reports",
    "Military Activity Detected",
  ],
};

function generateBriefingFromDataPoint(dataPoint: RiskOilDataPoint, region: string): CrisisBriefingResponse {
  const regionMultiplier = getRegionMultiplier(region);
  const riskScore = Math.min(95, Math.round(dataPoint.risk * regionMultiplier.risk));
  const oilPriceChange = dataPoint.oilPrice > 75 ? "+" + ((dataPoint.oilPrice - 75) / 75 * 100).toFixed(1) + "%" : "-" + ((75 - dataPoint.oilPrice) / 75 * 100).toFixed(1) + "%";
  
  let event = `${region} Market Conditions`;
  let supplyChainDisruption = "Low";
  let topFactors = ["Normal Trading Activity", "Stable Supply Routes", "Regular Market Conditions"];
  
  if (riskScore > 70) {
    event = `${region} High Risk Alert`;
    supplyChainDisruption = "High";
    topFactors = ["Critical Chokepoint Activity", "Security Concerns", "Supply Route Disruption"];
  } else if (riskScore > 50) {
    event = `${region} Elevated Risk Situation`;
    supplyChainDisruption = "Moderate";
    topFactors = ["Increased Maritime Activity", "Regional Tensions", "Weather Conditions"];
  } else if (riskScore > 30) {
    event = `${region} Moderate Risk Level`;
    supplyChainDisruption = "Low-Moderate";
    topFactors = ["Minor Shipping Delays", "Weather Advisory", "Routine Operations"];
  }
  
  return {
    event: `${event} - ${dataPoint.time}`,
    riskScore,
    predictedImpact: {
      oilPriceChange,
      supplyChainDisruption,
    },
    topFactors,
  };
}

function generateBriefingFromHistoricalEvent(historicalEvent: HistoricalEvent): CrisisBriefingResponse {
  const currentImpact = calculateCurrentImpact(historicalEvent);
  
  return {
    event: historicalEvent.title,
    riskScore: currentImpact.currentRiskScore,
    predictedImpact: {
      oilPriceChange: `+${currentImpact.currentOilPriceChange}%`,
      supplyChainDisruption: historicalEvent.supplyChainDisruption,
    },
    topFactors: currentImpact.adjustmentFactors,
  };
}

function generateBriefingFromNewsMarker(m: MapMarker): CrisisBriefingResponse {
  const risk = m.riskScore ?? 55;
  const oil = m.predictedOilMove ?? 0;
  const oilStr = `${oil >= 0 ? "+" : ""}${oil.toFixed(2)}%`;
  const disruption =
    risk >= 70 ? "High" : risk >= 45 ? "Moderate" : "Low";
  const factors =
    m.earlyWarnings && m.earlyWarnings.length > 0
      ? m.earlyWarnings.slice(0, 3)
      : [
          `Headline ${m.sentimentLabel ?? "neutral"} sentiment`,
          "Maritime / trade headline",
          "Cross-check with spot freight & Brent",
        ];
  return {
    event: m.label.slice(0, 80),
    riskScore: Math.min(98, Math.round(risk)),
    predictedImpact: {
      oilPriceChange: oilStr,
      supplyChainDisruption: disruption,
    },
    topFactors: factors,
  };
}

export default function CrisisBriefing({
  selectedDataPoint,
  selectedHistoricalEvent,
  selectedNewsEvent,
  selectedRegion = "Strait of Hormuz",
}: CrisisBriefingProps) {
  const [briefing, setBriefing] = useState(defaultBriefing);
  const [isHistoricalMode, setIsHistoricalMode] = useState(false);
  const [historicalYear, setHistoricalYear] = useState<number | null>(null);

  useEffect(() => {
    console.log("briefing effect ran", {
      selectedDataPoint,
      selectedHistoricalEvent,
      time: new Date().toISOString()
    });

    if (selectedHistoricalEvent) {
      // Generate briefing from historical event with current economy adjustments
      console.log('CrisisBriefing received historical event:', selectedHistoricalEvent);
      const generatedBriefing = generateBriefingFromHistoricalEvent(selectedHistoricalEvent);
      console.log('Generated briefing from historical event:', generatedBriefing);
      setBriefing(generatedBriefing);
      setIsHistoricalMode(true);
      setHistoricalYear(selectedHistoricalEvent.year);
      return;
    }

    if (selectedNewsEvent) {
      setBriefing(generateBriefingFromNewsMarker(selectedNewsEvent));
      setIsHistoricalMode(false);
      setHistoricalYear(null);
      return;
    }

    if (selectedDataPoint) {
      // Generate briefing from selected data point
      console.log('CrisisBriefing received data point:', selectedDataPoint);
      const generatedBriefing = generateBriefingFromDataPoint(selectedDataPoint, selectedRegion);
      console.log('Generated briefing:', generatedBriefing);
      setBriefing(generatedBriefing);
      setIsHistoricalMode(false);
      setHistoricalYear(null);
      return;
    }
    
    // Fallback to backend API or default
    setIsHistoricalMode(false);
    setHistoricalYear(null);
    if (!isBackendConfigured()) return;
    console.log("getCrisisBriefing called", {
      selectedDataPoint,
      selectedHistoricalEvent,
      time: new Date().toISOString()
    });
    crisisApi
      .getCrisisBriefing({ region: selectedRegion })
      .then(setBriefing)
      .catch(() => {});
  }, [selectedDataPoint, selectedHistoricalEvent, selectedNewsEvent, selectedRegion]);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] backdrop-blur-xl p-4">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Crisis Briefing</h2>
        {selectedNewsEvent && !isHistoricalMode && (
          <span className="text-xs font-medium text-amber-300">News event</span>
        )}
        {selectedDataPoint && !isHistoricalMode && !selectedNewsEvent && (
          <span className="text-xs text-[var(--accent-blue)] font-medium">
            📍 Point Selected
          </span>
        )}
        {isHistoricalMode && (
          <span className="text-xs text-purple-400 font-medium">
            📅 Historical Analysis
          </span>
        )}
      </div>

      {isHistoricalMode && historicalYear && (
        <div className="mb-3 rounded-lg border border-purple-500/30 bg-purple-500/10 p-2">
          <div className="text-xs text-purple-300 font-medium">
            {historicalYear} Event - Analyzing impact in today's economy
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <div className="text-xs text-[var(--foreground)]/60">Event</div>
          <div className="text-sm font-medium text-white">{briefing.event}</div>
        </div>

        <div>
          <div className="text-xs text-[var(--foreground)]/60">Risk Score</div>
          <div className="text-sm font-medium text-white">
            <span className="text-lg font-bold text-[var(--accent-red)]">
              {briefing.riskScore}
            </span>{" "}
            / 100
          </div>
        </div>

        <div>
          <div className="text-xs text-[var(--foreground)]/60 mb-1">
            Predicted Impact
          </div>
          <div className="space-y-1">
            <div className="text-sm font-medium text-[var(--accent-green)]">
              Oil Price Change:{" "}
              <span className="font-bold">
                {briefing.predictedImpact.oilPriceChange}
              </span>
            </div>
            <div className="text-sm font-medium text-[var(--accent-orange)]">
              Supply Chain Disruption:{" "}
              <span className="font-bold">
                {briefing.predictedImpact.supplyChainDisruption}
              </span>
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs text-[var(--foreground)]/60 mb-2">
            {isHistoricalMode ? "Current Economy Adjustments" : "Top Factors"}
          </div>
          <ul className="space-y-1 text-sm text-[var(--foreground)]/90">
            {briefing.topFactors.map((factor, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className={`h-1.5 w-1.5 rounded-full ${isHistoricalMode ? "bg-purple-400" : "bg-[var(--accent-orange)]"}`} />
                {factor}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
