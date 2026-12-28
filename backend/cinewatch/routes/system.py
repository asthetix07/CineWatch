"""Health checks and discovery options."""
from fastapi import APIRouter

from ..catalog import catalog, optional_catalog
from ..integrations.cloudflare import rerank_info
from ..taxonomy import CURRENT, GENRES, MOODS, WEIGHTS

router = APIRouter()


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/health/catalog")
def readiness():
    return dict(catalog().manifest, **rerank_info())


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
