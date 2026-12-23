"""Feeds, title search, movie details and streaming availability."""
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from ..dependencies import Movies

router = APIRouter()
Search = Annotated[str, Query(min_length=1, max_length=120)]


@router.get("/home")
async def home(
    api: Movies,
    category: str = "popular",
    limit: int = Query(24, ge=1, le=50),
    page: int = Query(1, ge=1, le=500),
    region: str | None = Query(None, pattern="^[A-Z]{2}$"),
    genre: int | None = None,
    language: str | None = Query(None, pattern="^[a-z]{2}$"),
    candidates: bool = False,
):
    if candidates:
        return await api.candidates(category)
    return await api.feed(category, limit, page, region, genre, language)


@router.get("/tmdb/search")
async def search(
    api: Movies,
    query: Search,
    page: int = Query(1, ge=1, le=10),
    year: int | None = Query(None, ge=1800, le=2100),
):
    return await api.search(query, page, year)


@router.get("/search/suggest")
async def suggest(api: Movies, query: Search, indexed: bool = False):
    return (await api.search(query, local_only=indexed))["cards"][:7]


@router.get("/movie/id/{tmdb_id}")
async def details(api: Movies, tmdb_id: int):
    return await api.details(tmdb_id)


@router.get("/movie/{tmdb_id}/providers")
async def providers(api: Movies, tmdb_id: int, region: str = Query("IN", pattern="^[A-Z]{2}$")):
    data = await api.get(f"movie/{tmdb_id}/watch/providers")
    result = data.get("results", {}).get(region, {})
    return {k: result[k] for k in ("flatrate", "free", "ads", "rent", "buy", "link") if k in result}


@router.get("/movie/search")
async def bundle(
    api: Movies,
    query: Search,
    tmdb_id: int | None = Query(None, gt=0),
    tfidf_top_n: int = Query(12, ge=1, le=30),
    genre_limit: int = Query(12, ge=1, le=30),
):
    if not tmdb_id:
        cards = (await api.search(query))["cards"]
        if not cards:
            raise HTTPException(404, "Movie not found")
        tmdb_id = cards[0]["tmdb_id"]
    movie = await api.details(tmdb_id)
    related = await api.related(movie, tfidf_top_n, genre_limit)
    return dict(query=query, movie_details=movie, **related)
