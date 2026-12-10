from collections import OrderedDict
from functools import lru_cache

from fastapi import Header, HTTPException

from app.config import settings
from app.services.canvas_client import CanvasClient

# Sent as the 401 detail when the server has no token and the browser sent none.
TOKEN_REQUIRED = "canvas_token_required"

# Pooled clients for tokens entered in browsers, newest last. Kept small: one
# per person using the app.
_MAX_BROWSER_CLIENTS = 16
_browser_clients: "OrderedDict[str, CanvasClient]" = OrderedDict()


@lru_cache
def _server_client() -> CanvasClient:
    return CanvasClient(base_url=settings.canvas_api_url, token=settings.canvas_api_token)


def _browser_client(token: str) -> CanvasClient:
    client = _browser_clients.get(token)
    if client is None:
        client = CanvasClient(base_url=settings.canvas_api_url, token=token)
        _browser_clients[token] = client
        while len(_browser_clients) > _MAX_BROWSER_CLIENTS:
            _browser_clients.popitem(last=False)
    else:
        _browser_clients.move_to_end(token)
    return client


def get_canvas_client(x_canvas_token: str | None = Header(default=None)) -> CanvasClient:
    """
    The server's CANVAS_API_TOKEN when set; otherwise the token the browser
    sent in the X-Canvas-Token header.
    """
    if not settings.canvas_api_url:
        raise HTTPException(status_code=503, detail="CANVAS_API_URL is not set on the server")
    if settings.canvas_api_token:
        return _server_client()
    token = (x_canvas_token or "").strip()
    if not token:
        raise HTTPException(status_code=401, detail=TOKEN_REQUIRED)
    return _browser_client(token)


async def close_canvas_clients() -> None:
    if settings.canvas_api_token and settings.canvas_api_url:
        await _server_client().aclose()
    for client in _browser_clients.values():
        await client.aclose()
    _browser_clients.clear()
