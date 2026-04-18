from __future__ import annotations

import contextlib
import io
import os
import sys

_ROOT = os.path.dirname(os.path.abspath(__file__))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

try:
    from dotenv import load_dotenv

    load_dotenv(os.path.join(_ROOT, ".env"))
except ImportError:
    pass

from flask import Flask, jsonify, request

from domain_updated import DomainSentimentPipeline


def _resolve_model_path() -> str:
    """Prefer explicit env (SENTIMENT_MODEL_PATH, then LEXISNAP_MODEL_PATH), else repo default."""
    for key in ("SENTIMENT_MODEL_PATH", "LEXISNAP_MODEL_PATH"):
        raw = os.environ.get(key, "").strip()
        if raw:
            return os.path.expanduser(raw)
    return os.path.join(_ROOT, "domain_sentiment_model.pt")


MODEL_PATH = _resolve_model_path()

app = Flask(__name__)
_pipeline: DomainSentimentPipeline | None = None


def get_pipeline() -> DomainSentimentPipeline:
    global _pipeline
    if _pipeline is None:
        if not os.path.isfile(MODEL_PATH):
            raise FileNotFoundError(
                f"Trained model not found at {MODEL_PATH}. "
                "Train with `python domain_updated.py` or set SENTIMENT_MODEL_PATH in LexiSnap/.env."
            )
        _pipeline = DomainSentimentPipeline.load(MODEL_PATH)
        # Portable inference: avoid CUDA mismatch when checkpoint was saved on GPU
        _pipeline.cfg.device = "cpu"
        _pipeline.model.to("cpu")
    return _pipeline


@app.get("/health")
def health():
    exists = os.path.isfile(MODEL_PATH)
    loaded = _pipeline is not None
    return jsonify(
        {
            "ok": exists,
            "model_path": MODEL_PATH,
            "model_loaded": loaded,
            "hint": None
            if exists
            else "Train: python domain_updated.py  OR  set SENTIMENT_MODEL_PATH to your .pt file",
        }
    )


@app.post("/score")
def score():
    """
    JSON body:
      { "items": [ { "text": "headline...", "domain": "business" }, ... ] }
    Domains: finance, tech, business, politics, law (see domain_updated.Config)
    """
    data = request.get_json(force=True, silent=True) or {}
    raw_items = data.get("items") or []
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        return jsonify({"error": "Expected non-empty items array"}), 400

    if not os.path.isfile(MODEL_PATH):
        return jsonify(
            {
                "error": "model_not_found",
                "message": (
                    "No weights file found. Train locally or set SENTIMENT_MODEL_PATH to your "
                    "domain_sentiment_model.pt file."
                ),
                "model_path": MODEL_PATH,
                "train_cmd": "python domain_updated.py",
            }
        ), 503

    try:
        pl = get_pipeline()
    except Exception as e:
        return jsonify(
            {
                "error": "model_load_failed",
                "message": str(e),
                "model_path": MODEL_PATH,
            }
        ), 503
    valid_domains = set(pl.cfg.domains)
    results = []
    scores: list[float] = []

    for i, it in enumerate(raw_items):
        text = str(it.get("text") or "")[:4000]
        domain = str(it.get("domain") or "business").lower()
        if domain not in valid_domains:
            domain = "business"

        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            out = pl.predict(text, domain)

        s = float(out["score"])
        label_raw = str(out.get("label") or "Neutral")
        label = label_raw.lower()
        if label not in ("positive", "negative", "neutral"):
            label = "positive" if s > 0.55 else ("negative" if s < 0.35 else "neutral")

        scores.append(s)
        results.append({"index": i, "score": s, "label": label, "domain": domain})

    agg = sum(scores) / len(scores) if scores else 0.5
    return jsonify(
        {"items": results, "aggregateScore": round(agg, 6), "engine": "domain_sentiment_model"}
    )


def main():
    port = int(os.environ.get("LEXISNAP_SENTIMENT_PORT", "8765"))
    host = os.environ.get("LEXISNAP_SENTIMENT_HOST", "127.0.0.1")
    print(f"LexiSnap sentiment server → http://{host}:{port}")
    print(f"Model path: {MODEL_PATH} (exists={os.path.isfile(MODEL_PATH)})")
    app.run(host=host, port=port, threaded=False)


if __name__ == "__main__":
    main()
