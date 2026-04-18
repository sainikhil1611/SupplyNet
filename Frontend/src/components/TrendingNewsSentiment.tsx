"use client";

import { useEffect, useState } from "react";
import { Flame, Newspaper, Sparkles } from "lucide-react";
import { trendingNewsApi, isBackendConfigured, API_BASE_URL } from "@/lib/api";
import type { TrendingNewsSentimentResponse, NewsSentimentArticle } from "@/lib/api-types";

function sentimentStyles(label: NewsSentimentArticle["label"]) {
  if (label === "positive") {
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  }
  if (label === "negative") {
    return "bg-rose-500/15 text-rose-300 border-rose-500/30";
  }
  return "bg-slate-500/15 text-slate-300 border-slate-500/30";
}

function NewsApiEmptyState({ warnings }: { warnings?: string[] }) {
  const raw = (warnings ?? []).filter(Boolean);
  const parts = raw.flatMap((w) => w.split(" · "));
  const unique = [...new Set(parts.map((s) => s.trim()).filter(Boolean))];
  const newsHint = unique.join(" ");
  if (newsHint) {
    const isRateLimited = /too many requests|429|rate limit|limited to \d+ requests/i.test(
      newsHint,
    );
    const missingKey = /NEWS_API_KEY not set|apiKeyInvalid|Invalid API key/i.test(newsHint);
    return (
      <div className="space-y-2 text-xs text-[var(--foreground)]/70">
        <div
          className={`rounded-lg border px-3 py-2 ${
            isRateLimited
              ? "border-amber-500/35 bg-amber-500/10 text-amber-100/95"
              : "border-rose-500/30 bg-rose-500/10 text-rose-100/90"
          }`}
        >
          <p className="font-medium text-white/95">NewsAPI</p>
          <p className="mt-1 text-[11px] leading-snug opacity-95">{newsHint}</p>
          {isRateLimited && (
            <p className="mt-2 text-[10px] text-[var(--foreground)]/55">
              Free NewsAPI keys are capped at 100 requests / 24h. Wait for the window to reset or use
              a paid plan. The backend runs several searches per page load.
            </p>
          )}
          {missingKey && (
            <p className="mt-2 text-[10px] text-[var(--foreground)]/55">
              Add <code className="text-[9px]">NEWS_API_KEY</code> to{" "}
              <code className="text-[9px]">SupplyNet/Backend/.env</code> and restart the API.
            </p>
          )}
        </div>
      </div>
    );
  }
  return (
    <p className="text-xs text-[var(--foreground)]/70">
      No headlines matched the filters, or NewsAPI returned nothing. If your key is set, try again
      later — the free tier has strict rate limits.
    </p>
  );
}

/** Map backend engine codes to readable labels (no internal codenames). */
function sentimentEngineLabel(code: string): string {
  const labels: Record<string, string> = {
    domain_sentiment_model: "Domain model (local)",
    gemini_sentiment: "Cloud model (fallback)",
    hybrid_sentiment: "Local + cloud blend",
    local_sentiment_unavailable: "Local scorer unavailable",
    local_sentiment_error: "Local scorer error",
    local_sentiment_no_weights: "Model weights missing",
  };
  return labels[code] ?? code;
}

/** Backend mixes LexiSnap + Gemini errors; only some mean “start Python on 8765”. */
function SentimentErrorCallout({ err }: { err: string }) {
  const lower = err.toLowerCase();
  if (lower.includes("partial_gemini")) {
    return (
      <div className="mb-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100/95">
        <p className="font-medium">Cloud sentiment (Gemini)</p>
        <p className="mt-1 opacity-90">
          Gemini did not score every headline in one pass (rate limit, invalid JSON, or timeout).
          Scores below may use neutral defaults for gaps.
        </p>
      </div>
    );
  }
  if (lower.includes("no_gemini") || /api.key.*gemini|gemini.*not.*valid/i.test(err)) {
    return (
      <div className="mb-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100/95">
        <p className="font-medium">Gemini API</p>
        <p className="mt-1 opacity-90">{err}</p>
        <p className="mt-2 text-[10px] text-[var(--foreground)]/55">
          Add a valid <code className="text-[9px]">GEMINI_API_KEY</code> to{" "}
          <code className="text-[9px]">Backend/.env</code> when the local scorer is unavailable.
        </p>
      </div>
    );
  }
  return (
    <div className="mb-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-100/95">
      <p className="font-medium">Local sentiment service (LexiSnap)</p>
      <p className="mt-1 opacity-90">{err}</p>
      <p className="mt-2 text-[10px] text-[var(--foreground)]/55">
        From <code className="text-[9px]">LexiSnap/</code> run{" "}
        <code className="text-[9px]">python3 sentiment_server.py</code> (default{" "}
        <code className="rounded bg-black/30 px-1 text-[9px]">http://127.0.0.1:8765</code>
        ). Install deps with <code className="text-[9px]">pip install -r requirements.txt</code>{" "}
        (numpy must stay below 2.x for PyTorch). Or set{" "}
        <code className="text-[9px]">LEXISNAP_SENTIMENT_URL</code> in the backend environment.
      </p>
    </div>
  );
}

export default function TrendingNewsSentiment() {
  const [data, setData] = useState<TrendingNewsSentimentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isBackendConfigured()) {
      setLoading(false);
      setError("Backend not configured (set NEXT_PUBLIC_API_URL).");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await trendingNewsApi.getTrendingNews();
        if (!cancelled) setData(res);
      } catch (e) {
        if (!cancelled) {
          let msg =
            e && typeof e === "object" && "message" in e
              ? String((e as { message: string }).message)
              : "Failed to load trending news.";
          if (
            msg === "Failed to fetch" ||
            msg.includes("NetworkError") ||
            msg.includes("Load failed")
          ) {
            msg =
              "Cannot reach the API. Start the backend (Express on port 8001). " +
              (API_BASE_URL ? `Using NEXT_PUBLIC_API_URL=${API_BASE_URL}.` : "");
          }
          setError(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card-bg)] p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Newspaper className="h-4 w-4 text-[var(--accent-blue)]" />
            Headline sentiment
          </h2>
          <p className="mt-1 text-[11px] text-[var(--foreground)]/55">
            Trade, tariffs, sanctions, and supply-chain risk (NewsAPI). Map markers use the same
            pipeline.
          </p>
        </div>
        {data && (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 px-2.5 py-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <div>
              <p className="text-[9px] font-medium uppercase tracking-wider text-[var(--foreground)]/50">
                Aggregate score
              </p>
              <p className="text-lg font-bold tabular-nums text-white">
                {data.articles.length > 0 ? data.finalSentimentScore.toFixed(3) : "—"}
              </p>
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="rounded-lg border border-dashed border-[var(--border)] py-6 text-center text-xs text-[var(--foreground)]/60">
          Loading headlines…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
          {error}
        </div>
      )}

      {!loading && data?.sentimentError && (
        <SentimentErrorCallout err={data.sentimentError} />
      )}

      {!loading && data && (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <Flame className="h-3.5 w-3.5 shrink-0 text-orange-400" />
            {data.topTrends.slice(0, 5).map((t) => (
              <span
                key={t}
                className="rounded-full border border-[var(--border)] bg-[var(--background)]/50 px-2 py-0.5 text-[10px] text-white/90"
              >
                {t}
              </span>
            ))}
          </div>
          <div className="max-h-[220px] space-y-2 overflow-y-auto pr-1">
            {data.articles.length === 0 && <NewsApiEmptyState warnings={data.warnings} />}
            {data.articles.slice(0, 6).map((a) => (
              <a
                key={a.url + a.title}
                href={a.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-lg border border-[var(--border)]/80 bg-[var(--background)]/40 p-2 transition hover:border-[var(--accent-blue)]/40"
              >
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${sentimentStyles(a.label)}`}
                  >
                    {a.label} · {(a.score * 100).toFixed(0)}%
                  </span>
                  <span className="text-[9px] text-[var(--foreground)]/45">{a.source}</span>
                </div>
                <p className="text-xs font-medium leading-snug text-white line-clamp-2">{a.title}</p>
              </a>
            ))}
          </div>
          <p className="mt-2 text-[9px] text-[var(--foreground)]/35">
            Engine: {sentimentEngineLabel(data.sentimentEngine)}
          </p>
        </>
      )}
    </div>
  );
}
