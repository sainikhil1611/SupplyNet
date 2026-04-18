"use client";

import GSSITimeSeries from "@/components/GSSITimeSeries";
import GSSIForecast from "@/components/GSSIForecast";
import GSSISectorSensitivity from "@/components/GSSISectorSensitivity";
import GSSIInflationImpactChart from "@/components/GSSIInflationImpact";
import GSSISignalsPanel from "@/components/GSSISignalsPanel";
import ChatBot from "@/components/ChatBot";

export default function GSSIHomePage() {
  return (
    <div className="min-h-screen">
      <main className="relative z-0 p-6">
        <div className="mb-8">
          <GSSIForecast hero />
        </div>

        <div className="mb-6">
          <GSSISignalsPanel />
        </div>

        <div className="mb-6">
          <GSSITimeSeries months={120} />
        </div>

        <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <GSSISectorSensitivity />
          <GSSIInflationImpactChart />
        </div>

        <ChatBot />
      </main>
    </div>
  );
}
