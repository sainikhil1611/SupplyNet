export {
  api,
  eventsApi,
  crisisApi,
  shippingApi,
  chartsApi,
  mapApi,
  gssiApi,
  trendingNewsApi,
  API_BASE_URL,
  isBackendConfigured,
} from "./api";
export type {
  EventItem,
  EventActivityPoint,
  EventFeedResponse,
  CrisisBriefingResponse,
  ShippingStatusResponse,
  RiskOilPoint,
  RiskOilChartResponse,
  MapAlert,
  MapShip,
  MapDataResponse,
  MapMarker,
  NewsSentimentArticle,
  TrendingNewsSentimentResponse,
  ApiError,
  GSSITimeseriesPoint,
  GSSIMetrics,
  GSSISector,
  GSSIInflationImpact,
  GSSIDataResponse,
  GSSIForecastPoint,
  GSSIForecastResponse,
  GSSISignals,
} from "./api-types";

export {
  parseOilPredictions,
  generateRealisticPredictions,
  formatPercentage,
  getPredictionSummary,
  predictionsToChartData,
} from "./oilPredictions";

export type { OilPrediction } from "./oilPredictions";

export {
  generateRealTimeOilData,
  getCurrentOilPrice,
  getCurrentRisk,
  simulateEventImpact,
  resetOilData,
  fetchRealOilPrice,
} from "./realTimeOilData";

export type { RiskOilDataPoint } from "./realTimeOilData";
