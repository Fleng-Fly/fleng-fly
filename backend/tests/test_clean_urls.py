"""Clean page URLs: `/dashboard` serves `dashboard.html`, `/dashboard.html` answers 301.

The page inventory is read from `frontend/` so a new top-level page is covered
automatically. `scripts/test-clean-urls.mjs` checks the same rules in `netlify.toml`.
"""

from pathlib import Path

import pytest
from httpx import AsyncClient

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
PAGES = sorted(p.stem for p in FRONTEND.glob("*.html") if p.stem != "index")


def test_page_inventory_is_complete() -> None:
    assert PAGES == [
        "course",
        "course-words",
        "courses",
        "dashboard",
        "install",
        "leaderboard",
        "lesson",
        "login",
        "offline",
        "placement-test",
        "progress",
        "reading",
        "register",
        "reset-password",
        "settings",
        "vocabulary",
    ]


@pytest.mark.parametrize("page", PAGES)
async def test_clean_url_serves_the_page(client: AsyncClient, page: str) -> None:
    response = await client.get(f"/{page}")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["cache-control"] == "no-cache"
    assert response.text == (FRONTEND / f"{page}.html").read_text(encoding="utf-8")


@pytest.mark.parametrize("page", PAGES)
async def test_legacy_html_url_redirects_permanently(client: AsyncClient, page: str) -> None:
    response = await client.get(f"/{page}.html")
    assert response.status_code == 301
    assert response.headers["location"] == f"/{page}"
    # The redirect target is final: following it never loops back to a redirect.
    assert (await client.get(response.headers["location"])).status_code == 200


async def test_legacy_index_redirects_to_root(client: AsyncClient) -> None:
    response = await client.get("/index.html")
    assert response.status_code == 301
    assert response.headers["location"] == "/"
    assert (await client.get("/")).status_code == 200


async def test_legacy_redirect_keeps_the_query_string(client: AsyncClient) -> None:
    response = await client.get("/lesson.html?slug=greetings-and-introductions&view=results")
    assert response.status_code == 301
    assert response.headers["location"] == "/lesson?slug=greetings-and-introductions&view=results"
    response = await client.get("/course.html?slug=a%26b")
    assert response.headers["location"] == "/course?slug=a%26b"


async def test_head_requests_follow_the_same_rules(client: AsyncClient) -> None:
    assert (await client.head("/dashboard")).status_code == 200
    head = await client.head("/dashboard.html")
    assert head.status_code == 301
    assert head.headers["location"] == "/dashboard"


async def test_clean_url_keeps_query_parameters(client: AsyncClient) -> None:
    response = await client.get("/lesson?slug=greetings-and-introductions")
    assert response.status_code == 200
    assert 'id="lesson' in response.text


@pytest.mark.parametrize(
    "path",
    [
        "/missing",
        "/missing.html",
        "/index",
        "/dashboard/",
        "/js/dashboard",
        "/css/app",
        "/js/api",
    ],
)
async def test_unknown_or_non_page_paths_are_404(client: AsyncClient, path: str) -> None:
    assert (await client.get(path)).status_code == 404


async def test_assets_are_not_rewritten(client: AsyncClient) -> None:
    for path in ("/js/api.js", "/css/app.css", "/manifest.webmanifest", "/sw.js"):
        response = await client.get(path)
        assert response.status_code == 200, path
        assert "location" not in response.headers, path


async def test_api_routes_are_not_rewritten(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/health")).status_code == 200
    missing = await client.get("/api/v1/dashboard")
    assert missing.status_code == 404
    assert missing.headers["content-type"].startswith("application/json")
    assert (await client.get("/api/v1/dashboard.html")).status_code == 404


async def test_page_urls_reject_writes(client: AsyncClient) -> None:
    assert (await client.post("/dashboard")).status_code == 405
    assert (await client.post("/dashboard.html")).status_code == 405
