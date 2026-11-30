"""Match place names by how they sound, whatever script the speech recogniser wrote them in.

Chrome's Hindi recogniser can write Marathahalli as मराठाहल्ली, मराठहल्ली or माराथहल्ली, and an
English place said inside a Hindi sentence comes back in Devanagari. So we romanise any Indic
script generically (Devanagari, Kannada, Tamil, Telugu, Bengali...) from Unicode character names,
then reduce both sides to a rough sound key before comparing.
"""

import re
import unicodedata

VOWELS = {"A", "AA", "I", "II", "U", "UU", "E", "EE", "AI", "O", "OO", "AU", "VOCALIC R"}


def romanise(text: str) -> str:
    out: list[str] = []
    for ch in text:
        if ch.isascii():
            out.append(ch.lower())
            continue
        try:
            name = unicodedata.name(ch)
        except ValueError:
            continue
        parts = name.split(" ", 1)
        if len(parts) < 2:
            continue
        rest = parts[1]
        if rest.startswith("LETTER "):
            letter = rest[7:]
            if letter in VOWELS:
                out.append(letter.lower().replace("vocalic r", "ri"))
            else:
                out.append(letter.lower())  # consonant with its inherent "a"
        elif rest.startswith("VOWEL SIGN "):
            if out and out[-1].endswith("a"):
                out[-1] = out[-1][:-1]
            out.append(rest[11:].lower().replace("vocalic r", "ri"))
        elif rest in ("SIGN VIRAMA", "SIGN HALANT") or rest.endswith("VIRAMA"):
            if out and out[-1].endswith("a"):
                out[-1] = out[-1][:-1]
        elif rest in ("SIGN ANUSVARA", "SIGN CANDRABINDU"):
            out.append("n")
        elif rest.startswith("DIGIT "):
            out.append(str(unicodedata.digit(ch)))
        elif ch.isspace() or rest.startswith("DANDA"):
            out.append(" ")
    return "".join(out)


def sound_key(text: str) -> str:
    """A rough phonetic key: same for 'Marathahalli', 'मराठाहल्ली' and 'maratahalli'."""
    s = romanise(text)
    s = re.sub(r"[^a-z ]", " ", s)
    s = s.replace("w", "v").replace("z", "j").replace("q", "k").replace("x", "ks")
    s = s.replace("ph", "f").replace("sh", "s").replace("ee", "i").replace("oo", "u")
    s = s.replace("h", "")                      # aspiration and loose h's
    s = re.sub(r"([a-z])\1+", r"\1", s)        # doubled letters
    s = re.sub(r"(?<=[a-z])a\b", "", s)        # final schwa: "hebbala" ~ "hebbal"
    return re.sub(r"\s+", " ", s).strip()
