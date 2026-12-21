"""Acces centralise a l'API Claude : modele, client, lecture des reponses.

Tous les appels a Claude passent par ici, pour qu'un changement de modele ou de
parametre se fasse a un seul endroit.
"""

import json
import logging
import os
import re
from typing import Any, Iterable

from anthropic import Anthropic

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "claude-opus-5-5"

# Modeles qui acceptent le repli automatique cote serveur quand une requete est refusee
# par les filtres de securite (voir la doc Anthropic "server-side fallback").
_FALLBACK_MODELS = {"claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-1", "claude-fable-5-2"}
_FALLBACK_BETA = "server-side-fallback-2026-07-01"

_client: Anthropic | None = None


class ClaudeUnavailable(ValueError):
    """Claude n'a pas pu produire de reponse exploitable."""


def model_for(kind: str = "default") -> str:
    """Modele a utiliser. `kind` vaut "vision", "chat" ou "default"."""
    specific = {
        "vision": os.getenv("ANTHROPIC_VISION_MODEL"),
        "chat": os.getenv("ANTHROPIC_CHAT_MODEL"),
    }.get(kind)
    return specific or os.getenv("ANTHROPIC_MODEL") or DEFAULT_MODEL


def is_configured() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def get_client() -> Anthropic:
    global _client
    if _client is None:
        if not is_configured():
            raise ClaudeUnavailable("ANTHROPIC_API_KEY manquante")
        _client = Anthropic()
    return _client


def _request_options(model: str, effort: str | None) -> dict[str, Any]:
    options: dict[str, Any] = {}
    if effort:
        options["output_config"] = {"effort": effort}
    if model in _FALLBACK_MODELS:
        options["extra_headers"] = {"anthropic-beta": _FALLBACK_BETA}
        options["extra_body"] = {"fallbacks": "default"}
    return options


def response_text(message: Any) -> str:
    """Texte de la reponse, en ignorant les blocs de reflexion et autres blocs non textuels."""
    if getattr(message, "stop_reason", None) == "refusal":
        raise ClaudeUnavailable("Requete refusee par Claude")
    parts = [block.text for block in message.content if getattr(block, "type", None) == "text"]
    text = "".join(parts).strip()
    if not text:
        raise ClaudeUnavailable("Reponse vide")
    return text


def parse_json(raw: str) -> dict[str, Any]:
    """Lit un objet JSON dans une reponse, meme entoure de ``` ou de texte."""
    cleaned = raw.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    try:
        value = json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start == -1 or end <= start:
            raise ClaudeUnavailable("Aucun JSON dans la reponse")
        try:
            value = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as exc:
            raise ClaudeUnavailable(f"JSON invalide : {exc}") from exc
    if not isinstance(value, dict):
        raise ClaudeUnavailable("La reponse JSON n'est pas un objet")
    return value


def ask_json(content: Any, *, kind: str = "default", max_tokens: int = 4096, effort: str | None = "low") -> dict[str, Any]:
    """Envoie un message et renvoie l'objet JSON de la reponse."""
    model = model_for(kind)
    message = get_client().messages.create(
        model=model,
        max_tokens=max_tokens,
        messages=[{"role": "user", "content": content}],
        **_request_options(model, effort),
    )
    return parse_json(response_text(message))


def stream_text(
    messages: list[dict[str, Any]],
    *,
    system: str | None = None,
    kind: str = "default",
    max_tokens: int = 16000,
    effort: str | None = None,
) -> Iterable[str]:
    model = model_for(kind)
    kwargs: dict[str, Any] = {"model": model, "max_tokens": max_tokens, "messages": messages}
    if system:
        kwargs["system"] = system
    kwargs.update(_request_options(model, effort))
    with get_client().messages.stream(**kwargs) as stream:
        yield from stream.text_stream
