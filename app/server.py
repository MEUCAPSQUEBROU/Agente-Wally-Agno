from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import AsyncIterator

from agno.db.json import JsonDb
from agno.media import Image as AgnoImage
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.agents.wally import build_wally
from app.config import ROOT_DIR, settings

MAX_IMAGE_BYTES = 10 * 1024 * 1024
ALLOWED_IMAGE_MIME = {"image/jpeg", "image/png", "image/webp", "image/gif"}

WEB_DIR = Path(__file__).resolve().parent.parent / "web"
SESSIONS_DIR = ROOT_DIR / "data" / "sessions"
SESSIONS_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title=settings.app_name, version=settings.app_version)

_db = JsonDb(db_path=str(SESSIONS_DIR))
_agent = build_wally(db=_db)


@app.post("/api/session")
def create_session() -> dict[str, str]:
    return {"session_id": uuid.uuid4().hex}


@app.delete("/api/session/{session_id}")
def delete_session(session_id: str) -> dict[str, bool]:
    _agent.delete_session(session_id=session_id)
    return {"ok": True}


@app.post("/api/chat")
async def chat(
    message: str = Form(""),
    session_id: str | None = Form(None),
    image: UploadFile | None = File(None),
) -> StreamingResponse:
    text = message.strip()
    has_image = image is not None and image.filename

    if not text and not has_image:
        raise HTTPException(status_code=400, detail="message or image is required")

    images: list[AgnoImage] | None = None
    if has_image:
        if image.content_type not in ALLOWED_IMAGE_MIME:
            raise HTTPException(
                status_code=400,
                detail=f"unsupported image type: {image.content_type}",
            )
        content = await image.read()
        if not content:
            raise HTTPException(status_code=400, detail="empty image file")
        if len(content) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="image too large (max 10 MB)")
        images = [AgnoImage(content=content, mime_type=image.content_type)]

    prompt = text or (
        "O usuário enviou esta imagem sem texto. Aplique o roteiro de "
        "análise de imagens: diga o que a imagem é, transcreva o que for "
        "relevante, faça o diagnóstico técnico no contexto da WhatsApp "
        "Business Platform e sugira o próximo passo."
    )
    session_id = session_id or uuid.uuid4().hex

    async def event_stream() -> AsyncIterator[bytes]:
        yield _sse({"type": "session", "session_id": session_id})
        try:
            stream = _agent.arun(
                prompt,
                session_id=session_id,
                stream=True,
                images=images,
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
