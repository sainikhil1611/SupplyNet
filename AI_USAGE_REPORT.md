# SupplyNet AI Usage Report

## Purpose of This Document

This document explains how AI was used across the full lifecycle of the SupplyNet project, from research and ideation to model development, backend integration, frontend delivery, and final presentation support. The goal is to show not only that AI was used, but that it was used deliberately, with technical understanding, verification, and clear division between AI-assisted work and human engineering decisions.

Our team did not treat AI as a one-click solution. We used a combination of:

- embedded AI services inside the product,
- custom machine learning models built for the project,
- AI-assisted coding and debugging workflows,
- AI-assisted research synthesis and documentation.

This reflects practical proficiency in selecting the right AI tool for the right job, rather than relying on a single model for everything.

---

## High-Level Summary

SupplyNet combines three layers of AI usage:

1. **AI inside the product**
   - Google Gemini for crisis briefings, structured article enrichment, and chatbot responses.
   - LexiSnap, a custom multi-domain sentiment model, for classifying macro, geopolitical, trade, and maritime headlines.

2. **Predictive intelligence built by us**
   - XGBoost time-series forecasting for future GSSI stress levels.
   - VAR/SVAR-style modeling for macro-financial transmission analysis.
   - Sector-risk modeling to estimate how supply-chain stress affects portfolio exposures.

3. **AI-assisted development workflow**
   - LLM tools for architecture brainstorming, API design refinement, debugging support, prompt iteration, data-pipeline troubleshooting, and polishing technical writing.
   - Human validation for code integration, business logic, and final technical choices.

---

## AI Tools and How We Used Them

### 1. Google Gemini API

**Where it was used**

- Crisis briefing generation in the backend
- SupplyNet chatbot responses
- Structured enrichment of live news articles into map-ready risk objects

**What it helped us do**

- Turn raw event and news data into readable crisis summaries
- Generate location-aware maritime risk context
- Estimate severity and possible oil/shipping impact from current headlines
- Support a conversational interface for the user-facing dashboard

**How it appears in the project**

- Backend chat integration: [Backend/src/index.js](/Users/abhijithutla/projects/SupplyNetFinHack/Backend/src/index.js)
- News enrichment pipeline: [Backend/src/newsMapPipeline.js](/Users/abhijithutla/projects/SupplyNetFinHack/Backend/src/newsMapPipeline.js)

**Techniques used**

- Prompt engineering for domain-specific outputs
- Structured JSON generation for deterministic downstream parsing
- Fallback design when the external AI API is unavailable
- Region-aware filtering so the model output is tied to maritime chokepoints and supply-chain routes

**Why this shows proficiency**

We did not use Gemini only for free-form text generation. We used it as a controlled backend service inside an application workflow, including output shaping, error handling, and integration into map and chat features.

---

### 2. LexiSnap Custom Sentiment Model

**Where it was used**

- Headline scoring for macro, trade, geopolitical, and logistics-related news
- Sentiment aggregation for regional risk calculation

**What it helped us do**

- Classify headlines using a domain-sensitive model instead of generic sentiment
- Distinguish between finance, politics, law, business, and tech contexts
- Produce a more relevant risk signal for supply-chain and geopolitical monitoring

**How it appears in the project**

- Model architecture and training pipeline: [LexiSnap/domain_updated.py](/Users/abhijithutla/projects/SupplyNetFinHack/LexiSnap/domain_updated.py)
- Inference server: [LexiSnap/sentiment_server.py](/Users/abhijithutla/projects/SupplyNetFinHack/LexiSnap/sentiment_server.py)
- Backend integration for article scoring: [Backend/src/lexisnapNews.js](/Users/abhijithutla/projects/SupplyNetFinHack/Backend/src/lexisnapNews.js)

**Techniques used**

- Multi-domain sentiment modeling
- Adapter-based architecture on top of a shared transformer encoder
- Teacher-model routing using domain-appropriate sentiment backbones
- Batch scoring via a local inference service
- Aggregated sentiment scoring for downstream risk calculations

**Why this shows proficiency**

Instead of relying only on an off-the-shelf sentiment API, we integrated a custom local model and designed domain routing logic so sentiment is interpreted differently for finance, politics, and supply-chain news. That is a stronger engineering choice than generic headline scoring.

---

### 3. XGBoost Forecasting and Time-Series Machine Learning

**Where it was used**

- Forecasting the Global Supply Chain Stress Index (GSSI) at multiple future horizons

**What it helped us do**

- Predict short-term and medium-term changes in supply-chain stress
- Produce a forward-looking early warning layer instead of only a historical dashboard
- Identify which engineered indicators mattered most for future stress levels

**How it appears in the project**

- Forecasting models: [gssi-pipeline/src/models/ml_models.py](/Users/abhijithutla/projects/SupplyNetFinHack/gssi-pipeline/src/models/ml_models.py)
- Feature engineering: [gssi-pipeline/src/features/engineering.py](/Users/abhijithutla/projects/SupplyNetFinHack/gssi-pipeline/src/features/engineering.py)

**Techniques used**

- Supervised machine learning for time-series forecasting
- TimeSeriesSplit cross-validation
- Multi-horizon prediction
- Feature importance analysis
- Optional ensemble extension with LSTM support

**Why this shows proficiency**

We used AI/ML in a predictive setting with proper time-series validation instead of training a model on randomly split data. This is important because it demonstrates awareness of leakage risks and real-world forecasting constraints.

---

### 4. VAR / Macro-Financial Transmission Modeling

**Where it was used**

- Understanding how supply-chain stress propagates into inflation and market behavior

**What it helped us do**

- Test whether GSSI has predictive value for inflation and stock returns
- Analyze lagged relationships instead of relying only on correlation
- Generate impulse response interpretations for macro-financial shocks

**How it appears in the project**

- VAR model implementation: [gssi-pipeline/src/models/var_model.py](/Users/abhijithutla/projects/SupplyNetFinHack/gssi-pipeline/src/models/var_model.py)

**Techniques used**

- Econometric AI-adjacent modeling
- Lag selection
- Stationarity testing
- Granger causality analysis
- Impulse response analysis

**Why this shows proficiency**

This part demonstrates that the project was not only built around LLMs. We combined generative AI with forecasting, statistical modeling, and financial analysis methods appropriate for the problem domain.

---

### 5. Sector Risk Intelligence

**Where it was used**

- Translating GSSI stress into portfolio and sector sensitivity signals

**What it helped us do**

- Estimate which market sectors are more sensitive to supply-chain stress
- Support actionable recommendations for risk management and portfolio positioning

**How it appears in the project**

- Sector model logic: [gssi-pipeline/src/models/sector_risk.py](/Users/abhijithutla/projects/SupplyNetFinHack/gssi-pipeline/src/models/sector_risk.py)
- Frontend presentation: [Frontend/src/components/GSSISectorSensitivity.tsx](/Users/abhijithutla/projects/SupplyNetFinHack/Frontend/src/components/GSSISectorSensitivity.tsx)

**Techniques used**

- Sector-level sensitivity analysis
- Regime-based interpretation
- Decision-support translation from model output to dashboard recommendations

---

## AI-Assisted Development Workflow

In addition to the AI that runs inside the product, we also used modern AI coding assistants during development. These tools were not used as a substitute for engineering judgment; they were used to accelerate iteration and improve coverage across the stack.

### A. Architecture and Planning Support

We used LLM-based assistants to help us:

- break the project into pipeline, backend, and frontend modules,
- refine the end-to-end system flow,
- evaluate which parts should be handled by deterministic code versus model-based reasoning,
- decide where fallbacks were necessary for a hackathon environment.

This was especially useful when designing a system that had to combine economic data, market indicators, live news, sentiment scoring, and dashboard presentation under time pressure.

### B. Coding Assistance

We used AI coding assistants in a realistic software engineering workflow for:

- generating starter implementations for API routes and utility functions,
- accelerating repetitive TypeScript and Python scaffolding,
- suggesting model-integration patterns,
- helping debug data-shape mismatches across Python, Node.js, and React,
- improving prompt wording and response formatting for Gemini-based endpoints.

However, all meaningful integration decisions, model wiring, and business logic validation were done manually by the team.

### C. Debugging and Refactoring

AI assistance was particularly valuable for:

- tracing backend/frontend contract mismatches,
- improving fallback logic when APIs or models were unavailable,
- tightening prompt structures so JSON outputs could be parsed safely,
- improving readability and modularization of the codebase.

### D. Research and Synthesis

We also used AI tools to accelerate research synthesis around:

- supply-chain disruption mechanisms,
- geopolitical chokepoints,
- inflation transmission channels,
- sector-level market sensitivity,
- benchmark methodology such as the NY Fed GSCPI framework.

AI was used to summarize, organize, and compare ideas quickly, but the final framing and implementation choices were selected by us after reviewing relevance to the challenge problem.

---

## Techniques and Methods Demonstrated

This project shows proficiency across multiple AI techniques, not just prompt-based generation:

- **LLM application integration** for chatbot and crisis intelligence
- **Structured prompting** for machine-readable JSON outputs
- **Transformer-based NLP** for domain-specific sentiment analysis
- **Time-series machine learning** for forecasting
- **Econometric modeling** for causal and transmission analysis
- **Feature engineering** for macro-financial prediction
- **Fallback system design** for reliability during demos
- **Human-in-the-loop validation** for quality control

This combination is important because real AI systems are rarely built with a single technique. The project demonstrates model orchestration, pipeline design, and engineering tradeoff decisions across several different AI service types.

---

## Division of Responsibility: AI vs Human Team Work

To be transparent, the strongest parts of the project came from combining AI assistance with human engineering judgment.

### AI contributed most in:

- accelerating research summarization,
- generating draft code patterns and prompt ideas,
- powering live product features such as chat, briefing, and enrichment,
- speeding up iteration under hackathon time constraints.

### Human team members contributed most in:

- defining the product direction,
- choosing the analytical framework,
- selecting features and modeling targets,
- integrating Python, Node.js, and Next.js components,
- validating outputs for plausibility,
- making final decisions on architecture and presentation.

This balance is important because it shows responsible and technically competent use of AI rather than blind dependence on generated output.

---

## Why Our AI Usage Was Strong

What makes our use of AI credible and technically mature is that we used different AI systems for different roles:

- a generative model for explanation, enrichment, and interaction,
- a custom transformer-based sentiment model for domain-specific NLP,
- predictive ML for time-series forecasting,
- statistical modeling for macro-financial interpretation,
- coding assistants for productivity and debugging.

That is a more advanced pattern than using one chatbot for everything. It shows that we understood where each AI method adds value and where deterministic engineering and validation are still necessary.

---

## Conclusion

SupplyNet was built as an end-to-end AI-assisted and AI-enabled system. We used AI not only to help us code faster, but also to power the core intelligence of the product itself. The project combines LLM services, custom NLP modeling, forecasting models, econometric analysis, and practical engineering workflows. This demonstrates both technical versatility and an understanding of how to apply different AI tools appropriately from project start to finish.
