"""Assemble the FastAPI application used by Uvicorn and Vercel."""
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import load_environment
from .dependencies import lifespan
from .routes import movies, recommendations, system

load_environment()

app = FastAPI(title="Cinewatch", version="2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[(os.getenv("FRONTEND_ORIGIN") or "http://localhost:3000").strip().rstrip("/") or "http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(system.router)
app.include_router(movies.router)
app.include_router(recommendations.router)
