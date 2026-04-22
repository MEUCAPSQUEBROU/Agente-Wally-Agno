from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import AsyncIterator

from agno.db.in_memory import InMemoryDb
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.agents.wally import build_wally
from app.config import settings

WEB_DIR = Path(__file__).resolve().parent.parent / "web"

app = FastAPI(title=settings.app_name, version=settings.app_version)

_db = InMemoryDb()
_agent = build_wally(db=_db)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    session_id: str | None = None


@app.post("/api/session")
def create_session() -> dict[str, str]:
    return {"session_id": uuid.uuid4().hex}


@app.delete("/api/session/{session_id}")
def delete_session(session_id: str) -> dict[str, bool]:
    _agent.delete_session(session_id=session_id)
    return {"ok": True}


@app.post("/api/chat")
async def chat(req: ChatRequest) -> StreamingResponse:
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="message is empty")

    session_id = req.session_id or uuid.uuid4().hex

    async def event_stream() -> AsyncIterator[bytes]:
        yield _sse({"type": "session", "session_id": session_id})
        try:
            stream = _agent.arun(
                req.message,
                session_id=session_id,
                stream=True,
            )
            async for event in stream:
                name = getattr(event, "event", "")
                if name == "RunContent":
                    delta = getattr(event, "content", None)
                    if delta:
                        yield _sse({"type": "delta", "content": str(delta)})
                elif name == "RunCompleted":
                    yield _sse({"type": "done"})
                elif name == "RunError":
                    yield _sse(
                        {"type": "error", "content": str(getattr(event, "content", "erro"))}
                    )
        except Exception as exc:
            yield _sse({"type": "error", "content": f"{type(exc).__name__}: {exc}"})

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "provider": settings.default_provider,
        "model": settings.default_model_id,
    }


app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")


def _sse(payload: dict) -> bytes:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
