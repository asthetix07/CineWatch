"""Local recommendations, comparisons and optional AI reranking."""
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Query, Response

from ..catalog import catalog
from ..dependencies import HttpClient, Movies
from ..integrations.openrouter import available, rerank
from ..models import PersonalizedProfile, Profile
from ..ranking import personalized, recommend

router = APIRouter(prefix="/recommend")


@router.get("/genre")
async def genre(api: Movies, tmdb_id: int = Query(gt=0), limit: int = Query(18, ge=1, le=50)):
    return (await api.related(await api.details(tmdb_id), 0, limit))["genre_recommendations"]


@router.get("/tfidf")
def tfidf(title: Annotated[str, Query(min_length=1, max_length=120)], top_n: int = Query(10, ge=1, le=50)):
    return catalog().legacy(title, top_n)


@router.post("/personalized")
def home_picks(profile: PersonalizedProfile, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    return personalized(profile)


@router.post("/hybrid")
def hybrid(profile: Profile):
    return dict(recommend(profile), ai_available=available())


@router.post("/group")
def group(profile: Profile):
    if not profile.partner_moods:
        raise HTTPException(422, "Select a second viewer's preferences")
    return dict(recommend(profile, "group"), ai_available=available())


@router.post("/surprise")
def surprise(profile: Profile):
    return recommend(profile, "surprise")


@router.post("/compare")
def compare(profile: Profile):
    return dict(recommend(profile, "compare"), ai_available=available())


@router.post("/rerank")
async def ai(profile: Profile, client: HttpClient, x_internal_secret: str = Header("")):
    return await rerank(client, profile, x_internal_secret)
