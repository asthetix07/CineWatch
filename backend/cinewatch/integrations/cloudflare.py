"""Optional Cloudflare Workers AI comparison of the local movie shortlist."""
import asyncio
import hmac
import logging
import os
import time

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from ..catalog import catalog
from ..ranking import recommend
from ..taxonomy import MOODS

DEFAULT_MODEL = "@cf/baai/bge-reranker-base"


def available():
    required = ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "INTERNAL_API_SECRET")
    return (all(os.getenv(key, "").strip() for key in required)
            and os.getenv("AI_RERANK_ENABLED", "true").strip().lower() == "true")


def rerank_info():
    model = os.getenv("CLOUDFLARE_RERANK_MODEL", "").strip() or DEFAULT_MODEL
    return dict(ai_available=available(), rerank_model=model)


class RankedMovie(BaseModel):
    id: int = Field(strict=True, ge=0)
    score: float = Field(strict=True, allow_inf_nan=False)


def validate(data, n):
    if data["success"] is not True:
        raise ValueError("Cloudflare reranking failed")
    rows = data["result"]["response"]
    if not isinstance(rows, list) or len(rows) != n:
        raise ValueError("Invalid result count")
    ranked = [RankedMovie.model_validate(row) for row in rows]
    # Workers AI IDs are positions in contexts, not TMDB IDs.
    if {row.id for row in ranked} != set(range(n)):
        raise ValueError("Invalid context IDs")
    return ranked


def payload(profile, cards):
    # Send only generic characteristics and catalog data. Keep viewer details local.
    moods = profile.desired_moods + profile.partner_moods
    query = "Find movies featuring " + " and ".join(MOODS[k][1] for k in moods)
    if profile.preferences.intensity:
        query += ". Intensity " + profile.preferences.intensity
    c = catalog()
    movies = c.cards([c.by_id[m["tmdb_id"]] for m in cards], True)
    contexts = []
    for movie in movies:
        genres = ", ".join(g["name"] for g in movie["genres"])
        text = (f"{movie['title']} ({movie['release_date'][:4]}) {movie['runtime']} min. "
                f"{genres}. {movie['overview'][:500]}")
        contexts.append({"text": text})
    return dict(query=query, contexts=contexts, top_k=len(cards))


async def rerank(client, profile, secret):
    info = rerank_info()
    if info["ai_available"] and not hmac.compare_digest(
        secret.encode(), os.environ["INTERNAL_API_SECRET"].strip().encode()
    ):
        raise HTTPException(403, "Use the Cinewatch comparison page")
    local = await run_in_threadpool(recommend, profile, "hybrid", True)
    cards = local["results"]
    local.update(results=cards[:profile.limit], fallback_used=True, **info)
    if not info["ai_available"] or len(cards) < 2:
        return local

    start = time.perf_counter()
    try:
        n = min(len(cards), 30, int(os.getenv("AI_MAX_CANDIDATES", "30")))
        if n < 2 or n < len(local["results"]):
            return local
        account = os.environ["CLOUDFLARE_ACCOUNT_ID"].strip()
        token = os.environ["CLOUDFLARE_API_TOKEN"].strip()
        model = info["rerank_model"]
        url = f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{model}"
        async with asyncio.timeout(min(5, float(os.getenv("AI_RERANK_TIMEOUT_SECONDS", "5")))):
            response = await client.post(url, json=payload(profile, cards[:n]),
                                         headers={"Authorization": f"Bearer {token}"})
            response.raise_for_status()
        ranked = validate(response.json(), n)
        ordered = [dict(cards[row.id], rank=i, relevance_score=row.score)
                   for i, row in enumerate(ranked[:profile.limit], 1)]
        logging.getLogger("uvicorn.error").info("Cloudflare rerank candidates: %d", n)
        return dict(local, algorithm="ai", fallback_used=False, results=ordered,
                    usage={"candidates": n}, model=model,
                    elapsed_ms=round((time.perf_counter() - start) * 1000, 1))
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError, OverflowError):
        return local
