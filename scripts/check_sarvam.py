"""Check every Sarvam call SunoDekho makes, with the key in your .env. Never prints the key.

Run inside the app container:
    docker compose exec app python scripts/check_sarvam.py
"""

import asyncio
import base64
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend import companion, config, sarvam  # noqa: E402

GREEN, RED, DIM, END = "\033[32m", "\033[31m", "\033[2m", "\033[0m"


async def check(name, coro):
    start = time.perf_counter()
    try:
        result = await coro
        print(f"{GREEN}PASS{END} {name} {DIM}({time.perf_counter() - start:.1f}s){END}")
        return result
    except Exception as exc:  # report everything, the point is to see the error
        print(f"{RED}FAIL{END} {name}: {str(exc)[:400]}")
        return None


async def main():
    if not config.has_sarvam():
        print(f"{RED}FAIL{END} SARVAM_API_KEY is not set inside the container. Check .env and restart docker compose.")
        return
    print(f"Key loaded ({len(config.SARVAM_API_KEY)} characters). Models: stt={config.SARVAM_STT_MODEL}, "
          f"tts={config.SARVAM_TTS_MODEL}, chat={config.SARVAM_CHAT_MODEL}\n")

    audio_b64 = await check("Text to speech (Bulbul, Hindi)",
                            sarvam.text_to_speech("मुझे सिल्क बोर्ड जाना है", "hi"))

    if audio_b64:
        heard = await check("Speech to text (Saaras, codemix) on that audio",
                            sarvam.speech_to_text(base64.b64decode(audio_b64)))
        if heard:
            print(f"     heard: {heard['transcript']!r} (language {heard.get('language_code')})")

    translated = await check("Translate English announcement to Hindi",
                             sarvam.translate("Route 500-D to Central Silk Board will arrive shortly.", "hi"))
    if translated:
        print(f"     {translated!r}")

    raw = await check("Chat model reachable",
                      sarvam.chat([{"role": "user", "content": "Reply with the word OK."}], max_tokens=20))
    if raw:
        print(f"     {raw!r}")

    state = {"origin": "Tin Factory", "phase": "setup", "pending": None, "events": []}
    for said in ["theek hai", "mujhe Marathahalli jaana hai"]:
        out = await check(f"Companion reply to {said!r}", companion.respond(said, "hi", [], state))
        if out:
            print(f"     reply: {out['reply']!r}\n     action: {out['action']}")


asyncio.run(main())
