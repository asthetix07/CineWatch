# Cinewatch

Cinewatch pairs a Next.js movie browser with FastAPI. Pick an experience, add constraints and an optional reference film, then compare mood, story and hybrid rankings. **No local LLM, model server, GPU, hosted database or OpenRouter account is needed for the local experience.**

The bundled CSV catalog covers **100,000** releases with verified TMDB IDs, metadata and TF-IDF story vectors. The 1984 and 2021 releases of Dune, for example, have independent IDs and vectors.

## Run locally

Use Python 3.12 and Node.js 22+. Run in separate terminals from the repository root. The four runtime artifacts are included in `backend/res`. No training or catalog download is required.

```powershell
python -m venv venv
.\venv\Scripts\python -m pip install -r backend/requirements.txt
.\venv\Scripts\python -m uvicorn backend.main:app --reload --port 8000
```

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open [Cinewatch](http://localhost:3000), [API docs](http://127.0.0.1:8000/docs) or [catalog health](http://127.0.0.1:8000/health/catalog). The original Supervisor configuration can run both services on one Linux host.

Set `TMDB_API_KEY` in `backend/.env` for live feeds, alternative titles, cast, trailers and streaming links. Without a key, search, local popular and top-rated feeds, indexed movie details and mood discovery still work. Posters load from TMDB's image servers. Upcoming and now-playing require live data.

## Backend layout

| Path under `backend/` | Purpose |
|---|---|
| `main.py`, `api/index.py` | Local and Vercel entry points for the same FastAPI app |
| `cinewatch/api.py` | FastAPI setup, middleware and route registration |
| `cinewatch/config.py`, `cinewatch/dependencies.py` | Environment loading and shared HTTP clients |
| `cinewatch/routes/` | Health and mood options, movie discovery and recommendation endpoints |
| `cinewatch/integrations/` | TMDB data and optional OpenRouter reranking |
| `cinewatch/` | Catalog access, request models, mood definitions and local ranking |
| `res/` | Read-only catalog files used at runtime |
| `build/` | Offline catalog tools and the generated Colab notebook |
| `evaluation/`, `tests/` | Benchmarks and automated checks |

## Features

- Search for a title or release using Ctrl/Cmd+K. The reference picker searches indexed movies only.
- Open the mood quiz or Movie night for two. Current mood is optional. Each viewer selects up to two desired experiences. The group uses a harmonic mean to reward mutual fit.
- Preferences filter the catalog before scoring. Time caps are inclusive. Language means original language. Family viewing is a soft preference, with no age-rating guarantee.
- Local mood scores combine supporting genres (55%), TF-IDF matches against a mood description (25%) and intensity fit (20%). Conflicting genres subtract 35 percentage points before clipping to the 0–1 range. The desired experience carries more weight than the current mood.
- Hybrid ranking normalizes available weights, adjusts ratings using a prior of 100 votes at 6.3, and diversifies the shortlist by collection and genre. The refreshed CSV catalog has independent story vectors per TMDB ID. With the original pickles, known remake collisions use only the verified overview vectors.
- The Lab compares different retrieval modes under the same constraints. Scores describe ranking signals. Use the weight sliders, reset, and vote for a preferred list. AI reorders only the hybrid shortlist.
- My movies keeps saves, favorites, watched and hidden movies in browser storage. Export/import JSON to move lists between devices. Share up to ten IDs via a link. The reset action clears Cinewatch data on the current browser and active tab.
- **Picked for you** starts with the first favorite or bookmark. FastAPI combines the indexed movies’ TF-IDF vectors into one normalized profile. Favorites weigh 1 and bookmarks weigh 0.35. A movie on both lists counts once as a favorite. Hidden movies never contribute to the story profile. Watched favorites and bookmarks still contribute, but all library movies are excluded from the shelf.
- The shelf combines cosine similarity (75%, discounted for movies with few votes) with the existing quiz ranking (25%). Without a quiz, the remaining 25% uses ratings and available taste scores. Quiz filters and collection and genre diversity still apply. If no story match is available, the shelf uses the remaining signals alone.
- Personal picks send excluded IDs and aggregated taste scores to FastAPI. The homepage also sends favorite and bookmark IDs for local story matching. Personal responses use private no-store requests. Avoid logging request bodies. The web manifest, icon and offline navigation message provide basic PWA support. Full offline browsing is outside this release.

## Optional NVIDIA reranking through OpenRouter

Set the following values only on the server, using [backend defaults](backend/.env.example) and [frontend defaults](frontend/.env.example). Never expose credentials through NEXT_PUBLIC variables.

1. Set `OPENROUTER_API_KEY` in `backend/.env` and restart FastAPI. Environment variables set by the host take precedence. A missing or blank key disables AI reranking.
2. On Vercel set `OPENROUTER_API_KEY` and `AI_RERANK_ENABLED=true` in the backend project. The model is [NVIDIA Nemotron 3.5 Rerank 8B Free](https://openrouter.ai/nvidia/nemotron-3.5-rerank-8b:free), called using [OpenRouter's rerank endpoint](https://openrouter.ai/docs/api/api-reference/rerank/create-rerank). No paid model fallback is configured.
3. Generate one private shared value with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Use it as `INTERNAL_API_SECRET` in both `backend/.env` and `frontend/.env.local`. Do not reuse a provider key.
4. Before public use, configure a [Vercel WAF fixed window rule](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) on the frontend for POST /api/recommend/rerank, five requests per IP per minute. Verify the limit on the preview. The backend checks the shared secret. No budget or account settings are changed by this repository.
5. Only explicit comparison requests send generic movie characteristics and up to 30 shortlisted movie descriptions. NVIDIA logs requests on the free endpoint. Current feelings, company, reference selection, exclusions and taste scores stay out of the provider payload. Repeats are cached in the browser session by profile and catalog version. The backend logs numeric usage if provided. Missing credentials, invalid indices, provider errors, timeouts and quota exhaustion preserve the local list.

## Refresh 100,000 movies in Colab

The runtime package consists of `catalog.sqlite`, `features.npz`, `tfidf_matrix.npz` and `manifest.json`. Checksums and alignment are checked on first use. SQLite is opened read-only.

1. Open [refresh_movies_colab.ipynb](backend/build/refresh_movies_colab.ipynb) in Google Colab, choose a CPU runtime and select **Run all**. Allow roughly 5–15 minutes, depending on download speed and CPU availability. The notebook prints timings and size totals.
2. Leave the CSV path blank for automatic download from the [bulk TMDB dataset](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies). Alternatively, specify the path of an extracted movie CSV. This workflow uses no per-film API requests, provider keys, pickle uploads or GPU.
3. Save `cinewatch_catalog.zip`. Back up the existing runtime files and extract all four new files into `backend/res/` together. Restart FastAPI. Confirm that [catalog health](http://127.0.0.1:8000/health/catalog) reports `source=csv` and `verified=rows=100000`. Regenerate the benchmark and build the frontend as described below.

The notebook selects the most popular eligible non-adult releases with usable TMDB IDs, titles, genres, dates, overviews, original languages, positive runtimes and poster paths. It keeps separate releases with matching titles. The exact selection may differ from the old title-only index. It fails if it cannot select exactly 100,000 distinct IDs. Confirm that your use complies with the dataset terms before publishing.

Each movie stores ten one-byte mood scores, up to 48 weighted TF-IDF terms and compressed overview text. Only image paths are stored. The notebook validates the complete index and enforces a 100 MB uncompressed data limit. A local dry run on 100,000 synthetic records produced 61.55 MB of data and a 49.96 MB ZIP. Real sizes will vary.

**Local development** — use the following dependency install for the optional builder and its tests. The CSV command produces the same catalog as the notebook. Run `python -m backend.build.notebook` to regenerate the standalone notebook after changing the builder.

```powershell
.\venv\Scripts\python -m pip install -r backend/requirements-dev.txt
.\venv\Scripts\python -m backend.build.catalog --csv "path\to\movies.csv"
```

The legacy builder without `--csv` uses the trusted original pickles and existing 1,800-film enrichment cache. Keep the previous deployment and matching catalog for rollback.

## API

FastAPI publishes validation and request fields in [OpenAPI](http://127.0.0.1:8000/docs).

| Method | Route | Result |
|---|---|---|
| GET | /health, /health/catalog | Liveness and verified catalog information |
| GET | /catalog/movie-ids | Sorted, verified movie IDs for the frontend sitemap |
| GET | /moods | Supported quiz values and weights |
| GET | /home | Live feeds or local discovery filters |
| GET | /search/suggest, /tmdb/search | Autocomplete and full search |
| GET | /movie/id/{id}, /movie/{id}/providers | Details and country-specific availability |
| GET | /movie/search | Detail bundle with related movies |
| GET | /recommend/tfidf, /recommend/genre | Legacy title and genre lookups |
| POST | /recommend/personalized | Picked for you using `liked_movie_ids`, `saved_movie_ids` and optional quiz fields |
| POST | /recommend/hybrid, /recommend/compare | Local picks and comparison |
| POST | /recommend/group, /recommend/surprise | Two viewers or one randomized pick |
| POST | /recommend/rerank | Server-authenticated AI comparison |

Example body for POST /recommend/hybrid

```json
{
  "current_moods": ["stressed", "tired"],
  "desired_moods": ["comfort", "laughter"],
  "preferences": {"languages":["en","hi"], "max_runtime":120, "excluded_genres":[27]},
  "limit": 12
}
```

## Verification and benchmark

The full test suite rebuilds a small catalog. Install the development requirements to include pandas and scikit-learn alongside the runtime dependencies.

```powershell
.\venv\Scripts\python -m pip install -r backend/requirements-dev.txt
.\venv\Scripts\python -m unittest discover -s backend/tests -v
.\venv\Scripts\python -m backend.evaluation.evaluate
Set-Location frontend
npm run build
```

Browser tests use Playwright with installed Chrome and start isolated local servers with provider credentials disabled. In a clean development environment install Playwright locally with `npm install --no-save --package-lock=false playwright`, activate the project venv, then run `node test/smoke.cjs` from frontend. Override CW_PYTHON or CW_BROWSER to choose the interpreter or browser channel. The test blocks external images and tests the fallback layout.

The [benchmark report](frontend/app/benchmark.json) includes 100 scenarios across ten experiences, split into 20 tuning cases and 80 held-out cases. The 2026-12-14 run with 1,800 enriched releases measured 6.60 ms median and 11.37 ms p95 for local comparison computation, excluding cold initialization, network and provider time.

| Held-out set | Algorithm | Hard filters met | Genre diversity | Verified catalog coverage |
|---|---|---:|---:|---:|
| Mood only | Mood | 100% | 60.1% | 16.3% |
| Mood only | Hybrid | 100% | 65.4% | 15.9% |
| Reference | TF-IDF | 100% | 72.3% | 11.5% |
| Reference | Mood | 100% | 60.2% | 12.8% |
| Reference | Hybrid | 100% | 60.5% | 14.9% |

Coverage counts unique returned IDs. Diversity uses mean pairwise genre Jaccard distance. Filter compliance checks returned items, not the subjective quality of a recommendation. The scenario suite is generated. Human ratings and live AI comparison results remain outstanding.

For blinded review, copy `backend/evaluation/review_pool.csv` to `judgments.csv` beside it. Use `scenarios.json` to grade the pooled titles from 0 (irrelevant) to 3 (excellent) for each scenario. Rerun evaluation. Precision@5 uses grade 2 or higher. nDCG@10 uses the sorted pooled labels as the ideal ranking. Cases are scored only after their entire pool has been graded. Keep held-out judgments separate from tuning decisions.

## Search indexing

Deploy the backend with `/catalog/movie-ids` first. The frontend uses `https://cinewatch.doodle-ai.me` for canonical links, structured data, sharing previews and sitemaps. This works even before the custom domain is attached in Vercel. Leave `SITE_URL` unset or set it to that same HTTPS origin. If you change it, rebuild the frontend and use the same value at runtime.

The frontend serves `/robots.txt` and a sitemap index at `/sitemap.xml`. The index links to `/sitemap.xml?part=pages` and numbered files of up to 10,000 verified movie URLs each. The frontend caches the catalog ID list for 24 hours. An unavailable catalog returns a retriable 503 on a cache miss. Search results, personal recommendations, watchlists, filtered discovery pages and Vercel previews request no indexing.

Once the custom domain and DNS are active, check [robots.txt](https://cinewatch.doodle-ai.me/robots.txt) and submit [the sitemap index](https://cinewatch.doodle-ai.me/sitemap.xml) in [Google Search Console](https://search.google.com/search-console). Inspect the homepage and a few movie URLs. The browser smoke test checks the sitemap against the catalog, canonical links, social previews, structured data and indexing rules.

## Two-project deployment

- Deploy `backend` as a Python project using its Vercel entry point. Set `FRONTEND_ORIGIN=https://cinewatch.doodle-ai.me` in production. Check /health and /health/catalog on the preview.
- Deploy `frontend` as Next.js. Set API_BASE to the backend HTTPS origin, with no trailing path. Apply the shared secret and WAF rule if AI is enabled. Validate the preview before promoting.
- The four runtime artifacts total 61.80 MB. Measure deployed bundle size, cold and warm responses, peak memory, and API usage in the Vercel preview. Aim for a Python bundle below 350 MB and peak memory below 1 GB. Local Windows package sizes do not verify Linux deployment size.
- Check [Hobby eligibility](https://vercel.com/docs/plans/hobby), [function limits](https://vercel.com/docs/functions/limitations) and [TMDB attribution and licensing](https://developer.themoviedb.org/docs/faq) before publishing or monetizing.

This product uses the TMDB API but is not endorsed or certified by TMDB. Movie metadata and artwork by TMDB. Streaming information by JustWatch via TMDB.
