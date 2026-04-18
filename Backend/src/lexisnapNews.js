/**
 * NewsAPI macro headlines + optional local domain sentiment server (POST /score).
 */

const MACRO_NEWS_EXCLUDE =
  /\b(nba|nhl|mlb|nfl|ncaa|soccer|football|basketball|baseball|hockey|playoff|super bowl|world cup|olympic|ufc|boxing|golf|tennis|nascar|celebrity|grammy|oscar|netflix|espn)\b/i;

const GENERIC_LOCAL_EXCLUDE =
  /\b(lottery|weather alert|tornado|missing teen|car crash|high school football)\b/i;

const BLOCKED_NEWS_HOST_SUFFIXES = [
  "dealnews.com",
  "slickdeals.net",
  "retailmenot.com",
  "bradsdeals.com",
  "coupons.com",
  "woot.com",
  "fatwallet.com",
  "bensbargains.com",
];

const CONSUMER_DEAL_OR_RETAIL_SPAM =
  /\b(?:slick\s*deals|dealnews|retailmenot|coupon|promo\s*code|refurb(?:ished)?|subscribe\s*&\s*save|free\s+shipping|free\s+shipping\s+w\/|w\/\s*prime|no\s+parking\s+sign|floss\s+picks|smartphone\s+for|pack\s+for\s*\$|\d[\d,]*\s*for\s*\$\d|\+\s*free\s+shipping|deal\s+of\s+the\s+day|\d+%\s*off\s+at)\b/i;

const SUPPLY_TRADE_WAR_STRICT =
  /\b(?:tariff|tariffs|trade war|trade deal|trade policy|trade tension|anti-dumping|WTO|import duty|export ban|export controls|import restriction|trade deficit|bilateral trade|sanction|sanctions|embargo|trade embargo|dual-use|de-risking|supply chain|freight|maritime|port congestion|cargo vessel|logistics disruption|bottleneck|reshoring|Red Sea|Houthis|Hormuz|Strait of Hormuz|Taiwan strait|blockade|trade route|shipping lane|shipping cost|shipping disruption|shipping rates|container ship|Red Sea shipping|energy security|grain corridor|OPEC\+?|semiconductor ban|chip export|geopolitical risk|armed conflict|military escalation|invasion|war in Ukraine|Russia sanctions|Iran sanctions|trade retaliation|customs duty|protectionism)\b/i;

const SUPPLY_TRADE_WAR_SOFT =
  /\b(?:tariff|tariffs|trade war|trade policy|sanction|sanctions|embargo|supply chain|freight|maritime|logistics|war|conflict|invasion|strait|Red Sea|geopolitical|blockade|grain|energy security|export ban|export control|import duty|import ban|port congestion|container ship|cargo ship|shipping lane|ocean freight|trade route|customs|WTO|Hormuz|Taiwan|Ukraine|Russia|Iran|Houthis|defense|military)\b/i;

function newsHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function isBlockedMacroNewsHost(url) {
  const h = newsHostname(url);
  if (!h) return false;
  return BLOCKED_NEWS_HOST_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

/** PyPI/npm/crates pages often match broad NewsAPI queries via README text — not news. */
const NON_NEWS_REGISTRY_HOSTS = [
  "pypi.org",
  "test.pypi.org",
  "npmjs.com",
  "www.npmjs.com",
  "crates.io",
  "rubygems.org",
];

function isPackageRegistryHost(url) {
  const h = newsHostname(url);
  if (!h) return false;
  return NON_NEWS_REGISTRY_HOSTS.some((s) => h === s || h.endsWith(`.${s}`));
}

/**
 * Titles that are only "name version" (e.g. PyPI release lines) rather than real headlines.
 */
function looksLikePackageReleaseTitle(title) {
  const t = String(title || "").trim();
  if (t.length < 4 || t.length > 120) return false;
  // "gds-business 0.1.1" / "pkg-name 2.0.0-rc1"
  return /^[\w][\w.-]*\s+v?\d+\.\d+(\.\d+)?(-[a-zA-Z0-9.]+)?\s*$/i.test(t);
}

function isNonNewsRegistryNoise(a) {
  if (isPackageRegistryHost(a.url)) return true;
  const src = String(a.source || "").toLowerCase();
  if (/\bpypi\b|npm\s*registry|rubygems|crates\.io/i.test(src)) return true;
  if (looksLikePackageReleaseTitle(a.title)) return true;
  return false;
}

function isConsumerDealOrRetailSpam(a) {
  if (isBlockedMacroNewsHost(a.url)) return true;
  const src = String(a.source || "").toLowerCase();
  if (/dealnews|slickdeals|retailmenot|brads\s*deals|coupon/i.test(src)) return true;
  const blob = `${a.title || ""} ${a.snippet || ""}`;
  if (CONSUMER_DEAL_OR_RETAIL_SPAM.test(blob)) return true;
  return false;
}

function mapNewsApiArticle(a) {
  return {
    title: a.title,
    url: a.url,
    publishedAt: a.publishedAt || "",
    snippet: (a.description || "").slice(0, 400),
    source: a.source?.name || "News",
  };
}

function isStrictSupplyTradeWar(a) {
  if (isNonNewsRegistryNoise(a)) return false;
  if (isConsumerDealOrRetailSpam(a)) return false;
  const blob = `${a.title || ""} ${a.snippet || ""}`;
  if (MACRO_NEWS_EXCLUDE.test(blob)) return false;
  if (GENERIC_LOCAL_EXCLUDE.test(blob)) return false;
  return SUPPLY_TRADE_WAR_STRICT.test(blob);
}

function isSoftSupplyTradeWar(a) {
  if (isNonNewsRegistryNoise(a)) return false;
  if (isConsumerDealOrRetailSpam(a)) return false;
  const blob = `${a.title || ""} ${a.snippet || ""}`;
  if (MACRO_NEWS_EXCLUDE.test(blob)) return false;
  if (GENERIC_LOCAL_EXCLUDE.test(blob)) return false;
  return SUPPLY_TRADE_WAR_SOFT.test(blob);
}

export function pickLexiSnapDomain(activeTrend, title, snippet) {
  const t = `${activeTrend || ""} ${title || ""} ${snippet || ""}`.toLowerCase();
  if (
    /\b(war|conflict|invasion|sanction|embargo|strait|blockade|military|geopolitical|red sea|hormuz|ukraine|taiwan)\b/.test(
      t,
    )
  ) {
    return "politics";
  }
  if (
    /\b(tariff|trade war|trade policy|export|import duty|wto|supply chain|shipping|freight|maritime|cargo|logistics)\b/.test(
      t,
    )
  ) {
    return "finance";
  }
  if (
    /\b(ai|software|tech|chip|nvidia|semiconductor|cyber|data breach|cloud|startup)\b/.test(
      t,
    )
  ) {
    return "tech";
  }
  if (
    /\b(fed|inflation|gdp|stock|market|earnings|economy|recession|jobs|bond|ipo|commodity|pmi)\b/.test(
      t,
    )
  ) {
    return "finance";
  }
  if (/\b(court|lawsuit|legal|supreme|judge|law|antitrust|patent)\b/.test(t)) {
    return "law";
  }
  if (
    /\b(election|senate|president|congress|vote|white house|political|campaign)\b/.test(t)
  ) {
    return "politics";
  }
  return "business";
}

/** Values safe to expose in API JSON (no vendor/project names). */
export function normalizeSentimentEngine(engine) {
  if (!engine || typeof engine !== "string") return "domain_sentiment_model";
  const e = engine.toLowerCase();
  if (e.includes("unavailable")) return "local_sentiment_unavailable";
  if (e.includes("no_model") || e.includes("no_weights")) return "local_sentiment_no_weights";
  if (e.includes("error")) return "local_sentiment_error";
  return "domain_sentiment_model";
}

const SCORE_CHUNK_SIZE = 5;

/**
 * Score headlines in small batches so the Python server never chokes on huge payloads
 * and indices stay aligned (0..n-1 per chunk → global index).
 */
export async function scoreArticlesWithLexiSnapModel(articles, activeTrend) {
  const base = (process.env.LEXISNAP_SENTIMENT_URL || "http://127.0.0.1:8765").replace(
    /\/$/,
    "",
  );
  if (articles.length === 0) {
    return {
      items: [],
      aggregateScore: 0.5,
      engine: "domain_sentiment_model",
      error: null,
    };
  }

  const allItems = [];
  let lastEngine = "domain_sentiment_model";
  let batchError = null;

  for (let offset = 0; offset < articles.length; offset += SCORE_CHUNK_SIZE) {
    const chunk = articles.slice(offset, offset + SCORE_CHUNK_SIZE);
    const payload = {
      items: chunk.map((a) => ({
        text: `${a.title}. ${a.snippet || ""}`.trim().slice(0, 4000),
        domain: pickLexiSnapDomain(activeTrend, a.title, a.snippet),
      })),
    };
    try {
      const r = await fetch(`${base}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(120000),
      });
      const rawText = await r.text();
      if (!r.ok) {
        let detail = rawText.slice(0, 400);
        let engineOn503 = "local_sentiment_error";
        try {
          const errBody = JSON.parse(rawText);
          if (errBody.message) detail = errBody.message;
          if (errBody.model_path) detail += ` (file: ${errBody.model_path})`;
          if (r.status === 503 && errBody.error === "model_not_found") {
            engineOn503 = "local_sentiment_no_weights";
          }
        } catch {
          /* keep raw */
        }
        batchError = `Local sentiment service: ${detail}`;
        return {
          items: allItems,
          aggregateScore:
            allItems.length > 0
              ? allItems.reduce((s, it) => s + it.score, 0) / allItems.length
              : null,
          engine: r.status === 503 ? engineOn503 : "local_sentiment_error",
          error: batchError,
        };
      }
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        batchError = "Local sentiment service returned invalid JSON";
        break;
      }
      const items = Array.isArray(data.items) ? data.items : [];
      lastEngine = normalizeSentimentEngine(data.engine);
      for (const it of items) {
        const localIdx = Number(it.index);
        if (!Number.isFinite(localIdx)) continue;
        allItems.push({
          ...it,
          index: localIdx + offset,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      batchError = `Cannot reach local sentiment service at ${base}. (${msg})`;
      break;
    }
  }

  if (allItems.length === 0 && batchError) {
    return {
      items: [],
      aggregateScore: null,
      engine: "local_sentiment_unavailable",
      error: batchError,
    };
  }

  const agg =
    allItems.length > 0
      ? allItems.reduce((s, it) => s + Number(it.score), 0) / allItems.length
      : 0.5;
  const incomplete = allItems.length < articles.length;
  return {
    items: allItems,
    aggregateScore: agg,
    engine: lastEngine,
    error: incomplete ? batchError || "partial_scores" : null,
  };
}

export async function fetchRecentMacroDomainNews(limit = 24) {
  const key = process.env.NEWS_API_KEY?.trim();
  if (!key) return { articles: [], error: "NEWS_API_KEY not set" };

  const seen = new Set();
  const combined = [];
  const errors = [];

  function addArticles(rawList) {
    for (const a of rawList || []) {
      if (!a?.title || !a?.url || seen.has(a.url)) continue;
      seen.add(a.url);
      combined.push(mapNewsApiArticle(a));
    }
  }

  const from = new Date();
  from.setDate(from.getDate() - 7);
  const fromStr = from.toISOString().slice(0, 10);

  const everythingQueries = [
    '(tariff OR tariffs OR "trade war" OR "trade policy" OR "trade tension" OR "anti-dumping" OR WTO OR "import duty" OR "export ban" OR sanctions OR embargo OR "trade embargo" OR "export controls" OR protectionism OR "Section 301")',
    '("supply chain" OR shipping OR freight OR maritime OR container OR "port congestion" OR cargo OR logistics OR bottleneck OR disruption OR reshoring OR "trade route")',
    '(war OR conflict OR invasion OR "Red Sea" OR Hormuz OR strait OR blockade OR "military escalation" OR "geopolitical risk" OR "armed conflict" OR sanctions OR embargo OR "energy security" OR "grain deal" OR "grain corridor")',
    '("Russia sanctions" OR "China tariffs" OR "trade sanctions" OR "Taiwan strait" OR "Ukraine war" OR "Iran sanctions" OR "Red Sea shipping" OR Houthi OR "export controls" OR "chip ban" OR "Middle East conflict" OR OPEC)',
  ];

  for (const q of everythingQueries) {
    try {
      const ev = new URL("https://newsapi.org/v2/everything");
      ev.searchParams.set("q", q);
      ev.searchParams.set("language", "en");
      ev.searchParams.set("sortBy", "publishedAt");
      ev.searchParams.set("pageSize", "22");
      ev.searchParams.set("from", fromStr);
      ev.searchParams.set("apiKey", key);
      const r2 = await fetch(ev.toString(), { signal: AbortSignal.timeout(22000) });
      const data2 = await r2.json();
      if (!r2.ok || data2.status === "error") {
        errors.push(data2?.message || `everything HTTP ${r2.status}`);
      } else {
        addArticles(data2.articles);
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : "everything failed");
    }
  }

  combined.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  let focused = combined.filter(isStrictSupplyTradeWar);
  if (focused.length < 5) {
    focused = combined.filter(isSoftSupplyTradeWar);
  }

  return {
    articles: focused.slice(0, limit),
    error: errors.length ? [...new Set(errors)].join(" · ") : null,
  };
}

export function mergeScoredArticles(articles, sentItems, aggregateScore, sentimentError) {
  const byIndex = new Map();
  for (const it of sentItems || []) {
    const idx = Number(it.index);
    if (Number.isFinite(idx)) byIndex.set(idx, it);
  }
  return articles.map((a, i) => {
    const s = byIndex.get(i);
    const hasScore = s && typeof s.score === "number" && Number.isFinite(s.score);
    const score = hasScore ? Math.min(1, Math.max(0, s.score)) : 0.5;
    const label =
      s && ["positive", "neutral", "negative"].includes(String(s.label).toLowerCase())
        ? String(s.label).toLowerCase()
        : score > 0.55
          ? "positive"
          : score < 0.35
            ? "negative"
            : "neutral";
    return { ...a, score, label };
  });
}

export function computeFinalSentimentScore(merged, aggregateScore, sentimentError) {
  if (merged.length > 0 && !sentimentError) {
    return merged.reduce((acc, m) => acc + m.score, 0) / merged.length;
  }
  if (typeof aggregateScore === "number") return aggregateScore;
  return 0.5;
}
