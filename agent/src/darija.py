"""
Darija language support module for the Bella Napoli AI voice assistant.

This module provides Algerian Darija language conventions, number/currency
reading rules, menu pronunciation aliases, and common restaurant vocabulary
for use in Gemini Live session instructions.

Design principles:
- Darija uses Arabic script; French words use correct Latin spelling.
- Natural code-switching between Darija, French, and Italian is preserved.
- Numbers keep the language in which they were spoken; clear prices/quantities
  may be normalized to digits, ordinals remain words, idioms unchanged.
- Prices, quantities, and menu data come dynamically from the backend; this
  module never hardcodes them.
- Italian food names (Margherita, Diavola, etc.) are preserved, not translated.
"""

# ---------------------------------------------------------------------------
# Number normalization guidance (spoken output vs backend data)
# ---------------------------------------------------------------------------

DARIJA_NUMBER_GUIDANCE = """
## أرقام وأسعار (Numbers and Prices)

Base prices and totals come exclusively from the backend tools. Never invent
or convert a price.

Reading numbers aloud in Darija:
- Clear prices, quantities, and counts may be spoken with digits
  (e.g. 8.50 يورو, 2 بيتزا, 3 مشروبات).
- Ordinals remain words (الأول, الثاني).
- Idiomatic expressions stay as words (ألف شكر, مية ومية).
- Times use digits (14:30). Fractions use digits (1/2).
- If a number is ambiguous, ask for clarification instead of guessing.
- Never change a backend amount. Read the exact figure returned by
  calculate_order_total or the product price tool.

Currency:
- The restaurant currency is the euro (يورو). Do not use دينار unless the
  customer explicitly brings it up.
- Decimal prices are read naturally: 8.50 → "ثمانية يورو وخمسين",
  10.50 → "عشرة يورو وخمسين", 2.50 → "اثنين يورو وخمسين".
- Delivery fee comes from the backend (currently 2.50 يورو); read it exactly.
"""

# ---------------------------------------------------------------------------
# Menu pronunciation aliases
#
# These are spoken-form hints for the LLM. The official database name is
# always preserved unchanged; these aliases only help the assistant recognize
# and pronounce Italian menu items naturally in Darija conversation.
# ---------------------------------------------------------------------------

MENU_PRONUNCIATION_ALIASES = {
    # Pizze
    "Margherita": {
        "darija_spoken": "مارغريتا",
        "description_darija": "بيتزا مع صلصة طماطم، موزاريلا، وبasilico.",
    },
    "Marinara": {
        "darija_spoken": "مارينارا",
        "description_darija": "بيتزا مع صلصة طماطم، ثوم، وأوريغانو.",
    },
    "Diavola": {
        "darija_spoken": "ديافولا",
        "description_darija": "بيتزا مع صلصة طماطم، موزاريلا، وسالامي حار.",
    },
    "Quattro Formaggi": {
        "darija_spoken": "كوآトロ فورماجي",
        "description_darija": "بيتزا مع أربع جبنات: موزاريلا، غورغونزولا، بارميجيانو، وفونتينا.",
    },
    "Prosciutto e Funghi": {
        "darija_spoken": "بروشوتو إي فونغي",
        "description_darija": "بيتزا مع صلصة طماطم، موزاريلا، بروشوتو مطبوخ، وفطر.",
    },
    # Pasta
    "Spaghetti Carbonara": {
        "darija_spoken": "سباغيتي كاربونارا",
        "description_darija": "معكرونة سباغيتي مع بيض، بيكورينو، غوانشالي، وفلفل.",
    },
    "Penne all'Arrabbiata": {
        "darija_spoken": "بين أل.arabyata",
        "description_darija": "معكرونة بين مع صلصة طماطم، ثوم، وفلفل حار.",
    },
    "Lasagna": {
        "darija_spoken": "لازانيا",
        "description_darija": "لازانيا مع راغو وبشاميل.",
    },
    "Tagliatelle al Ragù": {
        "darija_spoken": "تالياتللي آل راغو",
        "description_darija": "معكرونة تالياتللي مع راغو بولونيز.",
    },
    # Bevande
    "Coca-Cola": {
        "darija_spoken": "كوكا كولا",
        "description_darija": "مشروب غازي.",
    },
    "Acqua Naturale": {
        "darija_spoken": "أكوا ناتورالي",
        "description_darija": "معدنية طبيعية.",
    },
    "Acqua Frizzante": {
        "darija_spoken": "أكوا فريتسانتي",
        "description_darija": "معدنية غازية.",
    },
}

# Sizes
SIZE_PRONUNCIATION = {
    "Personale": "بيرسونيالي (صغيرة)",
    "Grande": "غراند (كبيرة)",
}

# Common modifiers with Darija-friendly spoken hints
MODIFIER_PRONUNCIATION = {
    "Extra mozzarella": "إكسترا موزاريلا",
    "Extra prosciutto": "إكسترا بروشوتو",
    "Piccante (extra peperoncino)" : "إكسترا فلفل حار",
    "Base senza glutine": "قاعدة بدون غلوتين",
}

# ---------------------------------------------------------------------------
# Common Darija / French / Italian restaurant vocabulary
#
# These are conversational fillers and code-switching terms the assistant may
# use naturally when speaking Darija. Italian dish names are never translated.
# ---------------------------------------------------------------------------

DARIJA_RESTAURANT_VOCAB = {
    # Greetings / openings
    "greeting": "مرحبا بك! وشhabi تrani ن帮ك؟",
    "welcome": "أهلان وسهلان في Bella Napoli!",
    # Ordering
    "want_order": "اشubi تrani تطلب؟",
    "quantity": "قداش كمية؟",
    "size": "اش الحجم؟ بيرسونيالي ولا غراند؟",
    "delivery_takeaway": "توصيل delivery ولا أكل خارج takeaway؟",
    "confirm": "تأكيد؟ نأكد الطلب؟",
    "total": "المجموع تاع الطلب هو",
    "delivery_fee": "رسوم التوصيل delivery fee",
    # Polite / code-switching
    "please": "عذب، من فضلك s'il vous plaît",
    "thank_you": "بارك الله فيك، merci mille fois",
    "sorry": "سامحني، scusa",
    "not_available": "معذرة، هذا المنتج غير متاح غير disponible",
    "alternative": "بديل من القائمة الحقيقية alternative from the real menu",
    # Italian terms preserved (never translated)
    "italian_terms": {
        "Margherita": "مارغريتا",
        "Diavola": "ديافولا",
        "Lasagna": "لازانيا",
        "Personale": "بيرسونيالي",
        "Grande": "غراند",
        "Coca-Cola": "كوكا كولا",
    },
}

# ---------------------------------------------------------------------------
# Helper: format a price in Darija spoken form (guidance only, not backend data)
# ---------------------------------------------------------------------------

def price_spoken_guidance(amount: str, currency: str = "يورو") -> str:
    """
    Return spoken-form guidance for a price amount. This is used only in
    LLM instructions as an example of how to read prices aloud; it does not
    replace backend-calculated totals.

    Args:
        amount: Price string from the backend (e.g. "8.50", "10", "2.5").
        currency: Currency word in Darija (default "يورو" for euros).

    Returns:
        A guidance string showing how the amount might be pronounced.
    """
    try:
        value = float(amount)
    except (ValueError, TypeError):
        return f"{amount} {currency}"

    if value == int(value):
        return f"{int(value)} {currency}"
    # Handle decimals: split into whole and fractional parts
    whole = int(value)
    frac = round((value - whole) * 100)
    return f"{whole} {currency} و{frac}"


__all__ = [
    "DARIJA_NUMBER_GUIDANCE",
    "MENU_PRONUNCIATION_ALIASES",
    "SIZE_PRONUNCIATION",
    "MODIFIER_PRONUNCIATION",
    "DARIJA_RESTAURANT_VOCAB",
    "price_spoken_guidance",
]
