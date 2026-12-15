"""Health checks and discovery options."""
from fastapi import APIRouter

from ..catalog import catalog, optional_catalog
from ..integrations.openrouter import RERANK_MODEL, available
from ..taxonomy import CURRENT, GENRES, MOODS, WEIGHTS

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/health/catalog")
def readiness():
    return dict(catalog().manifest, ai_available=available(), rerank_model=RERANK_MODEL)


@router.get("/moods")
def moods():
    c = optional_catalog()
    return {
        "current": list(CURRENT),
        "desired": {k: v[0] for k, v in MOODS.items()},
        "genres": GENRES,
        "languages": c.languages if c else [],
        "weights": WEIGHTS,
        "version": c.manifest["version"] if c else None,
    }
