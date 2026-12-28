# Cinewatch agent guide

Cinewatch helps people choose movies by mood, time, company and taste. Keep [README.md](README.md) focused on what a viewer can do. Keep setup, architecture, operational details and troubleshooting here. The public site is [cinewatch.doodle-ai.me](https://cinewatch.doodle-ai.me/). Local changes do not update production.

## Git and pull requests

- Never push directly to `master` or merge a pull request without the user's explicit permission for that specific action. This includes enabling auto-merge.
- When asked to create a PR, push the changes to a separate branch, open the PR against the requested base branch, and leave it open for review. Naming `master` as the target does not authorize a direct push or a merge.
- If the request is ambiguous, ask for clarification and wait for approval before updating `master` or merging.

## Start here

- Run `git status --short --branch` and inspect the relevant diff. Preserve unrelated work, including untracked files. Use `codex/` for new branches unless directed otherwise.
- For frontend work also read [frontend/AGENTS.md](frontend/AGENTS.md) and the relevant installed guide under `frontend/node_modules/next/dist/docs/`. Keep Next.js generated instructions intact.
- Use Python 3.12 and Node.js 22+. Dependencies are pinned in `backend/requirements*.txt` and `frontend/package-lock.json`. The UI uses Next.js 16 App Router, React 19, JavaScript/JSX, Lucide icons, local fonts and CSS. The API uses FastAPI, Pydantic 2, Uvicorn, HTTPX, NumPy and SciPy.
- The repository includes the movie catalog. Local ranking needs no training, database server, GPU, provider credentials or AI service.

### Run locally from the repository root

Use PowerShell. Reuse an existing working `venv` and `frontend/node_modules`. For a fresh checkout, install once. The development requirements include runtime dependencies, pandas and scikit-learn. Use `backend/requirements.txt` alone for runtime.

```powershell
py -3.12 -m venv venv
.\venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
npm --prefix frontend ci
```

Start each service in a separate terminal. For an already running project, check the ports and health endpoints before launching a second instance.

```powershell
.\venv\Scripts\python.exe -m uvicorn backend.main:app --reload --reload-dir backend --host 127.0.0.1 --port 8000
```

```powershell
npm --prefix frontend run dev -- --hostname 127.0.0.1 --port 3000
```

Open [the app](http://localhost:3000/). Check [liveness](http://127.0.0.1:8000/health), [catalog readiness](http://127.0.0.1:8000/health/catalog) and [API docs](http://127.0.0.1:8000/docs). Liveness alone does not load the catalog. Expect `source=csv` and `rows=verified=100000` for the bundled data. Use the same browser origin when checking saved lists. `localhost` and `127.0.0.1` have separate browser storage.

### Environment and external services

Start from [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example) when needed. Preserve existing local files. Keep secrets out of Git, browser code, `NEXT_PUBLIC_*`, logs and reports. Verify presence without printing values. Restart affected services after changing environment files. Host variables override `backend/.env`.

| Location | Variables | Behavior |
| --- | --- | --- |
| `frontend/.env.local` | `API_BASE`, `SITE_URL` | FastAPI origin defaults to `http://127.0.0.1:8000`. Public canonical origin defaults to `https://cinewatch.doodle-ai.me`. Use origins without paths. |
| `backend/.env` | `FRONTEND_ORIGIN` | Allowed browser origin, default `http://localhost:3000`. |
| `backend/.env` | `TMDB_READ_TOKEN`, `TMDB_API_KEY` | Use the raw read token. The backend adds the Bearer prefix. A blank token selects the legacy v3 query key. A failed token request does not retry with the key. |
| Both server environments | `INTERNAL_API_SECRET` | Same private value for the rerank proxy and API. Generate independently of provider keys. |
| `backend/.env` | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_RERANK_MODEL`, `AI_RERANK_ENABLED`, `AI_RERANK_TIMEOUT_SECONDS`, `AI_MAX_CANDIDATES` | Optional comparison. Requires a Workers AI account ID, API token and shared secret. Enabled by default when configured. Upper bounds are 5 seconds and 30 candidates. |

## Code map and behavior

Paths in this section are relative to `frontend/app/` unless marked otherwise.

| Task | Files and behavior |
| --- | --- |
| Homepage | `page.jsx` streams separate `Feed` components. `ui.jsx` owns `Hero`, `Personalized`, `Shelf`, `Grid` and `MovieButton`. Keep the daily banner independent of feeds. `daily-movie.js` cycles 30 entries by UTC day. Server time seeds hydration and a client timer handles midnight. Change ID, title, year and backdrop together. |
| Shelves | Trending this week (`trending`), Top picks (`top_rated`), Hidden gems (`gems`) request 18 films each. View all opens `discover/page.jsx` with 20 per page. Shelves filter watched and hidden items and disappear if empty. Picked for you is personalized separately. |
| Search and details | `search.jsx` supports Ctrl/Cmd+K and title/year searches. `movie/[id]/page.jsx` loads details and related films. `providers.jsx` in that folder shows regional viewing options, default IN. `artwork.jsx` handles missing TMDB images. |
| Quiz and results | `mood/quiz.jsx`, `moods.jsx` and `picks.jsx` handle solo, two viewers (`/mood?two=1`), recommendations, surprise and Lab comparisons. Reference search uses indexed releases. Use TMDB IDs to distinguish remakes. |
| Library | `store.jsx` and `watchlist/page.jsx` own `cw.*` storage. Lists, votes and region persist per browser origin. Quiz, surprise draws and AI cache are tab-scoped. Import merges validated records (4 MB, 4,000 entries maximum). Shared links contain up to ten IDs. Reset clears Cinewatch data in this browser and active tab. |
| Layout | `layout.jsx`, `globals.css`, `styles/*.css`, `motion.js` and `skeleton.jsx` control shared navigation, responsive styles, motion and loading. Preserve keyboard navigation, focus, reduced motion and mobile layouts. `frontend/public/sw.js` supplies an offline navigation message in production. |

### Request flow and troubleshooting

- Server components use `frontend/app/api.js` to reach FastAPI. Browser requests go through the explicit allowlist in `frontend/app/api/[...path]/route.js`. Keep both layers in sync when adding a route. Recommendation POSTs use JSON, a 70,000-character limit and private, no-store responses. Avoid logging user payloads.
- GET revalidation intervals are 15 minutes for trending, one hour for other home feeds, five minutes for search/suggestions, 12 hours for providers and one day for other reads. Catalog health bypasses caching. GET timeout is 13 seconds, recommendation timeout is nine seconds.
- `backend/main.py` and `backend/api/index.py` load the same app in `backend/cinewatch/api.py`. `config.py` loads dotenv, `dependencies.py` manages HTTPX clients with a six-second timeout, and `integrations/tmdb.py` handles live data and catalog fallbacks.
- If Trending this week reads **Popular in the catalog**, inspect `/home?category=trending&limit=18` for `source=catalog`. HTTP 200 can mean fallback. Check `/home?category=now_playing&limit=1` for live data. Check connectivity and credentials separately. A connection timeout occurs before authentication. After recovery, check the API and a fresh homepage response because the frontend may still cache fallback data.
- Hidden gems and genre/language-filtered discovery use the catalog. Unfiltered Now playing and Upcoming need live data. Missing credentials still allow local search, indexed details, popular and top-rated feeds. Posters use a separate TMDB image host.

### FastAPI contracts

See `backend/cinewatch/routes/` for handlers, `models.py` for strict request validation and `taxonomy.py` for mood, genre and weight definitions. These paths are relative to FastAPI.

| Method | Paths | Purpose |
| --- | --- | --- |
| GET | `/health`, `/health/catalog`, `/moods` | Liveness, manifest, AI availability and quiz options |
| GET | `/home`, `/search/suggest`, `/tmdb/search` | Feeds, autocomplete and full search |
| GET | `/movie/id/{id}`, `/movie/search`, `/movie/{id}/providers` | Single film, detail bundle and availability |
| GET | `/recommend/tfidf`, `/recommend/genre` | Legacy title and genre lookups |
| POST | `/recommend/hybrid`, `/recommend/compare`, `/recommend/group`, `/recommend/surprise` | Ranked list, Lab, two viewers and one weighted draw |
| POST | `/recommend/personalized`, `/recommend/rerank` | Library-based suggestions and optional server-authenticated comparison |

Example body for `POST /recommend/hybrid`

```json
{
  "current_moods": ["tired"],
  "desired_moods": ["comfort", "laughter"],
  "preferences": {"max_runtime": 90, "languages": ["en", "hi"], "excluded_genres": [27]},
  "limit": 12
}
```

## Recommendation rules

- `backend/cinewatch/ranking.py` applies hard filters before scoring. Respect original language, inclusive runtime limits, period, excluded genres, hidden gems, excluded IDs and the reference ID. Return `relax` suggestions when choices are scarce. Company and intensity influence scores. Family mode cannot guarantee age suitability.
- Standard profiles require one or two distinct desired moods. Current moods are optional. Group mode requires partner moods. Each mood list allows up to two entries. Default limit is 12, maximum 30.
- The builder combines genre support (55%), TF-IDF mood similarity (25%) and intensity fit (20%), subtracts 35% for conflicting genres and clips to 0–1. Runtime blends desired and current moods 85/15 when both exist. Group mode uses the harmonic mean of both viewers’ mood scores.
- Hybrid weights for solo are mood 50, genre 20, quality 15, personal 10 and novelty 5. With a reference they are mood 35, story 25, genre 15, quality 10, personal 10 and novelty 5. Normalize over available signals. Quality uses a prior of 100 votes at 6.3. Diversify the 30-film shortlist by collection and genre. Surprise draws from this pool, limited to five for pairs.
- `homeProfile` sends liked and saved IDs for personalized recommendations. Favorites weigh 1 and saves 0.35. Count duplicates once as favorites. Watched favorites and saves still shape taste. Hidden films never seed story matching. Exclude library titles from the personalized shelf. A usable library match contributes 75% confidence-adjusted story similarity and 25% quiz or quality/taste ranking. Without a match, use the remaining signals.
- `integrations/cloudflare.py` reranks the existing hybrid shortlist only on explicit comparison. Cloudflare Workers AI receives generic desired characteristics and film descriptions. The default model is [`@cf/baai/bge-reranker-base`](https://developers.cloudflare.com/workers-ai/models/bge-reranker-base/). Map each returned ID to the zero-based position in the submitted contexts. Keep current feelings, company, reference choice, exclusions, library and taste scores out of this payload. Validate results, log only numeric usage and preserve local ordering on failure. Cache successful comparisons by model, request and catalog version in the tab.

## Verification

Run commands from the root. Pick checks that cover the change. There is no npm test or lint script.

```powershell
.\venv\Scripts\python.exe -m unittest discover -s backend/tests -v
npm --prefix frontend run build
git diff --check
```

For UI changes, check the affected flows manually on desktop and mobile. Check live feeds and real artwork when relevant. Report which checks ran and any gaps.

## Catalog maintenance and evaluation

- `backend/res/` is a matched set of `catalog.sqlite`, `features.npz`, `tfidf_matrix.npz` and `manifest.json`. `catalog.py` opens SQLite read-only and verifies schema 2, checksums, feature and ID alignment, ordered moods/genres and weights on first load. Keep all four files together. Changing taxonomy order or defaults can invalidate the manifest.
- For a refresh, run [the Colab notebook](backend/build/refresh_movies_colab.ipynb) on CPU with the bulk TMDB CSV or its automatic download. For a local build use `.\venv\Scripts\python.exe -m backend.build.catalog --csv "path\to\movies.csv" --out backend/build/staging-catalog`. Omitting `--csv` invokes the legacy trusted-pickle workflow. Regenerate the notebook after builder changes with `.\venv\Scripts\python.exe -m backend.build.notebook`.
- The CSV builder targets 100,000 unique non-adult releases, ten mood scores and up to 48 weighted story terms per release. It verifies ID alignment and a 100 MB uncompressed data budget. Back up the current set before replacing it. Restart the API, verify catalog health, refresh the evaluation and rebuild the frontend.
- `.\venv\Scripts\python.exe -m backend.evaluation.evaluate` rewrites `frontend/app/benchmark.json`, `backend/evaluation/scenarios.json` and `review_pool.csv`. Run it deliberately, since timings vary. Check that the report catalog matches the manifest. It covers 100 generated scenarios, 20 for tuning and 80 held out. Timing excludes network and provider calls. Filter compliance, diversity, coverage and overlap do not measure viewer satisfaction.
- For blinded review, copy `review_pool.csv` to `judgments.csv` in the evaluation folder, grade titles 0–3 against `scenarios.json` and rerun evaluation. Precision@5 and nDCG@10 require complete judgments per scenario. Keep held-out cases separate from tuning.

## Deployment and indexing

- Vercel uses separate project roots. `backend/vercel.json` routes requests to `api/index.py` and includes the catalog. Set `FRONTEND_ORIGIN` to the public frontend. For `frontend`, set `API_BASE` to the backend HTTPS origin and `SITE_URL` at build and runtime when changing public domains. `supervisord.conf` is the alternative Linux configuration for both processes under `/app`.
- For public AI comparisons, configure the same shared secret on both servers and the Cloudflare Workers AI settings on the backend. The proxy adds `X-Internal-Secret`. Configure and verify a frontend firewall limit of five POSTs per minute per IP for `/api/recommend/rerank`. The in-memory limit is per warm instance.
- Check preview health, catalog version, page rendering, provider fallback, bundle size and cold/warm responses before promotion. Project targets are a Python bundle under 350 MB and peak memory under 1 GB. Check current hosting limits and data licensing before publishing. Retain TMDB attribution, the non-endorsement statement and JustWatch credit.
- `frontend/app/seo.js`, `robots.js`, `sitemap.xml/route.js` and `frontend/vercel.json` define public discovery. The sitemap lists nine public pages, including for legacy part queries. Movie detail pages use `noindex, nofollow`. Preserve `MovieButton` navigation on activation without crawlable detail links. Keep the bulk movie ID endpoint absent. Preview pages disable indexing. Robots rules exclude the API and movie details. GPTBot, ClaudeBot and GoogleOther are denied sitewide on Vercel except for `/robots.txt`.
