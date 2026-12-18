import asyncio
import hmac
import logging
import math
import os
import time
import httpx
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from ..catalog import catalog
from ..ranking import recommend
from ..taxonomy import MOODS

RERANK_MODEL = "nvidia/nemotron-3.5-rerank-8b:free"


def available():
    return bool(os.getenv("OPENROUTER_API_KEY", "").strip() and os.getenv("INTERNAL_API_SECRET")
                and os.getenv("AI_RERANK_ENABLED","true").lower()=="true")


def validate(results,n):
    if not isinstance(results,list) or len(results)!=n:
        raise ValueError("Invalid result count")
    seen = set()
    for item in results:
        i,s = item["index"],item["relevance_score"]
        if type(i)!=int or not 0<=i<n or i in seen or type(s) not in (int,float) or not math.isfinite(s):
            raise ValueError("Invalid ranking")
        seen.add(i)


async def rerank(client,p,secret):
    enabled = available()
    if enabled and not hmac.compare_digest(secret.encode(),os.environ["INTERNAL_API_SECRET"].encode()):
        raise HTTPException(403,"Use the Cinewatch comparison page")
    local = await run_in_threadpool(recommend,p,"hybrid",True)
    cards = local["results"]
    local.update(results=cards[:p.limit],fallback_used=True,ai_available=enabled)
    if not enabled or len(cards)<2:
        return local
    start = time.perf_counter()
    try:
        c = catalog()
        n = min(len(cards),30,int(os.getenv("AI_MAX_CANDIDATES","30")))
        if n < min(len(cards),p.limit) or n < 2:
            return local
        docs = c.cards([c.by_id[m["tmdb_id"]] for m in cards[:n]],True)
        query = "Find movies featuring " + " and ".join(MOODS[k][1] for k in p.desired_moods+p.partner_moods)
        # The free provider logs inputs. Keep viewer details and the reference
        # title local. Only generic movie characteristics leave the service.
        if p.preferences.intensity:
            query += ". Intensity " + p.preferences.intensity
        documents = [f"{m['title']} ({m['release_date'][:4]}) {m['runtime']} min. " +
                     ", ".join(g["name"] for g in m["genres"])+". "+m["overview"][:500] for m in docs]
        payload = dict(model=RERANK_MODEL,
                       query=query,documents=documents,top_n=n)
        async with asyncio.timeout(min(5,float(os.getenv("AI_RERANK_TIMEOUT_SECONDS","5")))):
            response = await client.post("https://openrouter.ai/api/v1/rerank",json=payload,
                headers={"Authorization":"Bearer "+os.environ["OPENROUTER_API_KEY"].strip()})
            response.raise_for_status()
        data = response.json()
        validate(data["results"],n)
        ordered = [dict(cards[r["index"]],rank=i+1,relevance_score=r["relevance_score"])
                   for i,r in enumerate(data["results"][:p.limit])]
        usage = {k:v for k,v in (data.get("usage") or {}).items() if k in ("total_tokens","search_units","cost") and type(v) in (float,int) and math.isfinite(v)}
        logging.getLogger("uvicorn.error").info("OpenRouter rerank usage %s",usage)
        return dict(local,algorithm="ai",fallback_used=False,results=ordered,usage=usage,model=payload["model"],
                    elapsed_ms=round((time.perf_counter()-start)*1000,1))
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError, AttributeError, OverflowError):
        return local
