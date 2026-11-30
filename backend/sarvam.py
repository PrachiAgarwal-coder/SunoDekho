"""Thin client for Sarvam AI: speech-to-text, text-to-speech, translation and chat.

Endpoints and field names follow the official sarvamai SDK. The key is sent in the
`api-subscription-key` header. Callers must check config.has_sarvam() first; these
functions raise SarvamError on any failure so the API layer can fall back cleanly.
"""

import json

import httpx

from . import config
from .messages import BCP47


class SarvamError(Exception):
    pass


def _headers() -> dict:
    if not config.has_sarvam():
        raise SarvamError("SARVAM_API_KEY not set")
    return {"api-subscription-key": config.SARVAM_API_KEY}


async def _post(path: str, **kwargs) -> dict:
    try:
        async with httpx.AsyncClient(base_url=config.SARVAM_BASE, timeout=30) as client:
            resp = await client.post(path, headers=_headers(), **kwargs)
    except httpx.HTTPError as exc:
        raise SarvamError(f"network: {exc}") from exc
    if resp.status_code >= 400:
        raise SarvamError(f"{path} {resp.status_code}: {resp.text[:300]}")
    return resp.json()


async def speech_to_text(audio: bytes, filename: str = "speech.wav", mime: str = "audio/wav",
                         mode: str = "codemix", language: str = "unknown") -> dict:
    """Returns {"transcript": str, "language_code": str | None}."""
    data = await _post(
        "speech-to-text",
        data={"model": config.SARVAM_STT_MODEL, "mode": mode, "language_code": language},
        files={"file": (filename, audio, mime)},
    )
    return {"transcript": data.get("transcript", ""), "language_code": data.get("language_code")}


SPEAKERS = {"aditya", "ritu", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya", "amit", "dev", "ishita",
            "shreya", "ratan", "varun", "manan", "sumit", "roopa", "kabir", "aayan", "shubh", "ashutosh", "advait",
            "anand", "tanya", "tarun", "sunny", "mani", "gokul", "vijay", "shruti", "suhani", "mohit", "kavitha",
            "rehan", "soham", "rupali"}


async def text_to_speech(text: str, lang: str, speaker: str | None = None) -> str:
    """Returns base64-encoded WAV audio."""
    body = {
        "text": text[:2500],
        "target_language_code": BCP47.get(lang, "en-IN"),
        "model": config.SARVAM_TTS_MODEL,
        "pace": 1.1,
    }
    if speaker in SPEAKERS:
        body["speaker"] = speaker
    elif config.SARVAM_TTS_SPEAKER:
        body["speaker"] = config.SARVAM_TTS_SPEAKER
    data = await _post("text-to-speech", json=body)
    audios = data.get("audios") or []
    if not audios:
        raise SarvamError("text-to-speech returned no audio")
    return audios[0]


async def translate(text: str, target_lang: str, source_lang: str = "en") -> str:
    # sarvam-translate:v1 needs an explicit source language ("auto" is rejected).
    if source_lang in ("auto", "", None):
        source_lang = "en"
    if source_lang == target_lang:
        return text
    data = await _post(
        "translate",
        json={
            "input": text,
            "source_language_code": BCP47.get(source_lang, "en-IN"),
            "target_language_code": BCP47.get(target_lang, "en-IN"),
            "model": "sarvam-translate:v1",
        },
    )
    return data.get("translated_text", text)


def _chat_body(messages: list[dict], max_tokens: int, temperature: float) -> dict:
    # sarvam-105b reasons before answering by default; on a short max_tokens the reasoning
    # uses up the budget and the reply comes back empty. A voice companion needs fast, short
    # answers, so reasoning is turned off (null). sarvam-105b-conversations ignores it.
    return {"model": config.SARVAM_CHAT_MODEL, "messages": messages,
            "temperature": temperature, "max_tokens": max_tokens, "reasoning_effort": None}


async def chat(messages: list[dict], max_tokens: int = 400, temperature: float = 0.4) -> str:
    """OpenAI-style chat completion. Returns the assistant text with any <think> block removed."""
    data = await _post("v1/chat/completions", json=_chat_body(messages, max_tokens, temperature))
    try:
        content = data["choices"][0]["message"].get("content") or ""
    except (KeyError, IndexError) as exc:
        raise SarvamError("chat returned no choices") from exc
    if "</think>" in content:
        content = content.split("</think>", 1)[1]
    if not content.strip():
        raise SarvamError("chat returned an empty reply")
    return content.strip()


async def extract_intent(utterance: str, known_stops: list[str]) -> dict:
    """LLM fallback for utterances the rules could not parse. Returns a dict, never raises on bad JSON."""
    prompt = (
        "You extract bus trip requests from what a commuter in Bengaluru said, in any Indian "
        "language or mix. Reply with JSON only: "
        '{"intent": "set_trip"|"unknown", "route": string|null, "destination": string|null, '
        '"language": "hi"|"en"|"kn"|"ta"|"te"|"ml"|"other", "confidence": number}. '
        "Route numbers look like 500-D or 335E. Never invent a route that was not said. "
        f"Destination must be one of: {', '.join(known_stops)}; else null."
    )
    data = await _post(
        "v1/chat/completions",
        json=_chat_body([{"role": "system", "content": prompt}, {"role": "user", "content": utterance}],
                        max_tokens=200, temperature=0),
    )
    try:
        content = data["choices"][0]["message"].get("content") or ""
        start, end = content.find("{"), content.rfind("}")
        return json.loads(content[start : end + 1])
    except (KeyError, IndexError, ValueError):
        return {"intent": "unknown"}
