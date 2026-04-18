"use client";

import type {
  EventFeedResponse,
  CrisisBriefingResponse,
  ShippingStatusResponse,
  RiskOilChartResponse,
  MapDataResponse,
  ApiError,
  GSSIDataResponse,
  GSSIForecastResponse,
  GSSISignals,
  TrendingNewsSentimentResponse,
} from "./api-types";

/**
 * Backend base URL. Set NEXT_PUBLIC_API_URL in .env to point to your backend.
 * If unset, API calls will fail (use mock/localStorage until backend is ready).
 */
export const API_BASE_URL =
  typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL
    ? process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "")
    : "";

export function isBackendConfigured(): boolean {
  return Boolean(API_BASE_URL);
}

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: T | ApiError;
  try {
    data = text ? (JSON.parse(text) as T | ApiError) : ({} as T);
  } catch {
    throw { message: res.statusText || "Request failed", status: res.status };
  }
  if (!res.ok) {
    const err = data as ApiError;
    throw {
      message: err?.message || res.statusText || "Request failed",
      status: res.status,
      code: err?.code,
    };
  }
  return data as T;
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  return handleResponse<T>(res);
}

// —— Dashboard (optional query params if your backend supports region/time) ——

export const eventsApi = {
  async getEventFeed(params?: {
    region?: string;
    from?: string;
    to?: string;
  }): Promise<EventFeedResponse> {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    const path = q ? `/api/events?${q}` : "/api/events";
    return request<EventFeedResponse>(path);
  },
};

export const crisisApi = {
  async getCrisisBriefing(params?: {
    region?: string;
  }): Promise<CrisisBriefingResponse> {
    const q = params?.region
      ? `?${new URLSearchParams({ region: params.region })}`
      : "";
    return request<CrisisBriefingResponse>(`/api/crisis/briefing${q}`);
  },
};

export const shippingApi = {
  async getShippingStatus(params?: {
    region?: string;
  }): Promise<ShippingStatusResponse> {
    const q = params?.region
      ? `?${new URLSearchParams({ region: params.region })}`
      : "";
    return request<ShippingStatusResponse>(`/api/shipping/status${q}`);
  },
};

export const chartsApi = {
  async getRiskOilTrend(params?: {
    region?: string;
    from?: string;
    to?: string;
  }): Promise<RiskOilChartResponse> {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    const path = q ? `/api/charts/risk-oil?${q}` : "/api/charts/risk-oil";
    return request<RiskOilChartResponse>(path);
  },
};

export const mapApi = {
  async getMapData(params?: {
    region?: string;
  }): Promise<MapDataResponse> {
    const q = params?.region
      ? `?${new URLSearchParams({ region: params.region })}`
      : "";
    return request<MapDataResponse>(`/api/map/data${q}`);
  },
};

// —— GSSI Early Warning System ——

export const gssiApi = {
  async getData(): Promise<GSSIDataResponse> {
    return request<GSSIDataResponse>("/api/gssi/data");
  },

  async getForecast(): Promise<GSSIForecastResponse> {
    return request<GSSIForecastResponse>("/api/gssi/forecast");
  },

  async getSignals(): Promise<GSSISignals> {
    return request<GSSISignals>("/api/gssi/signals");
  },

  async getTimeseries(months?: number): Promise<{ timeseries: GSSIDataResponse["gssi_timeseries"] }> {
    const params = months ? `?months=${months}` : "";
    return request<{ timeseries: GSSIDataResponse["gssi_timeseries"] }>(`/api/gssi/timeseries${params}`);
  },
};

export const trendingNewsApi = {
  async getTrendingNews(): Promise<TrendingNewsSentimentResponse> {
    return request<TrendingNewsSentimentResponse>("/api/sentiment/trending-news");
  },
};

/** Single export for all backend endpoints. */
export const api = {
  events: eventsApi,
  crisis: crisisApi,
  shipping: shippingApi,
  charts: chartsApi,
  map: mapApi,
  gssi: gssiApi,
  trendingNews: trendingNewsApi,
};
