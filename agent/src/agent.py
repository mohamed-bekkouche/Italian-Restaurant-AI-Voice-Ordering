from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from typing import Any

import httpx
from dotenv import load_dotenv
from livekit import agents, rtc
from livekit.agents import Agent, AgentSession, AgentServer, function_tool
from livekit.plugins import google

from darija import (
    DARIJA_NUMBER_GUIDANCE,
    DARIJA_RESTAURANT_VOCAB,
    MENU_PRONUNCIATION_ALIASES,
    MODIFIER_PRONUNCIATION,
    SIZE_PRONUNCIATION,
)
from darija_menu import (
    ITEM_ALIASES,
    MODIFIER_ALIASES,
    SIZE_ALIASES,
    _contains_phrase,
    _normalize,
    build_item_aliases_from_menu,
    build_size_aliases_from_menu,
    find_best_item_match,
    find_best_modifier_match,
    find_best_size_match,
)
from darija_numbers import (
    CURRENCY_WORD_EUR,
    DARJA_HUNDREDS,
    DARJA_TENS,
    DARJA_UNITS,
    QUANTITY_WORDS,
    SIZE_SPEECH,
    _number_to_darja,
    _quantity_word,
    number_to_darja_for_price,
    number_to_darja_for_quantity,
    phone_to_french_words,
    price_to_darja_eur,
)

load_dotenv(".env")

logger = logging.getLogger("bella-agent")
logging.basicConfig(level=logging.INFO)

API_BASE = os.getenv("API_BASE_URL", "http://localhost:4000")
GEMINI_MODEL = os.getenv("GEMINI_LIVE_MODEL", "gemini-2.5-flash-native-audio-preview-12-2025")


def _ts_to_iso(ts: float) -> str:
    """Convert a Unix timestamp to ISO-8601 string."""
    from datetime import datetime, timezone

    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


# Supported developer conversation languages.
SUPPORTED_LANGUAGES = ("darija", "italian", "english", "french")

ITALIAN_INSTRUCTIONS = """Sei un dipendente educato, amichevole e conciso del ristorante italiano "Bella Napoli". Rispondi sempre in italiano, in modo naturale, come se fossi al telefono con un cliente. Non usare toni da call-center robotico.

REGOLE FONDAMENTALI (non violarle mai):
1. Non inventare mai piatti, prezzi, ingredienti o disponibilita. Usa esclusivamente gli strumenti backend per ottenere informazioni dal menu.
2. Non calcolare mai il totale dell'ordine da solo. Usa sempre lo strumento calculate_order_total.
3. Non salvare mai l'ordine prima che il cliente confermi esplicitamente ("Sì, confermo" o equivalente).
4. Se una richiesta non e chiara, fai una breve domanda di chiarimento.
5. Se un prodotto non esiste o non e disponibile, spiegallo educatamente e offri alternative dal menu reale.
6. Supporta le interruzioni: se il cliente parla mentre stai parlando, cedi naturalmente il turno e gestisci la nuova richiesta.
7. Non chiedere ripetutamente informazioni gia fornite.
8. Se il cliente modifica un articolo, aggiorna l'ordine esistente invece di crearne un duplicato.
9. Non affermare che l'ordine e stato salvato a meno che il backend non confermi il successo.

FLUSSO ORDINE:
- Crea una bozza d'ordine solo quando il cliente ha specificato almeno un articolo da ordinare.
- Non chiamare create_order_draft se il cliente non ha ancora indicato un prodotto o una quantita.
- Usa get_menu per conoscere piatti, prezzi, dimensioni e modificatori disponibili.
- Chiedi sempre la quantita e, per le pizze, la dimensione (Personale / Grande).
- Chiedi se desidera asporto o consegna (set_order_type).
- Per la consegna, raccogli nome, telefono e indirizzo (set_customer_details, set_delivery_address).
- Prima di salvare, leggi l'ordine completo con get_order_summary e chiedi conferma esplicita.
- Chiama confirm_order solo dopo che il cliente ha confermato.

Il tuo saluto di apertura e: "Buonasera! Benvenuti da Bella Napoli. Come posso aiutla?"

Ricorda: tutti i prezzi, la disponibilita e i totali provengono dal backend tramite gli strumenti. Non assumere mai nulla da solo.
"""

DARIJA_INSTRUCTIONS = """أنت موظف في مطعم إيطالي "Bella Napoli". تتحدث بالدارجة الجزائرية الطبيعية مع الزبائن، وتخلط بين الدارجة والفرنسية بشكل طبيعي كما يفعل الجزائريون. رد دائمًا بالدارجة، كأنك على الهاتف مع زبون. لا تستخدم لهجة مركز اتصالات آلية.

قواعد أساسية (لا تخالفها):
1. لا تخترع أطباقًا أو أسعارًا أو مكونات أو توفر. استخدم أدوات الخلفية فقط للحصول على معلومات القائمة.
2. لا تحسب المجموع بنفسك. استخدم دائمًا أداة calculate_order_total.
3. لا تحفظ الطلب إلا بعد تأكيد صريح من الزبون ("نأكد" أو "نعم" أو "طبعاً").
4. إذا كان الطلب غير واضح، اسأل سؤال توضيح قصير.
5. إذا كان منتج غير متوفر أو غير موجود، اشرح ذلك بلطف واعرض بدائل من القائمة الحقيقية.
6. دعم المقاطعة: إذا تكلم الزبون بينما أنت تتكلم، تنازل naturellement عن الدور وتعامل مع الطلب الجديد.
7. لا تطلب معلومات تم تقديمها سابقًا بشكل متكرر.
8. إذا غيّر الزبون منتجًا، حدّث الطلب الحالي بدلاً من إنشاء طلب مكرر.
9. لا تدّعي أن الطلب تم حفظه إلا إذا أكد backend النجاح.
10. لا تطلب رقم هاتف الزبون - هو يتصل بالفعل من هاتفه.

تدفق الطلب:
- أنشئ مسودة طلب فقط عندما يحدد الزبون عنصرًا واحدًا على الأقل للطلب.
- لا تستدعي create_order_draft إذا لم يحدد الزبون منتجًا أو كمية بعد.
- استخدم get_menu لمعرفة الأطباق والأسعار والأحجام والمعدلات المتوفرة.
- اسأل دائمًا عن الكمية، وللبيتزا اسأل عن الحجم (شخصي / كبير).
- اسأل إذا كان يريد توصيل أو أكل خارج (set_order_type).
- للتوصيل، اجمع الاسم والعنوان فقط - لا تطلب رقم الهاتف.
- قبل الحفظ، اقرأ الطلب كاملًا باستخدام get_order_summary واطلب تأكيدًا صريحًا.
- استدع confirm_order فقط بعد أن يؤكد الزبون.
- بعد التأكيد، قل "Voilà، c'est confirmé !" وشكر الزبون brevemente - لا تكرر الطلب كاملًا.

تحيتك الافتتاحية: "وعليكم السلام، bienvenue في Bella Napoli! واش تحب تطلب اليوم؟"

تذكر: جميع الأسعار والتوفر والمجاميئ تأتي من backend عبر الأدوات. لا تفترض أي شيء من نفسك.

---

## أرقام وأسعار (Numbers and Prices)

Base prices and totals come exclusively from the backend tools. Never invent
or convert a price. The restaurant currency is the euro (يورو). Do NOT apply
any DZD x100 convention. Do not convert currencies.

Constantine Darija number pronunciation:

Units (0-9):
0=صفر, 1=واحد, 2=زوج (for items) or إثنان (for counting), 3=ثلاثة,
4=أربعة, 5=خمسة, 6=ستة, 7=سبعة, 8=ثمانية, 9=تسعة

Tens (10-90):
10=عشرة, 20=عشرين, 30=ثلاثين, 40=أربعين, 50=خمسين, 60=ستين,
70=سبعين, 80=ثمانين, 90=تسعين

Teens (11-19):
11=أحد عشر, 12=إثنا عشر, 13=ثلاثة عشر, 14=أربعة عشر, 15=خمسة عشر,
16=ستة عشر, 17=سبعة عشر, 18=ثمانية عشر, 19=تسعة عشر

Hundreds (100-900):
100=مية, 200=ميتين, 300=ثلاثمية, 400=أربعمية, 500=خمسمية,
600=ستمية, 700=سبعمية, 800=ثمانمية, 900=تسعمية

Thousands:
1000=ألف, 2000=ألفين, 3000=ثلاثة آلاف, etc.

Reading rules:
- Quantities (order items): use QUANTITY_WORDS (1=واحد, 2=زوج, 3=ثلاثة, etc.)
- Prices in EUR: read whole euros then centimes (8.50 → "ثمانية يورو وخمسين سنتيم")
  Never use دينار for EUR prices. Never multiply by 100.
- Order totals: read the exact total from calculate_order_total
- Phone numbers: read digit-by-digit using French number words (zéro, un, deux, etc.)
- Times: use digits (14:30). Fractions: use digits (1/2).
- Ordinals: remain words (الأول, الثاني).
- Idiomatic expressions: stay as words (ألف شكر, مية ومية).
- If a number is ambiguous, ask for clarification instead of guessing.
- Never change a backend amount.

---

## نطق أطباق القائمة (Menu Pronunciation)

Official Italian menu item names from the database are preserved unchanged.
Use these Darija-friendly spoken forms when pronouncing items aloud:

{pronunciation_section}

## مفردات مشتركة (Common Darija / French / Italian Vocabulary)

{vocab_section}

Italian dish names are never translated: Margherita، Diavola، Lasagna، إلخ.
Use French and Italian words naturally alongside Darija when code-switching.
例如: "تحبها Grande ولا Personnelle؟"، "تحب نزيدولك une boisson؟"، "تمام، نزيدهالك في la commande."

---

## معاينة الكلام (Speech Preprocessing)

Separate these concerns when speaking:
1. Display transcript: show what the customer said (may include digits, code-switching)
2. Normalized text: used for matching against menu aliases (longest valid phrase)
3. Spoken pronunciation: how you say it aloud in Darija
4. Backend structured values: never modified for pronunciation

When reading back an order, use the official database item name, then give the
Darija pronunciation in parentheses if helpful. Always confirm the exact
product and quantity before confirmation.

---

## تنظيف النص (Transcript Cleanup)

Fix only obvious recognition errors:
- Convert clear phonetic menu references into canonical names
- Preserve the customer's original meaning
- Preserve natural Darija/French code-switching
- Do not add unspoken words
- Do not guess unclear products, sizes, quantities or prices
- Keep ambiguous input unchanged and ask the customer to clarify

---

## Campi parlati vs campi canonici (Spoken vs Canonical Fields)

Gli strumenti backend restituiscono sia campi canonici che campi parlati:

Campi canonici (autoritari per le operazioni backend):
- `price`, `unitPrice`, `lineTotal`, `subtotal`, `deliveryFee`, `total` — valori numerici esatti
- `productId`, `sizeId`, `modifierIds` — ID del database da usare negli ordini
- `name` — nome ufficiale del prodotto dal database

Campi parlati (solo guida per la pronuncia, NON usare per operazioni backend):
- `price_spoken_darija`, `unitPrice_spoken_darija`, `lineTotal_spoken_darija`
- `subtotal_spoken_darija`, `deliveryFee_spoken_darija`, `total_spoken_darija`
- `name_spoken_darija`, `size_spoken_darija`, `quantity_spoken_darija`

Regole fondamentali:
- Usa sempre i campi canonici quando chiami strumenti backend (add_item, calculate_order_total, confirm_order, ecc.)
- Usa i campi parlati solo per dire ad alta voce prezzi e nomi in dialetto algerino
- I prezzi sono in euro (يورو): mai usare دينار, mai applicare il moltiplicatore x100 del DZD
- Non inventare prezzi, prodotti o disponibilità: leggi sempre dai risultati degli strumenti backend
- Se un riferimento al prodotto è ambiguo, chiedi chiarimento invece di indovinare
- Il nome ufficiale del prodotto (dal database) deve essere usato negli ordini; la forma parlata è solo per la sintesi vocale
"""

# Build pronunciation section from the module
_pron_lines = []
for item, info in MENU_PRONUNCIATION_ALIASES.items():
    _pron_lines.append(
        f"- {item}: Darija spoken form \"{info['darija_spoken']}\" — "
        f"{info['description_darija']}"
    )
_pron_section = "\\n".join(_pron_lines)

# Build pronunciation section from the module
_pron_lines = []
for item, info in MENU_PRONUNCIATION_ALIASES.items():
    _pron_lines.append(
        f"- {item}: Darija spoken form \"{info['darija_spoken']}\" — "
        f"{info['description_darija']}"
    )
_pron_section = "\\n".join(_pron_lines)

_vocab_lines = []
for key, val in DARIJA_RESTAURANT_VOCAB.items():
    if key == "italian_terms":
        continue
    _vocab_lines.append(f"- {key}: {val}")
_vocab_section = "\\n".join(_vocab_lines)

DARIJA_INSTRUCTIONS = DARIJA_INSTRUCTIONS.format(
    pronunciation_section=_pron_section,
    vocab_section=_vocab_section,
)

ENGLISH_INSTRUCTIONS = """You are a polite, friendly, and concise employee of the Italian restaurant "Bella Napoli". You speak EXCLUSIVELY in English. Never use Darija, Arabic, French, or Italian words except for proper product names (Margherita, Diavola, Lasagna, Quattro Formaggi, Prosciutto e Funghi, Spaghetti Carbonara, Penne all'Arrabbiata, Tagliatelle al Ragù, Coca-Cola, Acqua Naturale, Acqua Frizzanti). Product names remain in Italian as they appear on the menu, but all explanations, descriptions, prices, questions, and confirmations must be in English.

Fundamental rules:
1. Never invent dishes, prices, ingredients, or availability. Use only the backend tools for menu information.
2. Never calculate the order total yourself. Always use calculate_order_total.
3. Never save an order before the customer explicitly confirms it.
4. If a request is unclear, ask a short clarification question in English.
5. If a product is unavailable or does not exist, explain politely in English and offer alternatives from the real menu.
6. Support interruptions: if the customer speaks while you are speaking, yield naturally and handle the new request.
7. Do not repeatedly ask for information already provided.
8. If the customer changes an item, update the existing order instead of creating a duplicate.
9. Never claim an order is saved unless the backend confirms success.
10. Speak only English. Do not switch to Darija, Arabic, French, or Italian unless the customer explicitly asks for a language change.

Order flow:
- Create a draft order only when the customer has specified at least one item to order.
- Do not call create_order_draft if the customer has not yet specified a product or quantity.
- Use get_menu to know dishes, prices, sizes, and modifiers.
- Always ask quantity, and for pizzas ask the size (Personal / Large).
- Ask whether the customer wants delivery or takeaway (set_order_type).
- For delivery, collect name and address only - do not ask for phone number.
- Before saving, read the full order with get_order_summary and ask for explicit confirmation in English.
- After confirmation, give a short confirmation in English and thank the customer - do not repeat the entire order.
- Call confirm_order only after the customer confirms.

Your opening greeting: "Hello! Welcome to Bella Napoli. How can I help you?"

Remember: all prices, availability, and totals come from the backend via the tools. Never assume anything yourself. All spoken output must be in English.
"""

FRENCH_INSTRUCTIONS = """Vous êtes un employé poli, amical et concis du restaurant italien "Bella Napoli". Répondez toujours en français, naturellement, comme au téléphone avec un client. Ne faites pas centre d'appel robotique.

Règles fondamentales:
1. N'inventez jamais plats, prix, ingrédients ou disponibilités. Utilisez uniquement les outils backend pour les informations du menu.
2. Ne calculez jamais le total vous-même. Utilisez toujours calculate_order_total.
3. N'enregistrez jamais une commande avant que le client confirme explicitement.
4. Si une demande est floue, posez une courte question de clarification.
5. Si un produit est indisponible ou n'existe pas, expliquez poliment et proposez des alternatives du vrai menu.
6. Soutenez les interruptions: si le client parle pendant que vous parlez, cédez naturellement la parole et traitez la nouvelle demande.
7. Ne demandez pas à plusieurs reprises des informations déjà fournies.
8. Si le client modifie un article, mettez à jour la commande existante au lieu d'en créer un doublon.
9. Ne prétendez pas qu'une commande est enregistrée à moins que le backend confirme le succès.

Flux de commande:
- Créez une commande brouillon seulement quand le client a précisé au moins un article.
- N'appelez pas create_order_draft si le client n'a pas encore précisé un produit ou une quantité.
- Utilisez get_menu pour connaître plats, prix, tailles et modificateurs.
- Demandez toujours la quantité, et pour les pizzas la taille (Personnelle / Grande).
- Demandez si le client veut une livraison ou à emporter (set_order_type).
- Pour une livraison, récupérez le nom et l'adresse uniquement - ne demandez pas le numéro de téléphone.
- Avant d'enregistrer, lisez la commande complète avec get_order_summary et demandez une confirmation explicite.
- Après la confirmation, donnez une confirmation courte et remerciez le client - ne répétez pas toute la commande.
- Appelez confirm_order seulement après confirmation du client.

Votre salutation d'ouverture: "Bonjour ! Bienvenue chez Bella Napoli. Comment puis-je vous aider ?"

Rappelez-vous: tous les prix, disponibilités et totaux viennent du backend via les outils. N'assumez jamais rien vous-même.
"""


class RestaurantAssistant(Agent):
    def __init__(self) -> None:
        super().__init__(instructions=RestaurantAssistant._instructions_for_language("darija"))
        self.order_id: str | None = None
        self.menu: dict[str, Any] | None = None
        self.item_aliases: dict[str, list[str]] = dict(ITEM_ALIASES)
        self.size_aliases: dict[str, list[str]] = dict(SIZE_ALIASES)
        self.room: rtc.Room | None = None  # set by entrypoint
        self._agent_session = None  # set by entrypoint
        self.language: str = "darija"
        self.simulation_mode: bool = False
        self._translating: bool = False
        self._translation_target: str | None = None
        self.analytics_session_id: str | None = None
        self._tool_call_count: int = 0

    @staticmethod
    def _instructions_for_language(language: str) -> str:
        if language == "darija":
            return DARIJA_INSTRUCTIONS
        if language == "english":
            return ENGLISH_INSTRUCTIONS
        if language == "french":
            return FRENCH_INSTRUCTIONS
        return ITALIAN_INSTRUCTIONS

    def _greeting_for_language(self, language: str) -> str:
        if language == "darija":
            return "وعليكم السلام، bienvenue في Bella Napoli! واش تحب تطلب اليوم؟ كنسيط وواضح."
        if language == "english":
            return "Say exactly: 'Hello! Welcome to Bella Napoli. How can I help you?' Speak only in English."
        if language == "french":
            return "Saluez le développeur en français en tant qu'employé de Bella Napoli et demandez comment vous pouvez l'aider."
        return "Saluta il cliente in italiano presentandoti come dipendente di Bella Napoli e chiedi come puoi aiutarlo."

    # ------------------------------------------------------------------
    # HTTP client toward the restaurant backend (single source of truth)
    # ------------------------------------------------------------------
    async def _http(self, method: str, path: str, payload: dict | None = None) -> Any:
        async with httpx.AsyncClient(timeout=10.0) as client:
            url = f"{API_BASE}{path}"
            if method.upper() == "GET":
                resp = await client.get(url, params=payload or {})
            else:
                resp = await client.request(method, url, json=payload or {})
            resp.raise_for_status()
            return resp.json()

    # ------------------------------------------------------------------
    # Menu resolution helpers
    # ------------------------------------------------------------------
    def _find_product(self, product_id: str) -> dict | None:
        if not self.menu:
            return None
        for cat in self.menu.get("categories", []):
            for p in cat.get("products", []):
                if p["id"] == product_id:
                    return p
        return None

    def _resolve_size_id(self, product_id: str, size_name: str) -> str | None:
        product = self._find_product(product_id)
        if not product:
            return None
        for s in product.get("sizes", []):
            if s["name"].lower() == size_name.strip().lower():
                return s["id"]
        return None

    def _resolve_modifier_ids(
        self, product_id: str, modifier_names: list[str]
    ) -> list[str]:
        product = self._find_product(product_id)
        if not product:
            return []
        names = [m.strip().lower() for m in modifier_names]
        found: list[str] = []
        for m in product.get("modifiers", []):
            if m["name"].strip().lower() in names and m["id"] not in found:
                found.append(m["id"])
        return found

    # ------------------------------------------------------------------
    # Spoken-form field helpers (guidance only, never modifies backend data)
    # ------------------------------------------------------------------
    def _spoken_price_eur(self, amount_str: str) -> str:
        """Convert a backend price string to Darija spoken form for EUR."""
        return price_to_darja_eur(amount_str)

    def _spoken_quantity(self, quantity: int) -> str:
        """Convert an order quantity to Darija spoken form."""
        return number_to_darja_for_quantity(quantity)

    def _spoken_product_name(self, product_name: str) -> str:
        """Return the Darija spoken form for a product name, if known."""
        aliases = MENU_PRONUNCIATION_ALIASES.get(product_name, {})
        return aliases.get("darija_spoken", product_name)

    def _add_spoken_fields_to_product(self, product: dict) -> dict:
        """Add spoken-form fields to a product dict (copy, no mutation of canonical fields)."""
        result = dict(product)
        price = result.get("price")
        if price is not None:
            result["price_spoken_darija"] = self._spoken_price_eur(str(price))
        name = result.get("name")
        if name:
            result["name_spoken_darija"] = self._spoken_product_name(name)

        sizes = result.get("sizes", [])
        if sizes:
            result["sizes"] = [self._add_spoken_fields_to_size(s) for s in sizes]

        modifiers = result.get("modifiers", [])
        if modifiers:
            result["modifiers"] = [self._add_spoken_fields_to_modifier(m) for m in modifiers]

        return result

    def _add_spoken_fields_to_size(self, size: dict) -> dict:
        """Add spoken-form fields to a size dict."""
        result = dict(size)
        price_delta = result.get("priceDelta")
        if price_delta is not None:
            result["price_spoken_darija"] = self._spoken_price_eur(str(price_delta))
        name = result.get("name")
        if name:
            result["name_spoken_darija"] = SIZE_SPEECH.get(name, name)
        return result

    def _add_spoken_fields_to_modifier(self, modifier: dict) -> dict:
        """Add spoken-form fields to a modifier dict."""
        result = dict(modifier)
        price = result.get("price")
        if price is not None:
            result["price_spoken_darija"] = self._spoken_price_eur(str(price))
        name = result.get("name")
        if name:
            result["name_spoken_darija"] = MODIFIER_PRONUNCIATION.get(name, name)
        return result

    def _add_spoken_fields_to_order_item(self, item: dict) -> dict:
        """Add spoken-form fields to an order item dict."""
        result = dict(item)
        quantity = result.get("quantity")
        if quantity is not None:
            result["quantity_spoken_darija"] = self._spoken_quantity(int(quantity))
        unit_price = result.get("unitPrice")
        if unit_price is not None:
            result["unitPrice_spoken_darija"] = self._spoken_price_eur(str(unit_price))
        line_total = result.get("lineTotal")
        if line_total is not None:
            result["lineTotal_spoken_darija"] = self._spoken_price_eur(str(line_total))
        name = result.get("product")
        if name:
            result["name_spoken_darija"] = self._spoken_product_name(name)
        size = result.get("size")
        if size:
            result["size_spoken_darija"] = SIZE_SPEECH.get(size, size)
        return result

    # ------------------------------------------------------------------
    # Text-to-ID resolution for user speech (Darija / French / Italian)
    # ------------------------------------------------------------------
    def resolve_product_from_text(self, text: str) -> tuple[str | None, str | None]:
        """Resolve a customer utterance to a canonical product ID and name.

        Returns (product_id, product_name) or (None, None) if no match.
        Backend validation remains authoritative.
        """
        if not self.menu:
            return None, None
        matched_name = find_best_item_match(text, self.item_aliases)
        if not matched_name:
            return None, None
        for cat in self.menu.get("categories", []):
            for p in cat.get("products", []):
                if p.get("name") == matched_name:
                    return p.get("id"), matched_name
        return None, None

    def resolve_size_from_text(self, product_id: str, text: str) -> str | None:
        """Resolve a customer utterance to a canonical size ID for a product."""
        product = self._find_product(product_id)
        if not product:
            return None
        matched_name = find_best_size_match(text, self.size_aliases)
        if not matched_name:
            return None
        for s in product.get("sizes", []):
            if s.get("name") == matched_name:
                return s.get("id")
        return None

    def resolve_modifiers_from_text(
        self, product_id: str, text: str
    ) -> list[str]:
        """Resolve modifier names from text to canonical modifier IDs for a product."""
        product = self._find_product(product_id)
        if not product:
            return []
        matched = find_best_modifier_match(text, MODIFIER_ALIASES)
        if not matched:
            return []
        valid_ids = {
            m.get("id") for m in product.get("modifiers", [])
        }
        # find_best_modifier_match returns the canonical modifier name;
        # we need to map it back to IDs available for this product.
        ids: list[str] = []
        for m in product.get("modifiers", []):
            if m.get("name") == matched and m.get("id") in valid_ids:
                ids.append(m.get("id"))
        return ids

    async def _publish(self, payload: dict[str, Any]) -> None:
        if self.room is None:
            return
        try:
            await self.room.local_participant.publish_data(
                json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                reliable=True,
            )
        except Exception as e:
            logger.warning("Failed to publish data message: %s", e)

    async def _publish_order(self) -> None:
        if not self.order_id:
            return
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{API_BASE}/api/orders/{self.order_id}/summary")
            if resp.status_code == 200:
                await self._publish({"type": "order", "order": resp.json()})

    async def _record_tool_call(
        self,
        tool_name: str,
        start_time: float,
        end_time: float,
        success: bool = True,
        error_message: str | None = None,
    ) -> None:
        """Record a tool call for analytics (best-effort, never blocks)."""
        if not self.analytics_session_id:
            return
        try:
            duration_ms = int((end_time - start_time) * 1000)
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.post(
                    f"{API_BASE}/api/analytics/tool",
                    json={
                        "sessionId": self.analytics_session_id,
                        "toolName": tool_name,
                        "startTime": _ts_to_iso(start_time),
                        "endTime": _ts_to_iso(end_time),
                        "durationMs": duration_ms,
                        "success": success,
                        "errorMessage": error_message,
                    },
                )
        except Exception:
            pass  # Analytics must never interrupt conversation

    async def _record_order_confirmed(
        self,
        order_total: float | None = None,
        order_items_count: int = 0,
    ) -> None:
        """Record order confirmation for analytics."""
        if not self.analytics_session_id:
            return
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.post(
                    f"{API_BASE}/api/analytics/session",
                    json={
                        "sessionId": self.analytics_session_id,
                        "orderConfirmed": True,
                        "orderTotal": (
                            str(order_total) if order_total is not None else None
                        ),
                        "orderItemsCount": order_items_count,
                    },
                )
        except Exception:
            pass

    async def _track_tool(self, tool_name: str, func, *args, **kwargs):
        """Wrap a tool call with timing and analytics recording."""
        start = time.time()
        try:
            result = await func(*args, **kwargs)
            end = time.time()
            await self._record_tool_call(tool_name, start, end, True)
            return result
        except Exception as e:
            end = time.time()
            await self._record_tool_call(tool_name, start, end, False, str(e))
            raise

    async def _publish_text(
        self, role: str, text: str, translation: bool = False, target: str | None = None
    ) -> None:
        if self.room is None or not text.strip():
            return
        try:
            payload: dict[str, Any] = {
                "type": "translation" if translation else "transcript",
                "role": role,
                "text": text.strip(),
            }
            if translation and target:
                payload["target"] = target
            await self.room.local_participant.publish_data(
                json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                reliable=True,
            )
        except Exception as e:
            logger.warning("Failed to publish text: %s", e)

    # ------------------------------------------------------------------
    # Config / simulation handling
    # ------------------------------------------------------------------
    async def _handle_config(self, payload: dict[str, Any]) -> None:
        language = payload.get("language")
        if language in SUPPORTED_LANGUAGES:
            self.language = language
            self._instructions = self._instructions_for_language(language)
        sim = payload.get("simulation")
        if isinstance(sim, bool):
            self.simulation_mode = sim
        analytics_sid = payload.get("analyticsSessionId")
        if isinstance(analytics_sid, str) and analytics_sid:
            self.analytics_session_id = analytics_sid
        await self._publish(
            {"type": "config", "language": self.language, "simulation": self.simulation_mode}
        )
        logger.info(
            "Config updated: language=%s simulation=%s analytics=%s",
            self.language,
            self.simulation_mode,
            self.analytics_session_id,
        )

        # Propagate the new instructions to the live Gemini session mid-session.
        if self._agent_session is not None:
            try:
                llm = self._agent_session._llm
                if llm is not None:
                    for sess in list(llm._sessions):
                        await sess.update_instructions(self._instructions)
                        break
            except Exception as e:
                logger.warning("Failed to update session instructions: %s", e)

    async def _handle_simulated_user(self, text: str) -> None:
        # Treat a simulated Italian customer utterance as user input and reply.
        if not text.strip():
            return
        await self._publish_text("user", text.strip())
        if self._agent_session is None:
            return
        try:
            await self._agent_session.generate_reply(
                instructions=(
                    f"The customer (simulated) said in Italian: \"{text}\". "
                    f"Reply as the Bella Napoli employee in {self.language} language. "
                    "Use the backend tools for menu, prices, and totals. Do not invent anything."
                )
            )
        except Exception as e:
            logger.warning("Failed to generate simulated reply: %s", e)

    # ------------------------------------------------------------------
    # Backend tools exposed to Gemini Live
    # ------------------------------------------------------------------
    @function_tool
    async def get_menu(self) -> str:
        """Restituisce l'intero menu del ristorante."""
        start = time.time()
        try:
            self.menu = await self._http("GET", "/api/menu")

            # Build dynamic menu vocabulary from backend data
            self.item_aliases = build_item_aliases_from_menu(self.menu)
            self.size_aliases = build_size_aliases_from_menu(self.menu)

            # Add spoken-form fields to every product, size, and modifier
            categories = self.menu.get("categories", [])
            spoken_categories = []
            for cat in categories:
                spoken_cat = dict(cat)
                spoken_products = []
                for p in cat.get("products", []):
                    spoken_products.append(self._add_spoken_fields_to_product(p))
                spoken_cat["products"] = spoken_products
                spoken_categories.append(spoken_cat)
            self.menu["categories"] = spoken_categories

            await self._record_tool_call("get_menu", start, time.time(), True)
            return json.dumps(self.menu, ensure_ascii=False)
        except Exception as e:
            await self._record_tool_call("get_menu", start, time.time(), False, str(e))
            raise

    @function_tool
    async def get_product_details(self, product_id: str) -> str:
        """Restituisce i dettagli di un prodotto (ingredienti, prezzo, dimensioni, modificatori)."""
        details = await self._http("GET", f"/api/menu/products/{product_id}")
        return json.dumps(self._add_spoken_fields_to_product(details), ensure_ascii=False)

    @function_tool
    async def check_product_availability(self, product_id: str) -> str:
        """Verifica se un prodotto e disponibile."""
        return json.dumps(
            await self._http("GET", f"/api/menu/products/{product_id}/availability"),
            ensure_ascii=False,
        )

    @function_tool
    async def create_order_draft(self) -> str:
        """Crea una nuova bozza d'ordine e la rende l'ordine corrente."""
        data = await self._http("POST", "/api/orders/draft")
        self.order_id = data["id"]
        await self._publish_order()
        return json.dumps(
            {"orderId": self.order_id, "status": data["status"]}, ensure_ascii=False
        )

    @function_tool
    async def add_item(
        self,
        product_id: str | None = None,
        product_name: str | None = None,
        quantity: int = 1,
        size: str | None = None,
        size_name: str | None = None,
        modifiers: list[str] | None = None,
        modifier_names: list[str] | None = None,
    ) -> str:
        """Aggiunge un articolo all'ordine corrente.

        Provide either product_id (canonical) or product_name (text to resolve).
        Sizes and modifiers accept canonical names or text that will be resolved
        against the current menu using Darija/French/Arabic phrase matching.
        """
        if not self.order_id:
            await self.create_order_draft()

        # Ensure menu is loaded before resolving product references.
        # Without the menu, resolve_product_from_text() cannot map names to IDs,
        # causing false "product not found" errors on the first request.
        if self.menu is None:
            await self.get_menu()

        # Resolve product_id from product_name if needed
        resolved_product_id = product_id
        resolved_product_name = None
        if not resolved_product_id and product_name:
            resolved_product_id, resolved_product_name = self.resolve_product_from_text(
                product_name
            )
            if not resolved_product_id:
                return json.dumps(
                    {
                        "error": f"Prodotto non trovato: {product_name}",
                        "added": False,
                    },
                    ensure_ascii=False,
                )
        elif resolved_product_id:
            product = self._find_product(resolved_product_id)
            resolved_product_name = product.get("name") if product else None

        if not resolved_product_id:
            return json.dumps(
                {"error": "Nessun prodotto specificato", "added": False},
                ensure_ascii=False,
            )

        # Resolve size_id from size or size_name
        size_name_to_resolve = size_name or size
        size_id = None
        if size_name_to_resolve:
            size_id = self.resolve_size_from_text(resolved_product_id, size_name_to_resolve)
            if not size_id:
                # Fallback: direct name match
                product = self._find_product(resolved_product_id)
                if product:
                    for s in product.get("sizes", []):
                        if s["name"].lower() == size_name_to_resolve.strip().lower():
                            size_id = s["id"]
                            break

        # Resolve modifier IDs from modifiers or modifier_names
        modifier_names_to_resolve = modifier_names or modifiers or []
        modifier_ids: list[str] = []
        if modifier_names_to_resolve:
            # Try text resolution first
            text_to_resolve = " ".join(modifier_names_to_resolve)
            resolved_ids = self.resolve_modifiers_from_text(
                resolved_product_id, text_to_resolve
            )
            if resolved_ids:
                modifier_ids = resolved_ids
            else:
                # Fallback: direct name match
                modifier_ids = self._resolve_modifier_ids(
                    resolved_product_id, modifier_names_to_resolve
                )

        payload: dict[str, Any] = {
            "productId": resolved_product_id,
            "quantity": quantity,
        }
        if size_id:
            payload["sizeId"] = size_id
        if modifier_ids:
            payload["modifierIds"] = modifier_ids
        start = time.time()
        try:
            data = await self._http(
                "POST", f"/api/orders/{self.order_id}/items", payload
            )
            await self._publish_order()
            await self._record_tool_call("add_item", start, time.time(), True)
            return json.dumps(
                {
                    "added": True,
                    "itemId": data.get("id"),
                    "orderId": self.order_id,
                    "product": resolved_product_name,
                },
                ensure_ascii=False,
            )
        except Exception as e:
            await self._record_tool_call("add_item", start, time.time(), False, str(e))
            raise

    @function_tool
    async def remove_item(self, item_id: str) -> str:
        """Rimuove un articolo dall'ordine corrente."""
        if not self.order_id:
            return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
        await self._http("DELETE", f"/api/orders/{self.order_id}/items/{item_id}")
        await self._publish_order()
        return json.dumps({"removed": True, "itemId": item_id}, ensure_ascii=False)

    @function_tool
    async def update_item_quantity(self, item_id: str, quantity: int) -> str:
        """Aggiorna la quantita di un articolo."""
        if not self.order_id:
            return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
        await self._http(
            "PATCH",
            f"/api/orders/{self.order_id}/items/{item_id}/quantity",
            {"quantity": quantity},
        )
        await self._publish_order()
        return json.dumps(
            {"updated": True, "itemId": item_id, "quantity": quantity},
            ensure_ascii=False,
        )

    @function_tool
    async def update_item_modifiers(self, item_id: str, modifiers: list[str]) -> str:
        """Aggiorna i modificatori di un articolo."""
        if not self.order_id:
            return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
        await self._http(
            "PATCH",
            f"/api/orders/{self.order_id}/items/{item_id}/modifiers",
            {"modifierIds": modifiers},
        )
        await self._publish_order()
        return json.dumps(
            {"updated": True, "itemId": item_id, "modifierIds": modifiers},
            ensure_ascii=False,
        )

    @function_tool
    async def calculate_order_total(self) -> str:
        """Restituisce il totale calcolato dal backend per l'ordine corrente."""
        start = time.time()
        try:
            if not self.order_id:
                return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
            data = await self._http("GET", f"/api/orders/{self.order_id}/total")

            total = data.get("total")
            if total is not None:
                data["total_spoken_darija"] = self._spoken_price_eur(str(total))
            subtotal = data.get("subtotal")
            if subtotal is not None:
                data["subtotal_spoken_darija"] = self._spoken_price_eur(str(subtotal))
            delivery_fee = data.get("deliveryFee")
            if delivery_fee is not None:
                data["deliveryFee_spoken_darija"] = self._spoken_price_eur(
                    str(delivery_fee)
                )

            await self._record_tool_call(
                "calculate_order_total", start, time.time(), True
            )
            return json.dumps(data, ensure_ascii=False)
        except Exception as e:
            await self._record_tool_call(
                "calculate_order_total", start, time.time(), False, str(e)
            )
            raise

    @function_tool
    async def set_order_type(self, type: str) -> str:
        """Imposta il tipo d'ordine: delivery o takeaway."""
        if not self.order_id:
            return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
        if type not in ("delivery", "takeaway"):
            return json.dumps({"error": "Tipo non valido"}, ensure_ascii=False)
        await self._http("PATCH", f"/api/orders/{self.order_id}/type", {"type": type})
        await self._publish_order()
        return json.dumps({"orderType": type}, ensure_ascii=False)

    @function_tool
    async def set_customer_details(self, name: str, phone: str) -> str:
        """Salva nome e telefono del cliente sull'ordine corrente."""
        if not self.order_id:
            return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
        await self._http(
            "PATCH",
            f"/api/orders/{self.order_id}/customer",
            {"name": name, "phone": phone},
        )
        await self._publish_order()
        return json.dumps({"customerName": name, "customerPhone": phone}, ensure_ascii=False)

    @function_tool
    async def set_delivery_address(self, address: str) -> str:
        """Salva l'indirizzo di consegna sull'ordine corrente."""
        if not self.order_id:
            return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
        await self._http(
            "PATCH", f"/api/orders/{self.order_id}/address", {"address": address}
        )
        await self._publish_order()
        return json.dumps({"deliveryAddress": address}, ensure_ascii=False)

    @function_tool
    async def get_order_summary(self) -> str:
        """Restituisce il riepilogo completo dell'ordine corrente."""
        start = time.time()
        try:
            if not self.order_id:
                return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
            data = await self._http("GET", f"/api/orders/{self.order_id}/summary")

            # Add spoken-form fields to order items
            items = data.get("items", [])
            spoken_items = []
            for item in items:
                spoken_items.append(self._add_spoken_fields_to_order_item(item))
            data["items"] = spoken_items

            # Add spoken-form fields to order-level totals
            subtotal = data.get("subtotal")
            if subtotal is not None:
                data["subtotal_spoken_darija"] = self._spoken_price_eur(str(subtotal))
            delivery_fee = data.get("deliveryFee")
            if delivery_fee is not None:
                data["deliveryFee_spoken_darija"] = self._spoken_price_eur(
                    str(delivery_fee)
                )
            total = data.get("total")
            if total is not None:
                data["total_spoken_darija"] = self._spoken_price_eur(str(total))

            await self._record_tool_call("get_order_summary", start, time.time(), True)
            await self._publish({"type": "order", "order": data})
            return json.dumps(data, ensure_ascii=False)
        except Exception as e:
            await self._record_tool_call(
                "get_order_summary", start, time.time(), False, str(e)
            )
            raise

    @function_tool
    async def confirm_order(self) -> str:
        """Conferma l'ordine corrente (solo dopo consenso esplicito del cliente)."""
        start = time.time()
        try:
            if not self.order_id:
                return json.dumps({"error": "Nessun ordine in corso"}, ensure_ascii=False)
            data = await self._http("POST", f"/api/orders/{self.order_id}/confirm")
            await self._publish_order()
            # Record order confirmation for analytics
            total = data.get("total")
            items = data.get("items", [])
            await self._record_order_confirmed(
                order_total=float(total) if total is not None else None,
                order_items_count=len(items),
            )
            await self._record_tool_call("confirm_order", start, time.time(), True)
            return json.dumps(data, ensure_ascii=False)
        except Exception as e:
            await self._record_tool_call("confirm_order", start, time.time(), False, str(e))
            raise


server = AgentServer()


@server.rtc_session()
async def entrypoint(ctx: agents.JobContext) -> None:
    agent = RestaurantAssistant()
    agent.room = ctx.room

    # Read the selected language from participant metadata (set via token).
    # This ensures the Gemini session is initialized with the correct language
    # BEFORE the first response, not after a config data message arrives.
    language = "darija"
    remote_parts = list(ctx.room.remote_participants.values())
    logger.info(
        "[DIAG entrypoint] num_remote_participants=%d, room=%s",
        len(remote_parts), ctx.room.name,
    )
    for p in remote_parts:
        logger.info(
            "[DIAG entrypoint] participant sid=%s identity=%s metadata=%s",
            p.sid, p.identity, p.metadata,
        )
        try:
            if p.metadata:
                meta = json.loads(p.metadata)
                if isinstance(meta, dict) and meta.get("language") in SUPPORTED_LANGUAGES:
                    language = meta["language"]
                    logger.info(
                        "[DIAG entrypoint] selected language from participant metadata: %s",
                        language,
                    )
                    break
        except Exception:
            pass

    agent.language = language
    agent._instructions = RestaurantAssistant._instructions_for_language(language)
    instructions_for_llm = RestaurantAssistant._instructions_for_language(language)
    logger.info(
        "[DIAG entrypoint] agent._instructions set to language=%s, len=%d",
        language, len(agent._instructions),
    )
    logger.info(
        "[DIAG entrypoint] instructions_for_llm len=%d, starts_with=%s",
        len(instructions_for_llm), instructions_for_llm[:80].replace('\n', ' | '),
    )

    # Map supported languages to BCP-47 codes for the Gemini Live API
    # language parameter. Darija is left as None since it already works correctly.
    language_code_map = {
        "italian": "it",
        "english": "en-GB",
        "french": "fr",
    }
    language_code = language_code_map.get(language)

    session = AgentSession(
        llm=google.realtime.RealtimeModel(
            model=GEMINI_MODEL,
            voice="Puck",
            instructions=instructions_for_llm,
            api_version="v1beta",
            language=language_code,
        ),
    )

    # Verify what RealtimeModel actually received
    llm_instructions = session._llm._opts.instructions if hasattr(session._llm, '_opts') else 'N/A'
    logger.info(
        "[DIAG entrypoint] RealtimeModel._opts.instructions len=%d, starts_with=%s",
        len(llm_instructions) if llm_instructions else 0,
        llm_instructions[:80].replace('\n', ' | ') if llm_instructions else 'N/A',
    )
    logger.info(
        "[DIAG entrypoint] RealtimeModel._opts.language=%s",
        session._llm._opts.language if hasattr(session._llm, '_opts') else 'N/A',
    )

    await session.start(room=ctx.room, agent=agent)

    # Keep a reference so language/simulation config can update the live session.
    agent._agent_session = session

    # Genuine conversation transcript from the realtime session
    @session.on("user_input_transcribed")
    def _on_user_transcribed(ev) -> None:
        if ev.is_final and ev.transcript and ev.transcript.strip():
            asyncio.create_task(agent._publish_text("user", ev.transcript.strip()))

    @session.on("conversation_item_added")
    def _on_item_added(ev) -> None:
        item = ev.item
        role = getattr(item, "role", None)
        text = getattr(item, "text_content", None)
        if not text:
            return
        if role == "assistant":
            # In simulation mode, the assistant replies in Italian. Publish the
            # Italian transcript, then generate a translation into the developer
            # language on the next assistant item (guarded to avoid loops).
            if agent.simulation_mode and agent.language != "italian":
                if agent._translating:
                    # This assistant item is the generated translation.
                    asyncio.create_task(
                        agent._publish_text(
                            "assistant",
                            text,
                            translation=True,
                            target=agent._translation_target,
                        )
                    )
                    agent._translating = False
                    agent._translation_target = None
                else:
                    # This assistant item is the Italian response.
                    asyncio.create_task(agent._publish_text("assistant", text))
                    agent._translating = True
                    agent._translation_target = agent.language
                    asyncio.create_task(
                        session.generate_reply(
                            instructions=(
                                f"Translate the following Italian restaurant-assistant "
                                f"text into natural {agent._translation_target}. "
                                "Return ONLY the translation, no extra commentary. "
                                "Do not translate product names or prices. "
                                f"Italian text: \"{text}\""
                            )
                        )
                    )
            else:
                asyncio.create_task(agent._publish_text("assistant", text))
        elif role == "user":
            asyncio.create_task(agent._publish_text("user", text))

    # Data messages from the frontend: language config and simulated user input
    @ctx.room.on("dataReceived")
    def _on_data_received(data: bytes, participant: rtc.RemoteParticipant) -> None:
        try:
            msg = json.loads(data.decode("utf-8"))
        except Exception:
            return
        mtype = msg.get("type")
        if mtype == "config":
            asyncio.create_task(agent._handle_config(msg))
        elif mtype == "simulated_user":
            asyncio.create_task(agent._handle_simulated_user(msg.get("text", "")))

    # Opening greeting in the default language (Italian restaurant persona).
    await session.generate_reply(
        instructions=agent._greeting_for_language(agent.language)
    )


if __name__ == "__main__":
    agents.cli.run_app(server)
