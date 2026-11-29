import logging
import os
import stat
from contextlib import asynccontextmanager
from pathlib import Path

import anyio
from fastapi import APIRouter, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.responses import RedirectResponse, Response
from starlette.types import Scope

from app.api.router import api_router
from app.core.body_limit import BodyLimitMiddleware
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.db.diagnostics import log_sqlite_snapshot
from app.db.session import engine

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("fleng")
logger.setLevel(logging.INFO)

# backend/app/main.py -> backend/app -> backend -> repository root
_REPO_ROOT = Path(__file__).resolve().parents[2]
_DEFAULT_FRONTEND_DIR = _REPO_ROOT / "frontend"


class WebsiteFiles(StaticFiles):
    """Serve the static frontend with clean page URLs.

    Pages are the top-level `*.html` files. `/dashboard` serves `dashboard.html`;
    legacy `/dashboard.html` (and `/index.html`) answer 301 to the clean path with the
    query string kept (browsers keep the fragment). Assets and nested paths are served
    unchanged. `netlify.toml` mirrors these rules for the Netlify deployment.
    Every response is revalidated after each website release.
    """

    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await self._clean_url_response(path, scope)
        if response is None:
            response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-cache"
        return response

    async def _clean_url_response(self, path: str, scope: Scope) -> Response | None:
        # Only single-segment paths can be pages; methods other than GET/HEAD keep the
        # parent's 405. A trailing slash (`/dashboard/`) is not a page URL.
        if scope["method"] not in ("GET", "HEAD") or os.sep in path:
            return None
        if path.endswith(".html"):
            if await self._find_page(path) is None:
                return None
            stem = path.removesuffix(".html")
            target = "/" if stem == "index" else f"/{stem}"
            query = scope.get("query_string", b"").decode("latin-1")
            return RedirectResponse(
                f"{target}?{query}" if query else target,
                status_code=status.HTTP_301_MOVED_PERMANENTLY,
            )
        if "." in path or scope["path"].endswith("/") or path == "index":
            return None
        found = await self._find_page(f"{path}.html")
        if found is None:
            return None
        return self.file_response(found[0], found[1], scope)

    async def _find_page(self, name: str) -> tuple[str, os.stat_result] | None:
        full_path, stat_result = await anyio.to_thread.run_sync(self.lookup_path, name)
        if stat_result is None or not stat.S_ISREG(stat_result.st_mode):
            return None
        return full_path, stat_result


def _resolve_frontend_dir(configured: str | None) -> Path | None:
    """Return the static frontend directory, or `None` when it is absent.

    The frontend is plain HTML/CSS/JavaScript with no build step, so it can be
    served directly. Returning `None` keeps the API usable (and tests importable)
    when the directory is missing.
    """
    directory = Path(configured).expanduser() if configured else _DEFAULT_FRONTEND_DIR
    return directory if directory.is_dir() else None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    logger.info("Fleng API starting (env=%s, port=%s)", settings.app_env, settings.port)
    if settings.is_production:
        await log_sqlite_snapshot(engine, "fastapi_startup")
    yield
    logger.info("Fleng API stopped")


def create_app(*, local_preview_router: APIRouter | None = None) -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Fleng API", version="0.1.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(BodyLimitMiddleware, max_bytes=settings.http_max_body_bytes)
    register_exception_handlers(app)
    if local_preview_router is not None:
        if settings.app_env != "development":
            raise RuntimeError("Local preview routes require development mode")
        app.include_router(local_preview_router, prefix="/api/v1")
    app.include_router(api_router, prefix="/api/v1")

    # Keep unknown `/api/*` paths on the JSON error envelope: without this they
    # would fall through to the static mount below and return a plain-text 404.
    # Registered after the real routes, so it only catches unmatched API paths.
    @app.api_route(
        "/api/{_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        include_in_schema=False,
    )
    async def _api_not_found(_path: str) -> None:
        raise HTTPException(status_code=404, detail="Not found")

    # Mounted last so /api/v1 and the auto-generated docs take precedence. The
    # static frontend is served from the same origin as the API, which keeps the
    # HttpOnly refresh cookie first-party and removes the need for CORS.
    frontend_dir = _resolve_frontend_dir(settings.frontend_dir)
    if settings.is_production and frontend_dir is None:
        raise RuntimeError(
            "Production requires the frontend directory; ship frontend/ or set FRONTEND_DIR"
        )
    if frontend_dir is not None:
        app.mount("/", WebsiteFiles(directory=frontend_dir, html=True), name="frontend")
        logger.info("Serving static frontend from %s", frontend_dir)

    return app


app = create_app()
