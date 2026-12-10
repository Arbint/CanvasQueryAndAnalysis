from fastapi import APIRouter, Depends, HTTPException

from app.config import settings
from app.dependencies import get_canvas_client
from app.services.canvas_client import CanvasAPIError, CanvasClient

router = APIRouter()


@router.get("/connection")
async def connection_status() -> dict:
    """What the server is configured with (never the values themselves)."""
    return {
        "token_configured": bool(settings.canvas_api_token),
        "url_configured": bool(settings.canvas_api_url),
    }


@router.get("/connection/verify")
async def verify_connection(canvas: CanvasClient = Depends(get_canvas_client)) -> dict:
    """Checks the token in use (the server's or the browser's) against Canvas."""
    try:
        await canvas.get_accounts()
    except CanvasAPIError as e:
        if e.status_code == 401:
            raise HTTPException(status_code=401, detail="Canvas rejected this token")
        raise HTTPException(status_code=502, detail=e.message)
    return {"ok": True}
