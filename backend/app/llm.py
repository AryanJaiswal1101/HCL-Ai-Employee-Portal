"""LLM access through HTTPS and API keys, with resilient retries."""

import os
import time
from dataclasses import dataclass

import httpx


PROVIDERS = {
    "gemini": (
        "GEMINI_API_KEY",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "gemini-flash-latest",
    ),
    "groq": (
        "GROQ_API_KEY",
        "https://api.groq.com/openai/v1",
        "llama-3.3-70b-versatile",
    ),
    "openrouter": (
        "OPENROUTER_API_KEY",
        "https://openrouter.ai/api/v1",
        "meta-llama/llama-3.3-70b-instruct:free",
    ),
    "openai": (
        "OPENAI_API_KEY",
        "https://api.openai.com/v1",
        "gpt-4o-mini",
    ),
    "custom": (
        "LLM_API_KEY",
        os.getenv("LLM_BASE_URL", ""),
        os.getenv("LLM_MODEL", ""),
    ),
}


class LLMError(Exception):
    pass


@dataclass
class LLMConfig:
    provider: str
    api_key: str
    base_url: str
    model: str


def get_config() -> LLMConfig | None:
    wanted = os.getenv("LLM_PROVIDER", "auto").strip().lower()
    order = list(PROVIDERS) if wanted in ("", "auto") else [wanted]

    for name in order:
        if name not in PROVIDERS:
            continue

        env, base, default_model = PROVIDERS[name]
        key = os.getenv(env, "").strip()

        if not key:
            continue

        model = os.getenv("LLM_MODEL", "").strip() or default_model

        if name == "custom":
            base = os.getenv("LLM_BASE_URL", "").strip()

        base = base.rstrip("/")

        if base and model:
            return LLMConfig(name, key, base, model)

    return None


def complete(
    cfg: LLMConfig,
    system: str,
    messages: list[dict],
    timeout: float = 120.0,
) -> str:

    payload = {
        "model": cfg.model,
        "messages": [
            {"role": "system", "content": system},
            *messages,
        ],
        "temperature": 0.2,
    }

    headers = {
        "Authorization": f"Bearer {cfg.api_key}",
        "Content-Type": "application/json",
    }

    # Retry temporary server and rate-limit errors.
    max_attempts = 4
    retryable_statuses = (408, 429, 500, 502, 503, 504)
    last_error = None

    for attempt in range(max_attempts):
        try:
            response = httpx.post(
                f"{cfg.base_url}/chat/completions",
                json=payload,
                headers=headers,
                timeout=httpx.Timeout(timeout, connect=15.0),
            )

            if response.status_code in retryable_statuses:
                last_error = _explain(cfg, response)

                if attempt < max_attempts - 1:
                    wait_seconds = min(2 ** (attempt + 1), 15)
                    print(
                        f"AI provider temporarily unavailable. "
                        f"Retrying in {wait_seconds} seconds "
                        f"(attempt {attempt + 1}/{max_attempts})."
                    )
                    time.sleep(wait_seconds)
                    continue

                break

            if response.status_code >= 400:
                raise LLMError(_explain(cfg, response))

            data = response.json()
            answer = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
            )

            if isinstance(answer, list):
                answer = "".join(
                    item.get("text", "")
                    for item in answer
                    if isinstance(item, dict)
                )

            answer = str(answer).strip()

            if not answer:
                raise LLMError(
                    f"{cfg.provider} returned an empty answer "
                    f"(model: {cfg.model})."
                )

            return answer

        except httpx.HTTPError as error:
            last_error = error

            if attempt < max_attempts - 1:
                wait_seconds = min(2 ** (attempt + 1), 15)
                print(
                    f"AI connection problem. Retrying in "
                    f"{wait_seconds} seconds."
                )
                time.sleep(wait_seconds)

        except (KeyError, IndexError, ValueError) as error:
            raise LLMError(
                f"Unexpected response from {cfg.provider}: {error}"
            ) from error

    raise LLMError(
        f"Could not get an answer from {cfg.provider} "
        f"after {max_attempts} attempts. "
        f"Last error: {last_error}"
    )


def _explain(cfg: LLMConfig, response: httpx.Response) -> str:
    try:
        body = response.json()
        body = body[0] if isinstance(body, list) and body else body
        detail = (
            (body.get("error") or {}).get("message")
            or str(body)
        )
    except ValueError:
        detail = response.text

    hints = {
        400: "Check the model name and request format.",
        401: "The API key was rejected. Check your .env file.",
        403: "The API key cannot access this model or region.",
        404: "Model not found. Check the configured model name.",
        408: "The AI provider timed out.",
        429: "Rate limit or free quota reached. Wait and retry.",
        500: "The AI provider encountered an internal error.",
        502: "The AI provider gateway returned an error.",
        503: "The AI model is temporarily unavailable or overloaded.",
        504: "The AI provider gateway timed out.",
    }

    return (
        f"{cfg.provider} error {response.status_code}: "
        f"{detail[:300]} {hints.get(response.status_code, '')}"
    ).strip()
