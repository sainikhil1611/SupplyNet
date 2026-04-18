/**
 * Shared types for backend API request/response.
 * Align with your backend DTOs; adjust field names as needed.
 */

// —— Event Feed ——
export interface EventItem {
  id?: string;
  time: string;
  text: string;
  severity: "High" | "Med." | "Low";
  predictedOilMove?: number;
  sentimentLabel?: string;
  sentimentScore?: number;
}

export interface EventActivityPoint {
  time: string;
  value: number;
}

export interface EventFeedResponse {
  events: EventItem[];
  activityChart: EventActivityPoint[];
  source?: string;
  newsError?: string;
}

// —— Crisis Briefing ——
export interface CrisisBriefingResponse {
  event: string;
  riskScore: number;
  predictedImpact: {
    oilPriceChange: string;
    supplyChainDisruption: string;
  };
  topFactors: string[];
}

// —— Shipping Status ——
export interface ShippingStatusResponse {
  tankersInRegion: number;
  avgSpeedKnots: number;
  reroutesDetected: number;
}

// —— Risk & Oil Price Chart ——
export interface RiskOilPoint {
  time: string;
  risk: number;
  oilPrice: number;
}

export interface RiskOilChartResponse {
  data: RiskOilPoint[];
  eventMarker?: { time: string; label: string };
}

// —— Trending news + domain sentiment (backend: /api/sentiment/trending-news) ——
export interface NewsSentimentArticle {
  title: string;
  url: string;
  publishedAt: string;
  snippet: string;
  source: string;
  score: number;
  label: "positive" | "neutral" | "negative";
}

export interface TrendingNewsSentimentResponse {
  source: string;
  topTrends: string[];
  activeTrend: string;
  trendingNote?: string;
  articles: NewsSentimentArticle[];
  finalSentimentScore: number;
  aggregateScore: number;
  sentimentEngine: string;
  sentimentError?: string;
  warnings?: string[];
}

// —— Map ——
export interface MapAlert {
  id: string;
  type: "security" | "storm" | "military";
  position: [number, number];
  label: string;
  description?: string;
  riskScore?: number;
  confidence?: number;
  icon?: string;
}

export interface MapShip {
  id: string;
  position: [number, number];
  type: "tanker" | "cargo";
}

export interface MapMarker {
  id?: string;
  position: [number, number];
  label: string;
  type: "conflict" | "weather" | "shipping" | "chokepoint" | "historical";
  date?: string;
  severity?: "low" | "medium" | "high";
  description?: string;
  riskScore?: number;
  predictedOilMove?: number;
  articleUrl?: string;
  source?: string;
  sentimentScore?: number;
  sentimentLabel?: string;
  earlyWarnings?: string[];
  region?: string;
}

export interface MapDataResponse {
  center?: [number, number];
  zoom?: number;
  alerts?: MapAlert[];
  ships?: MapShip[];
  markers?: MapMarker[];
  meta?: {
    region?: string;
    articleCount?: number;
    finalSentimentScore?: number;
    sentimentEngine?: string;
    sentimentError?: string;
    newsError?: string;
  };
}

// —— GSSI Early Warning System ——
export interface GSSITimeseriesPoint {
  date: string;
  gssi: number;
  regime: "normal" | "elevated" | "severe" | "critical";
}

export interface GSSIMetrics {
  current_gssi: number;
  previous_gssi: number;
  delta: number;
  regime: string;
  six_month_change: number;
  twelve_month_vol: number;
}

export interface GSSISector {
  sector: string;
  sensitivity: number;
}

export interface GSSIInflationImpact {
  stage: string;
  impact: number;
}

export interface GSSIDataResponse {
  gssi_timeseries: GSSITimeseriesPoint[];
  metrics: GSSIMetrics;
  sectors: GSSISector[];
  inflation_impact: GSSIInflationImpact[];
  updated_at: string;
  /** Present when `python main.py --export` ran after `--build` (pipeline ML forecast). */
  forecast_meta?: GSSIForecastMeta;
  gssi_forecast?: GSSIForecastPoint[];
}

export interface GSSIForecastPoint {
  date: string;
  gssi: number;
  regime: string;
}

export interface GSSIForecastMeta {
  source: string;
  model?: string | null;
  horizons_months?: number[];
  interpolation?: string;
  note?: string;
}

export interface GSSIForecastResponse {
  forecast: GSSIForecastPoint[];
  meta?: GSSIForecastMeta;
}

export interface GSSISignals {
  current_gssi: number;
  regime: string;
  advice: string;
  overweight: string[];
  underweight: string[];
  inflation_impact: GSSIInflationImpact[];
}

// —— Generic API error ——
export interface ApiError {
  message: string;
  status?: number;
  code?: string;
}
