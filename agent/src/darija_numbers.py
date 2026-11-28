"""
Constantine Algerian Darija number, currency, and speech rules.

Adapted from the previous Algerian Darija TTS/food-ordering project for use
with the Bella Napoli Italian restaurant voice assistant.

Key design decisions:
- Currency is EUR (euro / يورو), NOT DZD. The old DZD x100 convention is
  explicitly NOT applied here.
- Numbers keep the language in which they were spoken; digits may appear in
  normalized text but the assistant pronounces them naturally in Darija.
- Quantities, prices, phone numbers, times, sizes, and idioms each use the
  appropriate pronunciation convention.
- Backend prices and order totals are never modified; pronunciation guidance
  is only for LLM instruction examples and spoken output.
"""

# ---------------------------------------------------------------------------
# Constantine Algerian Darija number vocabulary
# ---------------------------------------------------------------------------

# Units 0-9 (Darija Arabic script)
DARJA_UNITS: dict[int, str] = {
    0: "صفر",
    1: "واحد",
    2: "اثنان",
    3: "ثلاثة",
    4: "أربعة",
    5: "خمسة",
    6: "ستة",
    7: "سبعة",
    8: "ثمانية",
    9: "تسعة",
}

# Tens 10-90
DARJA_TENS: dict[int, str] = {
    10: "عشرة",
    20: "عشرين",
    30: "ثلاثين",
    40: "أربعين",
    50: "خمسين",
    60: "ستين",
    70: "سبعين",
    80: "ثمانين",
    90: "تسعين",
}

# Hundreds 100-900
DARJA_HUNDREDS: dict[int, str] = {
    100: "مية",
    200: "ميتين",
    300: "ثلاثمية",
    400: "أربعمية",
    500: "خمسمية",
    600: "ستمية",
    700: "سبعمية",
    800: "ثمانمية",
    900: "تسعمية",
}

# Quantity words for items (1-10) - used when speaking order quantities
QUANTITY_WORDS: dict[int, str] = {
    1: "واحد",
    2: "زوج",
    3: "ثلاثة",
    4: "أربعة",
    5: "خمسة",
    6: "ستة",
    7: "سبعة",
    8: "ثمانية",
    9: "تسعة",
    10: "عشرة",
}

# Size spoken forms
SIZE_SPEECH: dict[str, str] = {
    "Personale": "بيرسونيالي",
    "Grande": "غراند",
}

# Currency word for EUR in Darija
CURRENCY_WORD_EUR = "يورو"

# Teens 11-19 (special form in Darija: unit + "عشر")
DARJA_TEENS: dict[int, str] = {
    11: "أحد عشر",
    12: "إثنا عشر",
    13: "ثلاثة عشر",
    14: "أربعة عشر",
    15: "خمسة عشر",
    16: "ستة عشر",
    17: "سبعة عشر",
    18: "ثمانية عشر",
    19: "تسعة عشر",
}


def _last_number(n: int) -> str:
    """Return the Darija word for the last digit group (units/tens/hundreds)."""
    if n in DARJA_UNITS:
        return DARJA_UNITS[n]
    if n in DARJA_TEENS:
        return DARJA_TEENS[n]
    if n in DARJA_TENS:
        return DARJA_TENS[n]
    if n in DARJA_HUNDREDS:
        return DARJA_HUNDREDS[n]
    # Composite: e.g. 25 -> "خمسة وعشرون"
    if n < 100:
        tens = (n // 10) * 10
        units = n % 10
        if units == 0:
            return DARJA_TENS[tens]
        return f"{DARJA_UNITS[units]} و{DARJA_TENS[tens]}"
    # Hundreds with remainder: e.g. 450 -> "أربعمية وخمسين"
    hundreds = (n // 100) * 100
    remainder = n % 100
    if remainder == 0:
        return DARJA_HUNDREDS[hundreds]
    return f"{DARJA_HUNDREDS[hundreds]} و{_last_number(remainder)}"


def _thousand_word(n: int) -> str:
    """Return the Darija word for thousands (1000-99000)."""
    thousands = n // 1000
    if thousands == 1:
        return "ألف"
    if thousands == 2:
        return "ألفين"
    if thousands < 10:
        return f"{DARJA_UNITS[thousands]} آلاف"
    # For 10000+, use the full number then "ألف"
    return f"{_number_to_darja(thousands)} ألف"


def _number_with_thousands(n: int) -> str:
    """Convert a number up to 99999 to Darija, handling thousands."""
    if n < 1000:
        return _last_number(n)
    thousands_part = n // 1000
    remainder = n % 1000
    if remainder == 0:
        return _thousand_word(n)
    return f"{_thousand_word(n)} و{_last_number(remainder)}"


def _quantity_word(n: int) -> str:
    """Return the Darija quantity word for order items (1-10)."""
    if n in QUANTITY_WORDS:
        return QUANTITY_WORDS[n]
    return _number_to_darja(n)


def _number_to_darja(n: int) -> str:
    """Convert an integer to Constantine Algerian Darija words.

    Handles 0-99999. For quantities, prices, and counts.
    Does NOT apply any currency multiplier (the old DZD x100 rule is NOT used).
    """
    if n < 0:
        return f"ناقص {_number_to_darja(-n)}"
    if n == 0:
        return DARJA_UNITS[0]
    if n < 1000:
        return _last_number(n)
    return _number_with_thousands(n)


def number_to_darja_for_quantity(n: int) -> str:
    """Convert a quantity (1-10 typical) to Darija words for speaking."""
    return _quantity_word(n)


def number_to_darja_for_price(amount_cents: int, currency: str = "EUR") -> str:
    """Convert a price amount (in cents) to Darija words for speaking.

    For EUR: the amount is read as whole euros and centimes.
    Example: 850 cents -> "ثمانية يورو وخمسين"
    Example: 1000 cents -> "عشرة يورو"
    Example: 450 cents -> "أربعة يورو وخمسين" (NOT DZD convention!)

    Never applies DZD x100.
    """
    if currency != "EUR":
        raise ValueError(f"Unsupported currency for Darija price: {currency}")

    euros = amount_cents // 100
    cents = amount_cents % 100

    if euros == 0 and cents == 0:
        return "صفر يورو"

    parts: list[str] = []
    if euros > 0:
        if euros == 1:
            parts.append("يورو واحد")
        else:
            parts.append(f"{_number_to_darja(euros)} يورو")
    if cents > 0:
        if cents == 1:
            parts.append("سنتيم واحد")
        elif cents < 10:
            parts.append(f"{DARJA_UNITS[cents]} سنتيم")
        else:
            parts.append(f"{_last_number(cents)} سنتيم")
    return " و".join(parts)


def price_to_darja_eur(amount_str: str) -> str:
    """Convert a price string from the backend (e.g. "8.50", "10", "2.5")
    to Darija spoken form for EUR.

    Guidance only - does not modify backend data.
    """
    try:
        value = float(amount_str)
    except (ValueError, TypeError):
        return f"{amount_str} يورو"

    cents = round(value * 100)
    return number_to_darja_for_price(cents, "EUR")


def phone_to_french_words(phone: str) -> str:
    """Convert a phone number to French-style digit pronunciation.

    Algerians commonly read phone numbers digit-by-digit using French number
    words. This preserves the original digits without modification.
    """
    digit_words_fr: dict[str, str] = {
        "0": "zéro",
        "1": "un",
        "2": "deux",
        "3": "trois",
        "4": "quatre",
        "5": "cinq",
        "6": "six",
        "7": "sept",
        "8": "huit",
        "9": "neuf",
    }
    words: list[str] = []
    for ch in phone:
        if ch in digit_words_fr:
            words.append(digit_words_fr[ch])
        elif ch in (" ", "-", ".", "/"):
            words.append(".")
    return " ".join(words)


__all__ = [
    "DARJA_UNITS",
    "DARJA_TENS",
    "DARJA_HUNDREDS",
    "QUANTITY_WORDS",
    "SIZE_SPEECH",
    "CURRENCY_WORD_EUR",
    "_number_to_darja",
    "_thousand_word",
    "_last_number",
    "_number_with_thousands",
    "_quantity_word",
    "number_to_darja_for_quantity",
    "number_to_darja_for_price",
    "price_to_darja_eur",
    "phone_to_french_words",
]
