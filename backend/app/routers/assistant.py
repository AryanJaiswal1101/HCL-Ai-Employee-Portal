import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import llm
from ..deps import audit, current_user, get_db
from ..models import User
from ..rag import Chunk, chunk_document, retrieve
from ..schemas import ChatIn
from .policies import latest_policies

log = logging.getLogger("portal.assistant")
router = APIRouter(prefix="/api/assistant", tags=["assistant"])

SYSTEM = (
    "You are the HCL Capital employee handbook assistant. Answer ONLY from the handbook excerpts provided. "
    "If the excerpts do not contain the answer, say you could not find it in the handbook and suggest contacting HR. "
    "Never invent policies, numbers, dates or entitlements. Be concise and friendly, mention the section name you used, "
    "and reply in plain text without markdown symbols such as ** or #. Short greetings are fine to answer briefly."
)


def _fallback(chunks: list[Chunk], reason: str) -> str:
    if not chunks:
        return f"{reason}\n\nI also could not find a matching section in the handbook. Please contact HR."
    body = "\n\n".join(f"{c.heading} ({c.title}):\n{c.text}" for c in chunks[:2])
    return f"{reason}\n\nMost relevant handbook text:\n\n{body}"


@router.get("/status")
def status(user: User = Depends(current_user)):
    cfg = llm.get_config()
    return {"configured": bool(cfg), "provider": cfg.provider if cfg else None, "model": cfg.model if cfg else None}


@router.post("/chat")
def chat(data: ChatIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    chunks = [c for p in latest_policies(db) for c in chunk_document(p.title, p.version, p.content)]
    # Include the previous user turn so follow-ups like "and for sick leave?" still retrieve well.
    prev_user = next((t.text for t in reversed(data.history) if t.role == "user"), "")
    hits = retrieve(f"{data.question} {prev_user[:200]}" if len(data.question.split()) < 5 else data.question, chunks)

    context = "\n\n".join(f"[{c.title} - {c.heading}]\n{c.text}" for c in hits) or "(no matching handbook excerpts)"
    messages = [{"role": t.role, "content": t.text} for t in data.history[-6:]]
    messages.append({"role": "user", "content": f"HANDBOOK EXCERPTS:\n{context}\n\nQUESTION: {data.question}"})

    cfg = llm.get_config()
    provider, model, fallback = None, None, False
    if not cfg:
        answer = _fallback(hits, "No AI API key is configured on the server, so here is the raw handbook match instead.")
        fallback = True
    else:
        try:
            answer = llm.complete(cfg, SYSTEM, messages)
            provider, model = cfg.provider, cfg.model
        except llm.LLMError as e:
            log.warning("LLM call failed: %s", e)
            answer = _fallback(hits, f"The AI service had a problem: {e}")
            fallback = True

    audit(db, user, "assistant_question", data.question[:250])
    sources = list({(c.title, c.heading): {"title": c.title, "section": c.heading, "version": c.version}
                    for c in hits}.values())
    return {"answer": answer, "provider": provider, "model": model, "fallback": fallback,
            "sources": sources, "context_found": bool(hits)}
