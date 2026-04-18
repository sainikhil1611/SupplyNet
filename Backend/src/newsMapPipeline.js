/**
 * Map markers from NewsAPI + domain sentiment + Gemini geocoding / risk fields.
 */

import { GoogleGenerativeAI } from "@google/generative-ai";

export const LOCATION_MAP = {
  Iran: [32.4279, 53.688],
  "United States": [37.0902, -95.7129],
  "Saudi Arabia": [23.8859, 45.0792],
  "United Arab Emirates": [23.4241, 53.8478],
  China: [35.8617, 104.1954],
  Russia: [61.524, 105.3188],
  Oman: [21.4735, 55.9754],
  Qatar: [25.3548, 51.1839],
  Yemen: [15.5527, 48.5164],
  Iraq: [33.2232, 43.6793],
  Israel: [31.0461, 34.8516],
  Syria: [34.8021, 38.9968],
  Egypt: [26.8206, 30.8025],
  Somalia: [5.1521, 46.1996],
  Ethiopia: [9.145, 40.4897],
  Djibouti: [11.8251, 42.5903],
  Panama: [8.538, -80.7821],
  Turkey: [38.9637, 35.2433],
  Singapore: [1.3521, 103.8198],
  Malaysia: [4.2105, 101.9758],
  Indonesia: [0.7893, 113.9213],
  Ukraine: [48.3794, 31.1656],
  Taiwan: [23.6978, 120.9605],
  India: [20.5937, 78.9629],
  "United Kingdom": [55.3781, -3.436],
};

export const REGION_CENTER_MAP = {
  "Strait of Hormuz": [26.566, 56.25],
  "Bab el-Mandeb": [12.7, 43.3],
  "Suez Canal": [30.7, 32.35],
  "Panama Canal": [9.08, -79.68],
  "Strait of Malacca": [2.5, 101.0],
  "Turkish Straits": [41.2, 29.1],
  "Middle East": [29.0, 48.0],
  "North America": [45.0, -100.0],
  Asia: [34.0, 100.0],
  Europe: [54.0, 15.0],
};

/** Heuristic: does headline/snippet relate to selected maritime corridor? */
const REGION_KEYWORDS = {
  "Strait of Hormuz": [
    /\bhormuz\b/i,
    /\bpersian gulf\b/i,
    /\barabian gulf\b/i,
    /\bgulf of oman\b/i,
    /\biran\b/i,
    /\boman\b/i,
    /\buae\b/i,
    /\bunited arab emirates\b/i,
    /\b(qatar|kuwait|bahrain|saudi)/i,
    /\bopec\b/i,
    /\b(sanctions|embargo).{0,40}(iran|oil)/i,
  ],
  "Bab el-Mandeb": [
    /\bred sea\b/i,
    /\bbab el[- ]?mandeb\b/i,
    /\bhouthi/i,
    /\byemen\b/i,
    /\bdjibouti\b/i,
    /\beritrea\b/i,
    /\bsuez.{0,30}red/i,
  ],
  "Suez Canal": [/\bsuez\b/i, /\begypt\b/i, /\bmediterranean.{0,40}(shipping|canal)/i],
  "Panama Canal": [/\bpanama\b/i, /\bisthmus\b/i],
  "Strait of Malacca": [/\bmalacca\b/i, /\bsingapore strait\b/i, /\bindonesia\b/i, /\bmalaysia\b/i],
  "Turkish Straits": [/\bbosphor/i, /\bdardanelles\b/i, /\bturkish strait/i, /\bblack sea\b/i, /\bturkey\b/i, /\btürkiye\b/i],
};

function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

function jitterAround(center, seed) {
  const h = parseInt(seed.slice(0, 8), 36) || 1;
  const a = (h % 1000) / 1000 - 0.5;
  const b = ((h >> 3) % 1000) / 1000 - 0.5;
  return [center[0] + a * 0.9, center[1] + b * 1.1];
}

export function articleMatchesMaritimeRegion(article, region) {
  const rules = REGION_KEYWORDS[region];
  if (!rules) return true;
  const blob = `${article.title || ""} ${article.snippet || ""}`;
  return rules.some((rx) => rx.test(blob));
}

function fallbackEnrichment(articles, region) {
  const center = REGION_CENTER_MAP[region] || REGION_CENTER_MAP["Middle East"];
  return articles.map((a, i) => {
    const h = parseInt(simpleHash((a.url || "") + String(i)).slice(0, 8), 36) % 37;
    const sent = typeof a.score === "number" ? a.score : 0.5;
    const baseSev = 35 + (1 - sent) * 52 + (h - 18);
    return {
      index: i,
      lat: jitterAround(center, simpleHash(a.url + String(i)))[0],
      lng: jitterAround(center, simpleHash(a.url + "x" + String(i)))[1],
      markerType: /weather|storm|hurricane|flood/i.test(`${a.title} ${a.snippet}`)
        ? "weather"
        : /sanction|war|military|strike|attack|conflict/i.test(`${a.title} ${a.snippet}`)
          ? "conflict"
          : "shipping",
      severityScore: Math.min(95, Math.max(12, Math.round(baseSev))),
      oilImpactPct: parseFloat(
        ((1 - sent) * 2.8 + (h % 11) * 0.07).toFixed(2),
      ),
      earlyWarnings: [
        `Headline stress vs baseline (${h % 10}/10)`,
        "Macro trade / supply-chain exposure",
        "Cross-check freight indices & Brent prompt",
      ],
      relevant: articleMatchesMaritimeRegion(a, region),
    };
  });
}

function parseGeminiJson(text) {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```json?\n?/i, "").replace(/```\s*$/i, "").trim();
  }
  const arr = JSON.parse(t);
  if (!Array.isArray(arr)) throw new Error("Expected JSON array");
  return arr;
}

/**
 * Gemini: lat/lng, marker type, severity, oil impact, early warnings, region relevance.
 */
export async function enrichArticlesWithGemini(articles, region, apiKey) {
  if (!apiKey || articles.length === 0) {
    return { enrichments: fallbackEnrichment(articles, region), usedGemini: false };
  }

  const items = articles.map((a, i) => ({
    i,
    title: (a.title || "").slice(0, 220),
    snippet: (a.snippet || "").slice(0, 240),
  }));

  const prompt = `You are a maritime oil & trade risk analyst. For each news item, output ONE JSON array (no markdown) of objects with exactly these keys:
index (number, same as i),
lat (number, decimal latitude of the PRIMARY location: country/region/strait/port),
lng (number, decimal longitude),
markerType: one of "conflict" | "weather" | "shipping",
severityScore: integer 0-100 (higher = more risk to oil/shipping),
oilImpactPct: number (estimated short-term % move contribution to Brent, signed, typically -2 to +4),
earlyWarnings: array of 1-3 short English phrases (early warning / monitoring signals),
relevant: boolean — true if this story materially relates to maritime oil routes, sanctions, war affecting shipping, or trade policy impacting "${region}" supply chains.

If relevant is false, still output lat/lng for the story's main geography (for global context).

Maritime focus region selected in UI: "${region}".

Items: ${JSON.stringify(items)}`;

  try {
    const ai = new GoogleGenerativeAI(apiKey);
    const model = ai.getGenerativeModel({ model: "gemini-2.5-flash-lite" });
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    const enrichments = parseGeminiJson(text);
    return { enrichments, usedGemini: true };
  } catch (e) {
    console.warn("Gemini map enrichment failed:", e instanceof Error ? e.message : e);
    return { enrichments: fallbackEnrichment(articles, region), usedGemini: false };
  }
}

function toNum(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}

export function buildMapMarkers(articles, enrichments, region) {
  const markers = [];
  const byIndex = new Map();
  for (const e of enrichments || []) {
    const ix = Number(e.index);
    if (Number.isFinite(ix)) byIndex.set(ix, e);
  }

  for (let i = 0; i < articles.length; i++) {
    const a = articles[i];
    const e = byIndex.get(i);
    if (!e) continue;
    // Always plot scored headlines — Gemini "relevant" is advisory only (was hiding every pin).

    const lat = toNum(e.lat);
    const lng = toNum(e.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const markerType =
      e.markerType === "weather" || e.markerType === "shipping" || e.markerType === "conflict"
        ? e.markerType
        : "shipping";

    const severityScore = Math.min(100, Math.max(0, Number(e.severityScore) || 50));
    let severityLabel = "medium";
    if (severityScore >= 66) severityLabel = "high";
    else if (severityScore < 33) severityLabel = "low";

    const oilImpact =
      typeof e.oilImpactPct === "number" && Number.isFinite(e.oilImpactPct)
        ? e.oilImpactPct
        : parseFloat((severityScore / 33).toFixed(2));

    const sent = typeof a.score === "number" ? a.score : 0.5;
    const riskFromSentiment = Math.round((1 - sent) * 100);
    const riskScore = Math.min(
      100,
      Math.max(5, Math.round(0.38 * severityScore + 0.62 * riskFromSentiment)),
    );

    markers.push({
      id: `news-${simpleHash(a.url)}`,
      position: [lat, lng],
      label: (a.title || "News event").slice(0, 120),
      type: markerType,
      date: a.publishedAt
        ? new Date(a.publishedAt).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "Recent",
      severity: severityLabel,
      description: (a.snippet || "").slice(0, 280),
      riskScore,
      predictedOilMove: Math.abs(oilImpact),
      articleUrl: a.url,
      source: a.source,
      sentimentScore: typeof a.score === "number" ? a.score : undefined,
      sentimentLabel: a.label,
      earlyWarnings: Array.isArray(e.earlyWarnings) ? e.earlyWarnings.slice(0, 5) : [],
      region,
    });
  }

  return markers;
}

/** When Gemini marks nothing relevant, show top stories near region center anyway (limited). */
export function buildMapMarkersRelaxed(articles, enrichments, region, max = 8) {
  let markers = buildMapMarkers(articles, enrichments, region);
  if (markers.length > 0) return markers;

  const byIndex = new Map();
  for (const e of enrichments || []) {
    const ix = Number(e.index);
    if (Number.isFinite(ix)) byIndex.set(ix, e);
  }
  for (let i = 0; i < Math.min(articles.length, max); i++) {
    const a = articles[i];
    const e = byIndex.get(i);
    if (!e) continue;
    const latRaw = toNum(e.lat);
    const lngRaw = toNum(e.lng);
    const lat = Number.isFinite(latRaw) ? latRaw : REGION_CENTER_MAP[region]?.[0] ?? 29;
    const lng = Number.isFinite(lngRaw) ? lngRaw : REGION_CENTER_MAP[region]?.[1] ?? 48;
    const sent = typeof a.score === "number" ? a.score : 0.5;
    const rGlob = Math.min(100, Math.max(8, Math.round(0.45 * 50 + 0.55 * (1 - sent) * 100)));
    markers.push({
      id: `news-${simpleHash(a.url)}-global`,
      position: [lat, lng],
      label: (a.title || "News event").slice(0, 120),
      type:
        e.markerType === "weather" || e.markerType === "shipping" || e.markerType === "conflict"
          ? e.markerType
          : "shipping",
      date: a.publishedAt ? new Date(a.publishedAt).toLocaleDateString() : "Recent",
      severity: "medium",
      description: (a.snippet || "").slice(0, 280),
      riskScore: rGlob,
      predictedOilMove: Math.max(0.15, parseFloat(((1 - sent) * 2.2).toFixed(2))),
      articleUrl: a.url,
      source: a.source,
      sentimentScore: a.score,
      sentimentLabel: a.label,
      earlyWarnings: Array.isArray(e.earlyWarnings) ? e.earlyWarnings : ["Peripheral to selected strait — global macro"],
      region,
    });
  }
  return markers;
}

/**
 * When the local PyTorch scorer fails or returns incomplete results, score each headline with Gemini.
 * Score: 0 = most concerning for oil/shipping stability, 1 = calm/positive.
 */
export async function scoreSentimentWithGemini(articles, apiKey) {
  if (!apiKey || !articles.length) {
    return { items: [], aggregateScore: null, error: "no_gemini" };
  }
  const ai = new GoogleGenerativeAI(apiKey);
  const model = ai.getGenerativeModel({ model: "gemini-2.5-flash-lite" });
  const allItems = [];
  const chunkSize = 6;

  for (let offset = 0; offset < articles.length; offset += chunkSize) {
    const slice = articles.slice(offset, offset + chunkSize);
    const lines = slice.map((a, j) => ({
      index: offset + j,
      title: (a.title || "").slice(0, 240),
      snippet: (a.snippet || "").slice(0, 180),
    }));

    const prompt = `Score each news item for oil markets & maritime supply-chain stress.

Rules:
- score: number 0.0 to 1.0. LOWER = more negative/concerning (disruption, conflict, sanctions risk). HIGHER = calmer or clearly benign.
- label: exactly one of "negative", "neutral", "positive" (relative to stable energy trade).

Return ONLY a JSON array (no markdown). One object per item IN ORDER with keys: index (number, must match), score (number), label (string).

Items:
${JSON.stringify(lines)}`;

    try {
      const result = await model.generateContent(prompt);
      const text = (await result.response).text();
      let t = text.trim();
      if (t.startsWith("```")) {
        t = t.replace(/^```json?\n?/i, "").replace(/```\s*$/i, "").trim();
      }
      const arr = JSON.parse(t);
      if (!Array.isArray(arr)) throw new Error("expected array");
      for (const row of arr) {
        const idx = Number(row.index);
        if (!Number.isFinite(idx)) continue;
        let score = Number(row.score);
        if (!Number.isFinite(score)) score = 0.5;
        score = Math.min(1, Math.max(0, score));
        let label = String(row.label || "neutral").toLowerCase();
        if (!["positive", "neutral", "negative"].includes(label)) {
          label = score > 0.55 ? "positive" : score < 0.35 ? "negative" : "neutral";
        }
        allItems.push({ index: idx, score, label });
      }
    } catch (e) {
      console.warn("scoreSentimentWithGemini chunk failed:", e instanceof Error ? e.message : e);
    }
  }

  // Always return one score per article (rate limits / bad JSON used to leave gaps → partial_gemini).
  const byIdx = new Map();
  for (const it of allItems) {
    const i = Number(it.index);
    if (Number.isFinite(i)) byIdx.set(i, it);
  }
  const filled = [];
  for (let i = 0; i < articles.length; i++) {
    const existing = byIdx.get(i);
    if (existing) {
      filled.push(existing);
    } else {
      filled.push({ index: i, score: 0.5, label: "neutral" });
    }
  }

  const agg =
    filled.length > 0
      ? filled.reduce((s, it) => s + it.score, 0) / filled.length
      : null;
  return {
    items: filled,
    aggregateScore: agg,
    error: null,
  };
}
