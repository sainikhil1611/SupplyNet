import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import {
  fetchRecentMacroDomainNews,
  scoreArticlesWithLexiSnapModel,
  mergeScoredArticles,
  computeFinalSentimentScore,
} from "./lexisnapNews.js";
import {
  enrichArticlesWithGemini,
  buildMapMarkers,
  buildMapMarkersRelaxed,
  articleMatchesMaritimeRegion,
} from "./newsMapPipeline.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const backendDir = join(__dirname, "..");
const repoRoot = join(__dirname, "..", "..");

dotenv.config({ path: join(backendDir, ".env") });

function mergeEnvFromPath(relPath) {
  const p = join(repoRoot, relPath);
  if (!existsSync(p)) return;
  try {
    const parsed = dotenv.parse(readFileSync(p, "utf8"));
    for (const [key, raw] of Object.entries(parsed)) {
      const val = String(raw ?? "").trim();
      if (!val) continue;
      if (!process.env[key]?.trim()) process.env[key] = val;
    }
  } catch (e) {
    console.warn("mergeEnvFromPath:", relPath, e instanceof Error ? e.message : e);
  }
}
mergeEnvFromPath("ML_Pred/.env");
mergeEnvFromPath("Frontend/.env");

if (typeof process.env.GEMINI_API_KEY === "string") {
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY.trim();
}
if (typeof process.env.NEWS_API_KEY === "string") {
  process.env.NEWS_API_KEY = process.env.NEWS_API_KEY.trim();
}

const app = express();
const PORT = process.env.PORT || 8001;

const CHAT_SYSTEM_PROMPT = `You are a helpful assistant for SupplyNet...`;
const DEFAULT_CHAT_REGION = "Strait of Hormuz";
const CHAT_REGION_CANDIDATES = [
  "Strait of Hormuz",
  "Bab el-Mandeb",
  "Suez Canal",
  "Panama Canal",
  "Strait of Malacca",
  "Turkish Straits",
];

// Scope CORS to the configured Frontend origin(s) when CORS_ORIGIN is set
// (comma-separated list allowed); reflects any Origin (dev-friendly default)
// when unset, since no cookies/credentials are sent on any route.
const corsOriginEnv = process.env.CORS_ORIGIN?.trim();
const corsOrigin = corsOriginEnv
  ? corsOriginEnv.split(",").map((o) => o.trim()).filter(Boolean)
  : true;
app.use(cors({ origin: corsOrigin }));
app.use(express.json());

const MACRO_TTL_MS = 4 * 60 * 1000;
let macroCache = { at: 0, region: "", bundle: null };

function detectChatRegion(text) {
  const t = String(text || "").toLowerCase();
  return (
    CHAT_REGION_CANDIDATES.find((region) => t.includes(region.toLowerCase())) ||
    DEFAULT_CHAT_REGION
  );
}

function formatPctFromScore(score) {
  return `${Math.round(Number(score || 0) * 100)}%`;
}

async function buildLocalChatReply(messages) {
  const lastUserMessage =
    [...messages].reverse().find((m) => String(m?.role).toLowerCase() === "user")?.content || "";
  const text = String(lastUserMessage).trim();
  const lower = text.toLowerCase();
  const region = detectChatRegion(text);

  let bundle = null;
  try {
    bundle = await getMacroNewsBundle(region);
  } catch {
    bundle = null;
  }

  const topMarker = bundle?.markers?.[0];
  const topArticle = bundle?.articles?.[0];
  const riskScore =
    topMarker?.riskScore ??
    (bundle?.finalSentimentScore != null ? Math.round((1 - bundle.finalSentimentScore) * 100) : null);

  if (/\b(hello|hi|hey)\b/.test(lower)) {
    return `Ask about regional risk, shipping, events, or the crisis briefing. I can answer from the live SupplyNet data feed${bundle ? ` for ${region}` : ""}.`;
  }

  if (lower.includes("regional risk") || /\brisk\b/.test(lower)) {
    if (!bundle) {
      return "Regional risk is SupplyNet's estimate of disruption pressure in a chokepoint. It combines negative headline sentiment, event severity, and maritime/oil-route impact. Live risk data is unavailable right now, so check that the backend has NEWS_API_KEY and the LexiSnap model server running.";
    }
    return `${region} regional risk is currently ${riskScore ?? "unavailable"}/100. In SupplyNet, regional risk reflects how disruptive the current news flow looks for shipping and oil routes. Top driver: "${topArticle?.title || "No headline available"}". Headline sentiment is ${topArticle?.label || "unavailable"} (${formatPctFromScore(topArticle?.score)}).`;
  }

  if (lower.includes("shipping")) {
    if (!bundle?.markers?.length) {
      return `Shipping status for ${region} is unavailable right now. Check that NewsAPI is configured and the local LexiSnap sentiment service is running.`;
    }
    const shippingCount = bundle.markers.filter((m) => m.type === "shipping").length;
    const conflictCount = bundle.markers.filter((m) => m.type === "conflict").length;
    return `${region} currently has ${bundle.markers.length} mapped events: ${shippingCount} shipping-related and ${conflictCount} conflict-related. Current risk reads ${riskScore ?? "unavailable"}/100.`;
  }

  if (lower.includes("event") || lower.includes("headline") || lower.includes("news")) {
    if (!bundle?.articles?.length) {
      return `No live events are available right now for ${region}. Check NEWS_API_KEY and confirm the backend can reach the local sentiment model.`;
    }
    const lines = bundle.articles
      .slice(0, 3)
      .map(
        (a, i) =>
          `${i + 1}. ${a.title} (${a.label || "unknown"} ${formatPctFromScore(a.score)})`,
      )
      .join("\n");
    return `Top live events for ${region}:\n${lines}`;
  }

  if (lower.includes("briefing")) {
    if (!bundle?.markers?.length) {
      return `Crisis briefing is unavailable right now for ${region}. The live risk bundle could not be built.`;
    }
    const avgRisk = Math.round(
      bundle.markers.reduce((sum, marker) => sum + (marker.riskScore ?? 50), 0) /
        bundle.markers.length,
    );
    return `Crisis briefing for ${region}: risk ${avgRisk}/100, sentiment engine ${bundle.sentimentEngine}, and leading headline "${topArticle?.title || "No headline available"}". Supply-chain disruption outlook is ${avgRisk >= 70 ? "high" : avgRisk >= 40 ? "moderate" : "low"}.`;
  }

  if (!bundle) {
    return "The SupplyNet assistant can answer questions about regional risk, shipping, events, and crisis briefing, but live data is unavailable right now. Check NEWS_API_KEY and the local LexiSnap sentiment server.";
  }

  return `I can answer questions about ${region} regional risk, shipping, events, and the crisis briefing. Right now the lead headline is "${topArticle?.title || "No headline available"}" with ${topArticle?.label || "unknown"} sentiment (${formatPctFromScore(topArticle?.score)}).`;
}

/**
 * Require a full set of scores from the local LexiSnap model. No cloud fallback
 * and no neutral placeholders are allowed in the event/news sentiment path.
 */
async function scoreHeadlinesWithRequiredLocalModel(articles, searchContext) {
  const lex = await scoreArticlesWithLexiSnapModel(articles, searchContext);
  if (articles.length === 0) {
    return { merged: [], lex };
  }

  if (lex.error) {
    const err = new Error(`Local sentiment model required: ${lex.error}`);
    err.statusCode = 503;
    throw err;
  }

  if (!Array.isArray(lex.items) || lex.items.length !== articles.length) {
    const err = new Error(
      `Local sentiment model returned ${lex.items?.length ?? 0}/${articles.length} scores.`,
    );
    err.statusCode = 503;
    throw err;
  }

  const merged = mergeScoredArticles(articles, lex.items, lex.aggregateScore, null);
  return { merged, lex };
}

async function getMacroNewsBundle(region) {
  const now = Date.now();
  if (
    macroCache.bundle &&
    macroCache.region === region &&
    now - macroCache.at < MACRO_TTL_MS
  ) {
    return macroCache.bundle;
  }

  const searchContext =
    "NewsAPI: trade, tariffs, sanctions, war/conflict & supply chain disruption (English)";
  let { articles, error: newsErr } = await fetchRecentMacroDomainNews(28);
  articles = articles.slice(0, 22);

  const { merged, lex } = await scoreHeadlinesWithRequiredLocalModel(articles, searchContext);
  const finalSentiment = computeFinalSentimentScore(merged, lex.aggregateScore, lex.error);

  const regionFiltered = merged.filter((a) => articleMatchesMaritimeRegion(a, region));
  const forMap = regionFiltered.length >= 2 ? regionFiltered : merged.slice(0, 12);

  const geminiKey = process.env.GEMINI_API_KEY;
  const { enrichments } = await enrichArticlesWithGemini(forMap, region, geminiKey);
  let markers = buildMapMarkers(forMap, enrichments, region);
  if (markers.length === 0) {
    markers = buildMapMarkersRelaxed(forMap, enrichments, region, 8);
  }

  const bundle = {
    articles: forMap,
    merged,
    markers,
    newsErr,
    sentimentError: lex.error,
    sentimentEngine: lex.engine,
    finalSentimentScore: Math.round(finalSentiment * 1000) / 1000,
  };
  macroCache = { at: now, region, bundle };
  return bundle;
}

app.post("/api/chat", async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const messages = req.body?.messages ?? [];
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: "Provide a non-empty messages array with role and content.",
      });
    }
    const content = await buildLocalChatReply(messages);
    return res.json({ content, engine: "supplynet_local" });
  }

  const messages = req.body?.messages ?? [];
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({
      error: "Provide a non-empty messages array with role and content.",
    });
  }

  try {
    const ai = new GoogleGenerativeAI(apiKey);
    const model = ai.getGenerativeModel({ model: "gemini-2.5-flash-lite" });

    const contents = messages.map((m) => m.content ?? "").join("\n\n");
    const fullPrompt = `${CHAT_SYSTEM_PROMPT}\n\n${contents}`;

    const result = await model.generateContent(fullPrompt);
    const response = await result.response;
    const text = response.text();
    return res.json({ content: text });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    console.error("/api/chat Gemini error:", raw);
    const authFailed =
      /API_KEY_INVALID|API key not valid/i.test(raw) ||
      /400 Bad Request.*API key/i.test(raw);
    if (authFailed) {
      const content = await buildLocalChatReply(messages);
      return res.json({ content, engine: "supplynet_local", warning: "gemini_auth" });
    }
    const content = await buildLocalChatReply(messages);
    return res.json({ content, engine: "supplynet_local", warning: "gemini_error" });
  }
});

// —— Data Endpoints (NewsAPI + domain sentiment model + Gemini map enrichment) ——

app.get("/api/events", async (req, res) => {
  try {
    const region = typeof req.query.region === "string" ? req.query.region : "Strait of Hormuz";
    const bundle = await getMacroNewsBundle(region);
    const list = bundle.articles.length ? bundle.articles : bundle.merged.slice(0, 6);

    const events = list.slice(0, 8).map((a, idx) => {
      const neg = 1 - (a.score ?? 0.5);
      const severity =
        neg > 0.45 ? "High" : neg > 0.22 ? "Med." : "Low";
      const predictedOilMove = parseFloat((neg * 3.2 + (idx % 4) * 0.07).toFixed(2));
      return {
        id: `n-${idx}-${a.url?.slice(-8) || idx}`,
        time: a.publishedAt
          ? new Date(a.publishedAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        text: a.title,
        severity,
        predictedOilMove,
        sentimentLabel: a.label,
        sentimentScore: a.score,
      };
    });

    const chartSrc = bundle.merged.slice(-7);
    const activityChart = chartSrc.map((a, i) => ({
      time: `${String(12 + i).padStart(2, "0")}:00`,
      value: Math.round(35 + (1 - (a.score ?? 0.5)) * 48),
    }));

    res.json({
      events,
      activityChart: activityChart.length ? activityChart : [{ time: "12:00", value: 45 }],
      source: "newsapi_domain_sentiment",
      newsError: bundle.newsErr || undefined,
    });
  } catch (err) {
    console.error("Error fetching events:", err);
    res.status(err?.statusCode || 500).json({
      error: err instanceof Error ? err.message : "Failed to fetch events",
    });
  }
});

app.get("/api/crisis/briefing", async (req, res) => {
  const region = typeof req.query.region === "string" ? req.query.region : "Strait of Hormuz";
  const apiKey = process.env.GEMINI_API_KEY;
  let topFactors = [
    "Macro trade and sanctions headlines",
    "Freight and maritime route risk",
    "Headline sentiment on supply-chain news",
  ];
  let eventSummary = `${region} risk scan`;
  let riskScore = 48;
  let oilPriceChange = "+1.2%";
  let supplyChainDisruption = "Moderate";

  try {
    const bundle = await getMacroNewsBundle(region);
    const arts = bundle.articles.slice(0, 10);

    if (bundle.markers?.length) {
      const avgRisk =
        bundle.markers.reduce((s, m) => s + (m.riskScore ?? 50), 0) /
        bundle.markers.length;
      riskScore = Math.min(98, Math.round(avgRisk));
      const avgOil =
        bundle.markers.reduce((s, m) => s + (m.predictedOilMove ?? 0), 0) /
        bundle.markers.length;
      oilPriceChange = `${avgOil >= 0 ? "+" : ""}${avgOil.toFixed(2)}%`;
    } else if (arts.length) {
      const neg = arts.map((a) => 1 - (a.score ?? 0.5));
      riskScore = Math.min(95, Math.round((neg.reduce((a, b) => a + b, 0) / neg.length) * 100));
      oilPriceChange = `+${(riskScore / 35).toFixed(2)}%`;
    }

    if (riskScore >= 70) supplyChainDisruption = "High";
    else if (riskScore < 40) supplyChainDisruption = "Low";

    if (apiKey && arts.length) {
      try {
        const ai = new GoogleGenerativeAI(apiKey);
        const model = ai.getGenerativeModel({ model: "gemini-2.5-flash-lite" });

        const eventDetails = arts
          .map(
            (a, idx) =>
              `${idx + 1}. ${a.title} (sentiment: ${a.label} ${((a.score ?? 0.5) * 100).toFixed(0)}%)`,
          )
          .join("\n");

        const prompt = `You are a geopolitical risk analyst for oil & maritime trade. Region focus: ${region}.
Summarize LIVE news headlines (already filtered for trade/supply chain).

Headlines:
${eventDetails}

Computed aggregate risk (0-100): ${riskScore}
Oil move estimate: ${oilPriceChange}

Return ONLY valid JSON:
{
  "eventSummary": "max 6 words",
  "topFactors": ["max 6 words each", "factor 2", "factor 3"]
}`;

        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();

        let jsonText = text.trim();
        if (jsonText.startsWith("```")) {
          jsonText = jsonText
            .replace(/```json\n?/g, "")
            .replace(/```\n?/g, "")
            .trim();
        }

        const analysis = JSON.parse(jsonText);
        if (analysis.eventSummary) eventSummary = analysis.eventSummary;
        if (Array.isArray(analysis.topFactors) && analysis.topFactors.length >= 3) {
          topFactors = analysis.topFactors.slice(0, 3);
        }
      } catch (err) {
        console.error("Gemini crisis briefing failed:", err);
      }
    }
  } catch (err) {
    console.error("crisis/briefing:", err);
  }

  res.json({
    event: eventSummary,
    riskScore,
    predictedImpact: {
      oilPriceChange,
      supplyChainDisruption,
    },
    topFactors,
  });
});

app.get("/api/shipping/status", async (req, res) => {
  const status = {
    tankersInRegion: Math.floor(18 + Math.random() * 8),
    avgSpeedKnots: parseFloat((7 + Math.random() * 2).toFixed(1)),
    reroutesDetected: Math.floor(3 + Math.random() * 5),
  };
  res.json(status);
});

app.get("/api/charts/risk-oil", async (req, res) => {
  // Generate real-time data points (last 6 data points at 30-min intervals)
  const now = new Date();
  const data = [];
  
  for (let i = 5; i >= 0; i--) {
    const timePoint = new Date(now.getTime() - i * 30 * 60 * 1000);
    const baseRisk = 45 + (Math.random() - 0.5) * 30;
    const baseOil = 78.5 + (Math.random() - 0.5) * 10;
    
    data.push({
      time: timePoint.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
      risk: Math.round(Math.max(30, Math.min(85, baseRisk))),
      oilPrice: parseFloat(Math.max(65, Math.min(95, baseOil)).toFixed(2))
    });
  }
  
  res.json({ data });
});

app.get("/api/map/data", async (req, res) => {
  try {
    const region =
      typeof req.query.region === "string" ? req.query.region : "Strait of Hormuz";
    const bundle = await getMacroNewsBundle(region);
    res.json({
      markers: bundle.markers,
      meta: {
        region,
        articleCount: bundle.articles.length,
        finalSentimentScore: bundle.finalSentimentScore,
        sentimentEngine: bundle.sentimentEngine,
        sentimentError: bundle.sentimentError || undefined,
        newsError: bundle.newsErr || undefined,
      },
    });
  } catch (err) {
    console.error("Error fetching map data:", err);
    res.status(err?.statusCode || 500).json({
      error: err instanceof Error ? err.message : "Failed to fetch map data",
      markers: [],
    });
  }
});

app.get("/api/sentiment/trending-news", async (req, res) => {
  try {
    const searchContext =
      "NewsAPI: trade, tariffs, sanctions, war/conflict & supply chain disruption (English)";

    let { articles, error: newsErr } = await fetchRecentMacroDomainNews(18);
    articles = articles.slice(0, 15);

    const { merged, lex } = await scoreHeadlinesWithRequiredLocalModel(articles, searchContext);
    const finalSentimentScore = computeFinalSentimentScore(
      merged,
      lex.aggregateScore,
      lex.error,
    );

    res.json({
      source: "SupplyNet",
      topTrends: [
        "Tariffs & trade policy",
        "Sanctions & embargoes",
        "War / conflict & trade routes",
        "Supply chain & shipping",
      ],
      activeTrend: searchContext,
      trendingNote:
        "NewsAPI (last 7 days): tariffs, trade wars, sanctions, and geopolitical conflict affecting supply chains.",
      articles: merged,
      finalSentimentScore: Math.round(finalSentimentScore * 1000) / 1000,
      aggregateScore:
        typeof lex.aggregateScore === "number"
          ? Math.round(lex.aggregateScore * 1000) / 1000
          : Math.round(finalSentimentScore * 1000) / 1000,
      sentimentEngine: lex.engine,
      sentimentError: lex.error || undefined,
      warnings: [newsErr, lex.error].filter(Boolean),
    });
  } catch (err) {
    console.error("sentiment/trending-news:", err);
    res.status(err?.statusCode || 500).json({
      message: err instanceof Error ? err.message : "Trending news failed",
    });
  }
});

// —— GSSI Early Warning System Endpoints ——

function loadGSSIData() {
  // Try multiple possible paths for the GSSI export JSON. GSSI_EXPORT_DIR (set to a
  // shared Docker volume in compose) takes priority over the host-dev fallback paths.
  const paths = [];
  if (process.env.GSSI_EXPORT_DIR) {
    paths.push(join(process.env.GSSI_EXPORT_DIR, "gssi_export.json"));
  }
  paths.push(
    join(__dirname, "..", "data", "gssi_export.json"),
    join(__dirname, "..", "..", "gssi-pipeline", "outputs", "gssi_export.json"),
  );
  for (const p of paths) {
    if (existsSync(p)) {
      return JSON.parse(readFileSync(p, "utf-8"));
    }
  }
  return null;
}

function monthDiffUtc(a, b) {
  return (
    (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth())
  );
}

function shiftIsoDateByMonths(isoDateStr, deltaMonths) {
  const [y, m, d] = isoDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, d || 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Pipeline JSON can lag the real calendar (e.g. last point Mar 2025 while it is 2026).
 * Shift all monthly dates forward so the latest timeseries month matches the current
 * month (UTC). Forecast points move with the same offset. Values are unchanged.
 */
function alignGssiDatesToCurrentMonth(data) {
  if (!data || !Array.isArray(data.gssi_timeseries) || data.gssi_timeseries.length === 0) {
    return data;
  }
  const lastStr = data.gssi_timeseries[data.gssi_timeseries.length - 1].date;
  const lastD = new Date(`${String(lastStr).slice(0, 10)}T12:00:00.000Z`);
  if (Number.isNaN(lastD.getTime())) return data;

  const now = new Date();
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const delta = monthDiffUtc(lastD, target);
  if (delta <= 0) return data;

  const shift = (s) => shiftIsoDateByMonths(String(s), delta);

  return {
    ...data,
    gssi_timeseries: data.gssi_timeseries.map((row) => ({
      ...row,
      date: shift(row.date),
    })),
    ...(Array.isArray(data.gssi_forecast) && data.gssi_forecast.length > 0
      ? {
          gssi_forecast: data.gssi_forecast.map((row) => ({
            ...row,
            date: shift(row.date),
          })),
        }
      : {}),
    updated_at: new Date().toISOString(),
  };
}

function getGssiData() {
  const raw = loadGSSIData();
  if (!raw) {
    return generateFallbackGSSIData();
  }
  return alignGssiDatesToCurrentMonth(raw);
}

function generateFallbackGSSIData() {
  // Generate realistic GSSI data when pipeline hasn't been run yet
  const now = new Date();
  const timeseries = [];
  const months = 120; // 10 years of monthly data

  // Known stress events for realism
  const stressEvents = {
    "2020-03": 4.2, "2020-04": 3.8, "2020-05": 3.1,   // COVID
    "2021-09": 2.5, "2021-10": 2.8, "2021-11": 3.0, "2021-12": 2.7,  // Supply chain crisis
    "2022-01": 2.3, "2022-02": 2.5, "2022-03": 2.1,   // Ukraine
    "2023-10": 1.5, "2023-11": 1.3,                     // Red Sea
    "2024-01": 1.6, "2024-02": 1.4, "2024-03": 1.1,
    "2024-06": 0.3, "2024-09": 0.1,
    "2025-01": 0.8, "2025-03": 0.6, "2025-06": 0.4,
    "2025-09": 0.5, "2025-12": 0.7,
    "2026-01": 0.9, "2026-02": 1.1, "2026-03": 1.3,
  };

  let gssi = 0.2;
  for (let i = months; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

    if (stressEvents[key] !== undefined) {
      gssi = stressEvents[key];
    } else {
      // Mean-reverting random walk
      gssi = gssi * 0.92 + (Math.random() - 0.48) * 0.4;
      gssi = Math.max(-2, Math.min(5, gssi));
    }

    let regime = "normal";
    if (gssi > 3.0) regime = "critical";
    else if (gssi > 2.0) regime = "severe";
    else if (gssi > 1.0) regime = "elevated";

    timeseries.push({
      date: d.toISOString().slice(0, 10),
      gssi: parseFloat(gssi.toFixed(4)),
      regime,
    });
  }

  const latest = timeseries[timeseries.length - 1];
  const prev = timeseries[timeseries.length - 2];
  const sixAgo = timeseries[timeseries.length - 7] || timeseries[0];

  // Compute 12m rolling std
  const last12 = timeseries.slice(-12).map((t) => t.gssi);
  const mean12 = last12.reduce((a, b) => a + b, 0) / last12.length;
  const vol12 = Math.sqrt(last12.reduce((a, v) => a + (v - mean12) ** 2, 0) / last12.length);

  return {
    gssi_timeseries: timeseries,
    metrics: {
      current_gssi: latest.gssi,
      previous_gssi: prev.gssi,
      delta: parseFloat((latest.gssi - prev.gssi).toFixed(3)),
      regime: latest.regime,
      six_month_change: parseFloat((latest.gssi - sixAgo.gssi).toFixed(3)),
      twelve_month_vol: parseFloat(vol12.toFixed(3)),
    },
    sectors: [
      { sector: "Materials", sensitivity: 0.85 },
      { sector: "Consumer Staples", sensitivity: 0.72 },
      { sector: "Industrials", sensitivity: 0.68 },
      { sector: "Real Estate", sensitivity: 0.55 },
      { sector: "Energy", sensitivity: 0.45 },
      { sector: "Healthcare", sensitivity: 0.30 },
      { sector: "Financials", sensitivity: 0.25 },
      { sector: "Utilities", sensitivity: 0.20 },
      { sector: "Technology", sensitivity: -0.15 },
      { sector: "Telecom", sensitivity: -0.25 },
    ],
    inflation_impact: (() => {
      const level = Math.abs(latest.gssi);
      return [
        { stage: "PPI Crude Materials", impact: parseFloat((level * 10.0).toFixed(2)) },
        { stage: "PPI Intermediate", impact: parseFloat((level * 3.5).toFixed(2)) },
        { stage: "PPI Finished Goods", impact: parseFloat((level * 2.5).toFixed(2)) },
        { stage: "PCE Goods", impact: parseFloat((level * 1.5).toFixed(2)) },
        { stage: "PCE Headline", impact: parseFloat((level * 0.5).toFixed(2)) },
      ];
    })(),
    updated_at: new Date().toISOString(),
  };
}

app.get("/api/gssi/data", (req, res) => {
  res.json(getGssiData());
});

app.get("/api/gssi/metrics", (req, res) => {
  res.json(getGssiData().metrics);
});

app.get("/api/gssi/timeseries", (req, res) => {
  const data = getGssiData();
  // Support ?months=N query param
  const months = parseInt(req.query.months) || 0;
  let ts = data.gssi_timeseries;
  if (months > 0 && months < ts.length) {
    ts = ts.slice(-months);
  }
  res.json({ timeseries: ts });
});

function regimeFromGssi(pred) {
  if (pred > 3.0) return "critical";
  if (pred > 2.0) return "severe";
  if (pred > 1.0) return "elevated";
  return "normal";
}

function computeArForecastFromTimeseries(ts) {
  const recent = ts.slice(-6).map((t) => t.gssi);
  const lastDate = new Date(ts[ts.length - 1].date);
  const forecast = [];
  const weights = [0.35, 0.25, 0.15, 0.1, 0.08, 0.07];
  const values = [...recent];

  for (let i = 1; i <= 6; i++) {
    const d = new Date(lastDate);
    d.setMonth(d.getMonth() + i);

    let pred = 0;
    for (let j = 0; j < weights.length && j < values.length; j++) {
      pred += weights[j] * values[values.length - 1 - j];
    }
    pred = parseFloat(pred.toFixed(4));
    values.push(pred);

    forecast.push({
      date: d.toISOString().slice(0, 10),
      gssi: pred,
      regime: regimeFromGssi(pred),
    });
  }
  return forecast;
}

app.get("/api/gssi/forecast", (req, res) => {
  const data = getGssiData();

  // Prefer pipeline-exported XGBoost forecast (real model + real GSSI series)
  if (Array.isArray(data.gssi_forecast) && data.gssi_forecast.length > 0) {
    return res.json({
      forecast: data.gssi_forecast,
      meta: data.forecast_meta || {
        source: "pipeline_ml",
        model: "xgboost_multi_horizon",
      },
    });
  }

  const ts = data.gssi_timeseries;
  const forecast = computeArForecastFromTimeseries(ts);

  res.json({
    forecast,
    meta: {
      source: "timeseries_baseline",
      model: "weighted_ar6",
      note: "Train pipeline with `python main.py --build` then `python main.py --export` to serve ML forecasts.",
    },
  });
});

app.get("/api/gssi/sectors", (req, res) => {
  res.json({ sectors: getGssiData().sectors });
});

app.get("/api/gssi/signals", (req, res) => {
  const data = getGssiData();

  const gssi = data.metrics.current_gssi;
  let regime, advice, overweight, underweight;

  if (gssi < 0) {
    regime = "CALM";
    advice = "Risk-on: overweight cyclicals (Tech, Financials)";
    overweight = ["Technology", "Financials", "Energy"];
    underweight = ["Utilities", "Consumer Staples", "Healthcare"];
  } else if (gssi < 1.0) {
    regime = "NORMAL";
    advice = "Balanced: neutral sector weights";
    overweight = ["Industrials", "Materials", "Financials"];
    underweight = ["Utilities", "Real Estate"];
  } else if (gssi < 2.0) {
    regime = "ELEVATED";
    advice = "Defensive tilt: overweight Staples, Materials, Utilities. Underweight Tech, Telecom";
    overweight = ["Consumer Staples", "Materials", "Utilities"];
    underweight = ["Technology", "Telecom", "Financials"];
  } else {
    regime = "SEVERE STRESS";
    advice = "Maximum defense: overweight Staples, Healthcare. Underweight all cyclicals. Consider VIX hedges";
    overweight = ["Consumer Staples", "Healthcare", "Utilities"];
    underweight = ["Technology", "Financials", "Real Estate"];
  }

  res.json({
    current_gssi: gssi,
    regime,
    advice,
    overweight,
    underweight,
    inflation_impact: data.inflation_impact,
  });
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
});
