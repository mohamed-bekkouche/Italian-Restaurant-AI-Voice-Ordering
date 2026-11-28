"""
Menu vocabulary system for Bella Napoli.

Adapted from the previous Algerian Darija TTS/food-ordering project:
- ITEM_ALIASES: canonical item name -> list of recognition aliases
- CATEGORY_ALIASES: canonical category name -> list of recognition aliases
- SIZE_ALIASES: canonical size name -> list of recognition aliases
- _normalize(): text normalization for matching
- _contains_phrase(): longest-valid-phrase matching

The official database item name is always preserved. Aliases only help
recognize different pronunciations/spellings of the same item.

This module works with the dynamic backend menu. Static aliases cover
known items; dynamic generation handles new items added to the backend.
"""

import re
from typing import Any


# ---------------------------------------------------------------------------
# Normalization
# ---------------------------------------------------------------------------

_ARABIC_DIACRITICS = re.compile(r"[\u064B-\u065F\u0670]")
_MULTISPACE = re.compile(r"\s+")


def _normalize(text: str) -> str:
    """Normalize text for phrase matching.

    - Lowercase
    - Strip Arabic diacritics (tashkeel)
    - Collapse whitespace
    - Strip punctuation that doesn't affect meaning
    """
    if not text:
        return ""
    text = text.lower()
    text = _ARABIC_DIACRITICS.sub("", text)
    text = _MULTISPACE.sub(" ", text).strip()
    return text


# ---------------------------------------------------------------------------
# Static aliases for known Bella Napoli menu items
#
# These are recognition aliases only. The official database name is
# always preserved unchanged in orders and backend communication.
# ---------------------------------------------------------------------------

ITEM_ALIASES: dict[str, list[str]] = {
    # Pizze
    "Margherita": [
        "مارغريتا", "مارغاريتا", "margherita", "marghrita", "margarita",
        "بيتزا مارغريتا", "بيزا مارغريتا", "pizza margherita",
        "مارgherita", "مارغريتا",
    ],
    "Marinara": [
        "مارينارا", "marinara", "marinarah",
        "بيتزا مارينارا", "بيزا مارينارا", "pizza marinara",
    ],
    "Diavola": [
        "ديافولا", "diavola", "ディアヴォラ",
        "بيتزا ديافولا", "بيزا ديافولا", "pizza diavola",
        "ديابولا",  # common mishearing
    ],
    "Quattro Formaggi": [
        "كوآトロ فورماجي", "quattro formaggi", "quattroformaggi",
        "kuattro formaggi", "4 formaggi",
        "بيتزا أربع جبنات", "بيزا أربع جبنات",
        "بيتزا كواترو فورماجي", "بيزا كواترو فورماجي",
    ],
    "Prosciutto e Funghi": [
        "بروشوتو إي فونغي", "prosciutto e funghi", "prosciuttoefunghi",
        "بروشوتو وفطر", "بيزا بروشوتو وفطر",
        "بيتزا بروشوتو إي فونغي", "pizza prosciutto funghi",
    ],
    # Pasta
    "Spaghetti Carbonara": [
        "سباغيتي كاربونارا", "spaghetti carbonara", "spaghetticarbonara",
        "سباغيتي كاربونارا", "carbonara", "كاربونارا",
        "معكرونة كاربونارا", "معكرونة سباغيتي",
    ],
    "Penne all'Arrabbiata": [
        "بين أرابياطا", "penne all'arrabbiata", "penne arrabbiata",
        "بين ألأرابياطا", "arrabbiata", "أرابياطا",
        "معكرونة بين أرابياطا", "بين أرابياتا",
    ],
    "Lasagna": [
        "لازانيا", "lasagna", "الازانيا", "بيتزا لازانيا",
        "معكرونة لازانيا", "لازانيا بالفرن",
    ],
    "Tagliatelle al Ragù": [
        "تالياتللي آل راغو", "tagliatelle al ragu", "tagliatelle al ragù",
        "تالياتيلي راغو", "talialle ragu", "راغو بولونيز",
        "معكرونة تالياتللي", "معكرونة راغو",
    ],
    # Bevande
    "Coca-Cola": [
        "كوكا كولا", "coca-cola", "cocacola", "coca cola", "كوكاكولا",
        "كوكا كولا", "كوكا كولا", "coke", "كوك",
    ],
    "Acqua Naturale": [
        "أكوا ناتورالي", "acqua naturale", "aquanaturale",
        "معدنية طبيعية", "مياه طبيعية", "أكوا طبيعي",
    ],
    "Acqua Frizzante": [
        "أكوا فريتسانتي", "acqua frizzante", "aquafrizzante",
        "معدنية غازية", "مياه غازية", "أكوا فريزانت",
    ],
}

# Category aliases
CATEGORY_ALIASES: dict[str, list[str]] = {
    "Pizze": ["بيزات", "بيتزا", "pizze", "pizza", "البيتزا", "البيزات"],
    "Pasta": ["المعكرونة", "باستا", "pasta", "المعكرونات"],
    "Bevande": ["المشروبات", "المشروب", "bevande", "bevanda", "المشروبات الغازية"],
}

# Size aliases
SIZE_ALIASES: dict[str, list[str]] = {
    "Personale": [
        "بيرسونيالي", "personale", "صغيرة", "small", "sm",
        "بيرسونالي", "بيرسوناليه",
    ],
    "Grande": [
        "غراند", "grande", "كبيرة", "large", "lg",
        "غراندي", "غراندية",
    ],
}

# Modifier aliases (recognition only)
MODIFIER_ALIASES: dict[str, list[str]] = {
    "Extra mozzarella": [
        "إكسترا موزاريلا", "extra mozzarella", "موزاريلا إضافية",
        "جبن إضافي", "إكسترا جبن",
    ],
    "Extra prosciutto": [
        "إكسترا بروشوتو", "extra prosciutto", "بروشوتو إضافي",
        "لحم إضافي",
    ],
    "Piccante (extra peperoncino)": [
        "إكسترا فلفل حار", "piccante", "peperoncino", "فلفل حار إضافي",
        "بيلتي", "بيلتي حار",
    ],
    "Base senza glutine": [
        "قاعدة بدون غلوتين", "base senza glutine", "بدون غلوتين",
        "غلوتين فري", "جلوتن فري", "gluten free",
    ],
}


# ---------------------------------------------------------------------------
# Dynamic menu vocabulary generation
# ---------------------------------------------------------------------------


def build_item_aliases_from_menu(menu_data: dict[str, Any]) -> dict[str, list[str]]:
    """Build ITEM_ALIASES entries from backend menu data.

    For each product, adds the official name plus any aliases already in
    ITEM_ALIASES. New products get only their official name as an alias
    (plus a normalized form).
    """
    aliases: dict[str, list[str]] = dict(ITEM_ALIASES)

    for category in menu_data.get("categories", []):
        for product in category.get("products", []):
            name = product.get("name", "")
            if name and name not in aliases:
                aliases[name] = [name, _normalize(name)]

    return aliases


def build_size_aliases_from_menu(menu_data: dict[str, Any]) -> dict[str, list[str]]:
    """Build SIZE_ALIASES entries from backend menu data."""
    aliases: dict[str, list[str]] = dict(SIZE_ALIASES)

    for category in menu_data.get("categories", []):
        for product in category.get("products", []):
            for size in product.get("sizes", []):
                name = size.get("name", "")
                if name and name not in aliases:
                    aliases[name] = [name, _normalize(name)]

    return aliases


# ---------------------------------------------------------------------------
# Phrase matching
# ---------------------------------------------------------------------------


def _contains_phrase(text: str, phrase: str) -> bool:
    """Check if normalized text contains a normalized phrase."""
    norm_text = _normalize(text)
    norm_phrase = _normalize(phrase)
    if not norm_phrase:
        return False
    return norm_phrase in norm_text


def find_best_item_match(text: str, item_aliases: dict[str, list[str]]) -> str | None:
    """Find the best matching menu item from text using longest phrase matching.

    Returns the official database item name, or None if no match.
    Prefers the longest valid phrase match to avoid partial overlaps.
    """
    norm_text = _normalize(text)
    best_match: str | None = None
    best_len = 0

    for official_name, aliases in item_aliases.items():
        for alias in aliases:
            if _contains_phrase(norm_text, alias):
                alias_len = len(_normalize(alias))
                if alias_len > best_len:
                    best_len = alias_len
                    best_match = official_name

    return best_match


def find_best_size_match(text: str, size_aliases: dict[str, list[str]]) -> str | None:
    """Find the best matching size from text using longest phrase matching."""
    norm_text = _normalize(text)
    best_match: str | None = None
    best_len = 0

    for official_name, aliases in size_aliases.items():
        for alias in aliases:
            if _contains_phrase(norm_text, alias):
                alias_len = len(_normalize(alias))
                if alias_len > best_len:
                    best_len = alias_len
                    best_match = official_name

    return best_match


def find_best_modifier_match(text: str, modifier_aliases: dict[str, list[str]]) -> str | None:
    """Find the best matching modifier from text using longest phrase matching."""
    norm_text = _normalize(text)
    best_match: str | None = None
    best_len = 0

    for official_name, aliases in modifier_aliases.items():
        for alias in aliases:
            if _contains_phrase(norm_text, alias):
                alias_len = len(_normalize(alias))
                if alias_len > best_len:
                    best_len = alias_len
                    best_match = official_name

    return best_match


__all__ = [
    "ITEM_ALIASES",
    "CATEGORY_ALIASES",
    "SIZE_ALIASES",
    "MODIFIER_ALIASES",
    "_normalize",
    "_contains_phrase",
    "build_item_aliases_from_menu",
    "build_size_aliases_from_menu",
    "find_best_item_match",
    "find_best_size_match",
    "find_best_modifier_match",
]
