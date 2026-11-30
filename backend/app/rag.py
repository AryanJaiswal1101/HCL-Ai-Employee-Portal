"""Small dependency-free retrieval (BM25) over handbook text. No vector DB, no embeddings API needed."""
import math
import re
from collections import Counter
from dataclasses import dataclass

STOP = set(
    "a an the and or but if of to in on at by for with from is are was were be been am do does did "
    "i me my we our you your it its this that these those what which who how when where why can could "
    "should would will shall may might must about into as not no any there their they them please tell "
    "give get have has had much many".split()
)
# Tiny synonym map so common phrasings still hit the right handbook section.
SYNONYMS = {
    "wfh": ["work", "home", "hybrid", "remote"],
    "remote": ["work", "home", "hybrid"],
    "vacation": ["leave"], "holiday": ["leave"], "holidays": ["leave"], "pto": ["leave"],
    "sick": ["leave", "emergency"],
    "salary": ["payroll"], "pay": ["payroll"], "payslip": ["payroll"], "payslips": ["payroll"],
    "laptop": ["it", "support"], "password": ["it", "support"], "wifi": ["it", "support", "network"],
    "timing": ["hours"], "timings": ["hours"], "shift": ["hours"], "office": ["hours", "attendance"],
    "harassment": ["conduct", "grievance"], "complaint": ["grievance"],
    "training": ["learning"], "course": ["learning"], "appraisal": ["performance"],
    "hacking": ["security"], "phishing": ["security"], "fire": ["emergency", "safety"],
}


def _stem(w: str) -> str:
    for suf in ("ing", "ed", "es", "s"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def tokenize(text: str, expand: bool = False) -> list[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    out: list[str] = []
    for w in words:
        if w in STOP or len(w) < 2:
            continue
        out.append(_stem(w))
        if expand:
            out.extend(_stem(s) for s in SYNONYMS.get(w, []))
    return out


@dataclass
class Chunk:
    title: str
    version: int
    heading: str
    text: str


def chunk_document(title: str, version: int, content: str, max_chars: int = 900) -> list[Chunk]:
    """Split by markdown-style headings, then pack paragraphs up to max_chars."""
    chunks: list[Chunk] = []
    heading = title
    buf: list[str] = []

    def flush():
        body = "\n".join(buf).strip()
        if body:
            chunks.append(Chunk(title, version, heading, body))
        buf.clear()

    size = 0
    for para in re.split(r"\n\s*\n", content.replace("\r\n", "\n")):
        para = para.strip()
        if not para:
            continue
        lines = para.split("\n")
        if lines[0].lstrip().startswith("#"):
            flush()
            size = 0
            heading = lines[0].lstrip("# ").strip() or title
            para = "\n".join(lines[1:]).strip()
            if not para:
                continue
        if size + len(para) > max_chars and buf:
            flush()
            size = 0
        buf.append(para)
        size += len(para)
        while size > max_chars * 2:  # very long paragraph
            flush()
            size = 0
    flush()
    return chunks


def retrieve(question: str, chunks: list[Chunk], k: int = 4) -> list[Chunk]:
    q_terms = set(tokenize(question, expand=True))
    if not q_terms or not chunks:
        return []
    docs = [Counter(tokenize(f"{c.heading} {c.heading} {c.text}")) for c in chunks]
    n = len(docs)
    avg = sum(sum(d.values()) for d in docs) / n or 1.0
    df = Counter(t for d in docs for t in d)
    k1, b = 1.5, 0.75
    scored = []
    for chunk, d in zip(chunks, docs):
        length = sum(d.values())
        score = 0.0
        for t in q_terms:
            if t in d:
                idf = math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5))
                score += idf * d[t] * (k1 + 1) / (d[t] + k1 * (1 - b + b * length / avg))
        if score > 0:
            scored.append((score, chunk))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [c for _, c in scored[:k]]
