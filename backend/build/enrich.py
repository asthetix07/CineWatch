"""Opt-in, resumable TMDB metadata enrichment for trusted title-only pickles."""
import asyncio
import json
import os
import pickle
from pathlib import Path
from datetime import date
import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "build" / ".cache"
LIMIT = 1800


async def main():
    load_dotenv(ROOT / ".env")
    key = os.environ["TMDB_API_KEY"]
    with (ROOT / "res/indices.pkl").open("rb") as file:
        titles = {title.casefold() for title in pickle.load(file)}
    CACHE.mkdir(exist_ok=True)
    async with httpx.AsyncClient(base_url="https://api.themoviedb.org/3/", timeout=12) as client:
        async def fetch(path, **params):
            for attempt in range(3):
                try:
                    r = await client.get(path, params={**params, "api_key": key})
                    if r.status_code in (401, 403):
                        raise RuntimeError("Check TMDB credentials")
                    if r.status_code == 200:
                        return r.json()
                    if r.status_code == 404:
                        return {}
                except httpx.RequestError:
                    pass
                await asyncio.sleep(3 * (attempt + 1))
            return {}

        ids = dict.fromkeys([27205, 438631, 841, 157336, 862, 13, 497, 155, 550, 680, 603,
            120, 671, 858, 238, 278, 424, 194, 19404, 20453, 7508, 496243, 129, 8587,
            272, 11, 807, 745, 10193, 637, 19913, 77338, 508442, 354912, 150540, 381284,
            24428, 118340, 1891, 949, 1124, 694, 348, 539, 138843, 361743, 20352, 872585])
        # Stratify by original language and genre so the quiz has usable choices.
        groups = [dict(with_original_language=lang) for lang in ("hi","ta","te","ml","ko","ja","fr","es")]
        groups += [dict(with_genres=g) for g in (35,10751,16,10749,27,18,53,9648,878,12,14,28,10402,36,80,10752)]
        groups += [dict(**{"primary_release_date.lte": "1999-12-31"}), {}, dict(**{"with_runtime.lte": 89})]
        for page in range(1, 9):
            for group in groups:
                data = await fetch("discover/movie", **{"vote_count.gte": 30, "sort_by": "vote_count.desc",
                    "include_adult":"false", "page":page, **group})
                for m in data.get("results", []):
                    if m.get("title","").casefold() in titles:
                        ids[m["id"]] = None
                await asyncio.sleep(.12)
                if len(ids) >= LIMIT:
                    break
            if len(ids) >= LIMIT:
                break
        print(len(ids), "candidates", flush=True)

        async def enrich(mid):
            target = CACHE / f"{mid}.json"
            if target.exists():
                return
            m = await fetch(f"movie/{mid}")
            if (m.get("adult") is False and m.get("status") == "Released" and m.get("overview")
                    and m.get("release_date") and m["release_date"] <= date.today().isoformat()
                    and m["title"].casefold() in titles):
                target.write_text(json.dumps({k:m.get(k) for k in
                    "id title original_title overview genres tagline release_date runtime poster_path backdrop_path original_language vote_average vote_count popularity belongs_to_collection".split()}), encoding="utf8")

        for i in range(0, min(len(ids), LIMIT), 5):
            await asyncio.gather(*(enrich(mid) for mid in list(ids)[i:i+5]))
            if not i % 200:
                print(i, "processed", flush=True)
            await asyncio.sleep(.6)


if __name__ == "__main__":
    asyncio.run(main())
