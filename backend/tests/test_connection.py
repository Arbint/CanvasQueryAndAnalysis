import httpx
import pytest
import respx

from app import dependencies
from app.config import settings
from app.dependencies import get_canvas_client
from app.main import app


CANVAS_BASE = "https://canvas.test"


def _no_override():
    app.dependency_overrides.pop(get_canvas_client, None)


@pytest.fixture(autouse=True)
def _test_settings(monkeypatch):
    # Independent of the machine's .env / environment.
    monkeypatch.setattr(settings, "canvas_api_url", CANVAS_BASE)
    monkeypatch.setattr(settings, "canvas_api_token", "")
    dependencies._browser_clients.clear()
    dependencies._server_client.cache_clear()
    yield
    dependencies._browser_clients.clear()
    dependencies._server_client.cache_clear()


def test_status_reports_what_is_configured_without_values(client, monkeypatch):
    monkeypatch.setattr(settings, "canvas_api_token", "")
    resp = client.get("/api/connection")
    assert resp.status_code == 200
    assert resp.json() == {"token_configured": False, "url_configured": True}


def test_no_token_anywhere_is_401(client, monkeypatch):
    saved = app.dependency_overrides.copy()
    _no_override()
    try:
        monkeypatch.setattr(settings, "canvas_api_token", "")
        resp = client.get("/api/connection/verify")
        assert resp.status_code == 401
        assert resp.json()["detail"] == dependencies.TOKEN_REQUIRED
    finally:
        app.dependency_overrides.update(saved)


def test_missing_url_is_503(client, monkeypatch):
    saved = app.dependency_overrides.copy()
    _no_override()
    try:
        monkeypatch.setattr(settings, "canvas_api_url", "")
        resp = client.get("/api/connection/verify", headers={"X-Canvas-Token": "abc"})
        assert resp.status_code == 503
    finally:
        app.dependency_overrides.update(saved)


@respx.mock
def test_browser_token_is_sent_to_canvas(client, monkeypatch):
    saved = app.dependency_overrides.copy()
    _no_override()
    try:
        monkeypatch.setattr(settings, "canvas_api_token", "")
        route = respx.get(f"{CANVAS_BASE}/api/v1/accounts").mock(
            return_value=httpx.Response(200, json=[])
        )
        resp = client.get("/api/connection/verify", headers={"X-Canvas-Token": "browser-token"})
        assert resp.status_code == 200
        assert route.calls.last.request.headers["Authorization"] == "Bearer browser-token"
    finally:
        app.dependency_overrides.update(saved)


@respx.mock
def test_rejected_token_is_401(client, monkeypatch):
    saved = app.dependency_overrides.copy()
    _no_override()
    try:
        monkeypatch.setattr(settings, "canvas_api_token", "")
        respx.get(f"{CANVAS_BASE}/api/v1/accounts").mock(
            return_value=httpx.Response(401, json={"errors": [{"message": "Invalid access token."}]})
        )
        resp = client.get("/api/connection/verify", headers={"X-Canvas-Token": "bad-token"})
        assert resp.status_code == 401
        assert resp.json()["detail"] == "Canvas rejected this token"
    finally:
        app.dependency_overrides.update(saved)


@respx.mock
def test_server_token_wins_over_browser_token(client, monkeypatch):
    saved = app.dependency_overrides.copy()
    _no_override()
    try:
        monkeypatch.setattr(settings, "canvas_api_token", "server-token")
        route = respx.get(f"{CANVAS_BASE}/api/v1/accounts").mock(
            return_value=httpx.Response(200, json=[])
        )
        client.get("/api/connection/verify", headers={"X-Canvas-Token": "browser-token"})
        assert route.calls.last.request.headers["Authorization"] == "Bearer server-token"
    finally:
        app.dependency_overrides.update(saved)
