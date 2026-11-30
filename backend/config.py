"""Settings from environment variables. Every key is optional: the app always starts without them."""

import os


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


SARVAM_API_KEY = _env("SARVAM_API_KEY")
SARVAM_BASE = _env("SARVAM_BASE", "https://api.sarvam.ai")
SARVAM_STT_MODEL = _env("SARVAM_STT_MODEL", "saaras:v3")
SARVAM_TTS_MODEL = _env("SARVAM_TTS_MODEL", "bulbul:v3")
SARVAM_TTS_SPEAKER = _env("SARVAM_TTS_SPEAKER")  # empty = model default
SARVAM_CHAT_MODEL = _env("SARVAM_CHAT_MODEL", "sarvam-105b")

VISION_API_KEY = _env("VISION_API_KEY")
VISION_API_BASE = _env("VISION_API_BASE", "https://api.openai.com/v1")
VISION_MODEL = _env("VISION_MODEL", "gpt-4o")


def has_sarvam() -> bool:
    return bool(SARVAM_API_KEY) and not SARVAM_API_KEY.startswith("your_")


def has_vision() -> bool:
    return bool(VISION_API_KEY) and not VISION_API_KEY.startswith("your_")
