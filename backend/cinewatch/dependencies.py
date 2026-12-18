"""HTTP client lifecycle and dependencies shared by API routes."""
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Request

from .integrations.tmdb import TMDB


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=6) as client:
        app.state.client = client
        yield


async def http_client(request: Request):
    client = getattr(request.app.state, "client", None)
    if client is not None and not client.is_closed:
        yield client
    else:
        # Some serverless ASGI adapters do not run lifespan handlers.
        async with httpx.AsyncClient(timeout=6) as temporary:
            yield temporary


HttpClient = Annotated[httpx.AsyncClient, Depends(http_client)]


def movie_service(client: HttpClient) -> TMDB:
    return TMDB(client)


Movies = Annotated[TMDB, Depends(movie_service)]
