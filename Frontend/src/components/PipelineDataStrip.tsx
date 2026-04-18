import type { GSSIForecastMeta } from "@/lib/api-types";

type PipelineDataStripProps = {
  updatedAt?: string | null;
  forecastMeta?: GSSIForecastMeta | null;
  noBackend?: boolean;
  loadError?: boolean;
  className?: string;
};

/**
 * Quiet pipeline provenance line for use inside glass cards (footer strip).
 */
export function PipelineDataStrip({
  updatedAt,
  forecastMeta,
  noBackend,
  loadError,
  className = "",
}: PipelineDataStripProps) {
  const wrap = `mt-4 pt-3 border-t border-white/[0.08] ${className}`;

  if (noBackend) {
    return (
      <div className={wrap}>
        <p className="text-[11px] leading-relaxed text-amber-500/45">
          Pipeline data: connect the backend (
          <code className="rounded bg-white/[0.04] px-1 text-[10px]">
            NEXT_PUBLIC_API_URL
          </code>
          ).
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={wrap}>
        <p className="text-[11px] text-white/30">
          Pipeline data: export unavailable — is the backend running?
        </p>
      </div>
    );
  }

  const isMl = forecastMeta?.source === "pipeline_ml";
  const modelHint = isMl
    ? "ML forecast"
    : forecastMeta?.source === "none"
      ? "no ML block in export"
      : "AR baseline";

  const ts = updatedAt
    ? new Date(updatedAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  return (
    <div className={wrap}>
      <p className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] leading-relaxed text-[var(--foreground)]/45">
        <span className="font-medium text-[var(--foreground)]/55">Pipeline data</span>
        <span className="text-[var(--foreground)]/25">·</span>
        {ts ? (
          <>
            <span className="text-[var(--foreground)]/35">Last export</span>{" "}
            <time dateTime={updatedAt ?? undefined} className="text-[var(--foreground)]/55">
              {ts}
            </time>
          </>
        ) : (
          <span className="text-[var(--foreground)]/40">Export time unknown</span>
        )}
        <span className="text-[var(--foreground)]/25">·</span>
        <span className="text-[var(--foreground)]/50">{modelHint}</span>
      </p>
    </div>
  );
}
