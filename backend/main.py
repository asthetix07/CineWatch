"""FastAPI entry point for local development and Vercel."""
if __package__:
    from .cinewatch.api import app
else:
    from cinewatch.api import app

__all__ = ["app"]
