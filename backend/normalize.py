"""Turn whatever a speech recogniser hears into a canonical BMTC route number.

People say route numbers in many ways: "500D", "500 डी", "paanch sau D", "aidu nooru D",
"five zero zero D", "ಐನೂರು ಡಿ". BMTC writes them with a hyphen ("500-D"), but riders and
bus boards often drop it. So the canonical form strips spaces and hyphens: 500-D == 500D.
A different letter suffix is a different route: 500-D, 500-DA and 500-DG are not the same bus.
"""

import re
import unicodedata

# Native-script digits (Devanagari, Kannada, Tamil, Telugu, Bengali, Gujarati...) -> ASCII.
def _ascii_digits(text: str) -> str:
    return "".join(
        str(unicodedata.digit(ch)) if ch.isdigit() and not ch.isascii() else ch for ch in text
    )


# Spoken digit words (0-9) in English and romanised/native Hindi, Kannada, Tamil, Telugu.
DIGIT_WORDS = {
    0: ["zero", "oh", "o", "shunya", "शून्य", "जीरो", "ज़ीरो", "sonne", "ಸೊನ್ನೆ", "ಸೊನ್ನೆ", "pujyam", "பூஜ்ஜியம்", "sunna", "సున్నా"],
    1: ["one", "ek", "एक", "ondu", "ಒಂದು", "onnu", "ஒன்று", "ondru", "okati", "ఒకటి"],
    2: ["two", "do", "दो", "eradu", "ಎರಡು", "rendu", "இரண்டு", "రెండు"],
    3: ["three", "teen", "tin", "तीन", "mooru", "ಮೂರು", "moondru", "மூன்று", "moodu", "మూడు"],
    4: ["four", "char", "chaar", "चार", "naalku", "ನಾಲ್ಕು", "naangu", "நான்கு", "naalugu", "నాలుగు"],
    5: ["five", "paanch", "panch", "पाँच", "पांच", "aidu", "ಐದು", "ainthu", "ஐந்து", "aidu", "ఐదు"],
    6: ["six", "chhe", "che", "chhah", "छह", "छः", "aaru", "ಆರು", "aaru", "ஆறு", "aaru", "ఆరు"],
    7: ["seven", "saat", "सात", "elu", "ಏಳು", "ezhu", "ஏழு", "edu", "ఏడు"],
    8: ["eight", "aath", "आठ", "entu", "ಎಂಟು", "ettu", "எட்டு", "enimidi", "ఎనిమిది"],
    9: ["nine", "nau", "नौ", "ombattu", "ಒಂಬತ್ತು", "onbathu", "ஒன்பது", "tommidi", "తొమ్మిది"],
}

# Whole hundreds, said as one word or two ("paanch sau", "aidu nooru", "ainnooru", "ఐదు వందలు").
HUNDRED_WORDS = ["hundred", "sau", "सौ", "nooru", "ನೂರು", "nuru", "நூறு", "vandalu", "వందలు", "vanda", "వంద"]
HUNDREDS_COMPOUND = {
    "ainooru": 500, "ಐನೂರು": 500, "ainnooru": 500, "ஐநூறு": 500, "ainuru": 500,
    "munnooru": 300, "ಮುನ್ನೂರು": 300, "munnuru": 300, "முன்னூறு": 300,
    "innooru": 200, "ಇನ್ನೂರು": 200, "irunooru": 200, "இருநூறு": 200,
    "nanooru": 400, "ನಾನೂರು": 400, "naanooru": 400, "நானூறு": 400,
    "aarnooru": 600, "ಆರುನೂರು": 600, "arunooru": 600, "அறுநூறு": 600,
}

# Route letters as they come back from Indian-language speech recognisers.
LETTER_WORDS = {
    "A": ["a", "ए", "ಎ", "ஏ", "ఎ", "ey"],
    "B": ["b", "बी", "ಬಿ", "பி", "బి", "bee"],
    "C": ["c", "सी", "ಸಿ", "சி", "సి", "see"],
    "D": ["d", "डी", "ಡಿ", "டி", "డి", "dee"],
    "E": ["e", "ई", "ಇ", "ஈ", "ఇ"],
    "F": ["f", "एफ", "ಎಫ್", "எஃப்", "ఎఫ్"],
    "G": ["g", "जी", "ಜಿ", "ஜி", "జి", "gee"],
    "H": ["h", "एच", "ಎಚ್", "ಹೆಚ್", "எச்", "హెచ్"],
    "J": ["j", "जे", "ಜೆ", "ஜே", "జె", "jay"],
    "K": ["k", "के", "ಕೆ", "கே", "కె", "kay"],
    "M": ["m", "एम", "ಎಂ", "எம்", "ఎం"],
    "P": ["p", "पी", "ಪಿ", "பி", "పి", "pee"],
    "Q": ["q", "क्यू", "ಕ್ಯೂ", "க்யூ", "క్యూ"],
    "R": ["r", "आर", "ಆರ್", "ஆர்", "ఆర్"],
    "S": ["s", "एस", "ಎಸ್", "எஸ்", "ఎస్"],
    "W": ["w", "डब्ल्यू", "ಡಬ್ಲ್ಯು", "டபிள்யூ"],
}

_SHORT_WORDS = {"se", "me", "ka", "ki", "ko", "to", "do", "is", "on", "in", "at", "ge", "la", "ku",
                "na", "ha", "ji", "hi", "oh", "ok", "no", "go", "up", "by", "or", "an", "as", "be"}

_DIGIT_LOOKUP = {w: d for d, words in DIGIT_WORDS.items() for w in words}
_LETTER_LOOKUP = {w: letter for letter, words in LETTER_WORDS.items() for w in words}


def _tokens(text: str) -> list[str]:
    text = _ascii_digits(text.lower())
    text = re.sub(r"[,.!?।:;\"'()]", " ", text)
    text = text.replace("-", " ")
    # Split "500d" -> "500 d" so digits and letters become separate tokens.
    text = re.sub(r"(\d)([a-z])", r"\1 \2", text)
    return text.split()


def find_route(text: str) -> str | None:
    """Return the canonical route number in an utterance (e.g. "500D"), or None.

    Reads digits, digit words and hundreds words, then up to two letter tokens after them.
    """
    tokens = _tokens(text)
    i = 0
    while i < len(tokens):
        number, used = _read_number(tokens, i)
        if number is not None:
            letters, j = "", i + used
            # A two-letter suffix said as one word ("500 DG"), unless it is a common short word.
            if j < len(tokens) and re.fullmatch(r"[a-z]{2}", tokens[j]) and tokens[j] not in _SHORT_WORDS:
                letters, j = tokens[j].upper(), j + 1
            while j < len(tokens) and len(letters) < 2 and tokens[j] in _LETTER_LOOKUP:
                letters += _LETTER_LOOKUP[tokens[j]]
                j += 1
            # A lone number with no letter is still a valid route ("335", "201").
            if 1 <= number <= 999:
                return f"{number}{letters}"
        i += 1
    return None


def _read_number(tokens: list[str], i: int) -> tuple[int | None, int]:
    tok = tokens[i]
    if tok.isdigit():
        return int(tok), 1
    if tok in HUNDREDS_COMPOUND:
        base, used = HUNDREDS_COMPOUND[tok], 1
        tail, tail_used = _read_digit_run(tokens, i + used)
        return base + (tail or 0), used + tail_used
    if tok in _DIGIT_LOOKUP:
        # "paanch sau" / "five hundred"
        if i + 1 < len(tokens) and tokens[i + 1] in HUNDRED_WORDS:
            base, used = _DIGIT_LOOKUP[tok] * 100, 2
            tail, tail_used = _read_digit_run(tokens, i + used)
            return base + (tail or 0), used + tail_used
        # "five zero zero" / "paanch shunya shunya": read a run of digit words.
        value, used = _read_digit_run(tokens, i)
        if used >= 2:
            return value, used
    return None, 0


def _read_digit_run(tokens: list[str], i: int) -> tuple[int | None, int]:
    digits = ""
    j = i
    while j < len(tokens) and len(digits) < 3:
        tok = tokens[j]
        # A single letter like "o" or "e" is ambiguous; only treat it as a digit mid-run.
        if tok in _DIGIT_LOOKUP and not (tok in ("o", "e") and not digits):
            digits += str(_DIGIT_LOOKUP[tok])
            j += 1
        else:
            break
    return (int(digits) if digits else None), j - i


def canonical(route: str) -> str:
    """'500-D', '500 d', '500D' -> '500D'."""
    return re.sub(r"[\s\-]", "", _ascii_digits(route)).upper()


def display(route: str) -> str:
    """'500D' -> '500-D', matching how BMTC writes it."""
    c = canonical(route)
    m = re.fullmatch(r"(\d+)([A-Z]*)", c)
    return f"{m.group(1)}-{m.group(2)}" if m and m.group(2) else c


def same_route(a: str, b: str) -> bool:
    return canonical(a) == canonical(b)


def similar_route(a: str, b: str) -> bool:
    """Same number, different suffix: the easiest bus to board by mistake (500-D vs 500-DG)."""
    ca, cb = canonical(a), canonical(b)
    na, nb = re.match(r"\d+", ca), re.match(r"\d+", cb)
    return bool(na and nb and na.group() == nb.group() and ca != cb)
