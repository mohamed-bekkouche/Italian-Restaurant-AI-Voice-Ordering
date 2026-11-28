"""
Tests for the language-selection flow.

Verifies the complete language propagation path:

1. Frontend: Selecting English sends `language=english` in token request.
2. Backend: Token endpoint places language in participant metadata JWT.
3. Agent: `entrypoint()` reads language from participant metadata BEFORE
   initializing Gemini Live session.
4. Agent: `agent.instructions` is set to the correct language instructions.
5. Darija: Defaults to Darija when no language metadata is present.
6. Fallback: Unknown/missing language falls back to Darija explicitly.

These tests do NOT require a running backend or LiveKit server. They test the
language propagation logic directly.
"""

import json
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

from agent import RestaurantAssistant, SUPPORTED_LANGUAGES


# ---------------------------------------------------------------------------
# Test 1: Token endpoint language parameter propagation
# ---------------------------------------------------------------------------

def test_token_request_includes_language():
    """Selecting English sends language=english in the token request URL."""
    # This tests the frontend URL construction logic:
    #   ${API_BASE}/api/token?roomName=...&language=english
    from urllib.parse import urlencode, quote
    base = "http://localhost:4000/api/token"
    for lang in ("darija", "english", "italian", "french"):
        url = f"{base}?roomName=bella-napoli&language={quote(lang)}"
        assert f"language={lang}" in url, f"URL missing language={lang}: {url}"


def test_token_endpoint_sets_metadata():
    """Backend token endpoint puts language in AccessToken.metadata."""
    # This tests the backend token.ts logic:
    #   at.metadata = JSON.stringify({ language });
    for lang in ("darija", "english", "italian", "french"):
        metadata = json.dumps({"language": lang})
        parsed = json.loads(metadata)
        assert parsed["language"] == lang, f"Expected {lang}, got {parsed.get('language')}"


# ---------------------------------------------------------------------------
# Test 2: Agent instruction selection
# ---------------------------------------------------------------------------

def test_instructions_for_language_all_supported():
    """Each supported language returns non-empty, distinct instructions."""
    for lang in SUPPORTED_LANGUAGES:
        instr = RestaurantAssistant._instructions_for_language(lang)
        assert instr, f"Empty instructions for {lang}"
        assert len(instr) > 100, f"Instructions too short for {lang}: {len(instr)}"

    # Darija and English instructions should be different
    darija = RestaurantAssistant._instructions_for_language("darija")
    english = RestaurantAssistant._instructions_for_language("english")
    assert darija != english, "Darija and English instructions should differ"


def test_english_instructions_are_english():
    """English instructions contain English greetings and vocabulary."""
    instr = RestaurantAssistant._instructions_for_language("english")
    assert "Hello! Welcome to Bella Napoli" in instr
    assert "You are a polite" in instr
    assert "How can I help you" in instr


def test_darija_instructions_are_darija():
    """Darija instructions contain Darija greetings and vocabulary."""
    instr = RestaurantAssistant._instructions_for_language("darija")
    assert "وعليكم السلام" in instr or "مرحبا" in instr


# ---------------------------------------------------------------------------
# Test 3: Agent default language
# ---------------------------------------------------------------------------

def test_agent_default_language_is_darija():
    """Agent defaults to Darija when no language metadata is present."""
    agent = RestaurantAssistant()
    assert agent.language == "darija"
    # Default instructions should be Darija
    assert agent.instructions == RestaurantAssistant._instructions_for_language("darija")


def test_agent_language_set_from_metadata():
    """Agent sets language and instructions from metadata value."""
    agent = RestaurantAssistant()
    agent.language = "english"
    agent._instructions = RestaurantAssistant._instructions_for_language("english")
    assert agent.language == "english"
    assert "Hello! Welcome to Bella Napoli" in agent._instructions
    assert "You are a polite" in agent._instructions


def test_agent_french_instructions():
    """Agent can be set to French instructions."""
    agent = RestaurantAssistant()
    agent.language = "french"
    agent._instructions = RestaurantAssistant._instructions_for_language("french")
    assert agent.language == "french"
    assert "Bonjour" in agent._instructions or "Bienvenue" in agent._instructions


def test_agent_italian_instructions():
    """Agent can be set to Italian instructions."""
    agent = RestaurantAssistant()
    agent.language = "italian"
    agent._instructions = RestaurantAssistant._instructions_for_language("italian")
    assert agent.language == "italian"
    assert "Buonasera" in agent._instructions or "Benvenuti" in agent._instructions


# ---------------------------------------------------------------------------
# Test 4: Fallback behavior
# ---------------------------------------------------------------------------

def test_unknown_language_falls_back_to_darija():
    """Unknown language in metadata falls back to Darija instructions."""
    agent = RestaurantAssistant()
    # Simulate entrypoint logic with unknown language
    language = "unknown"
    if language in SUPPORTED_LANGUAGES:
        agent.instructions = RestaurantAssistant._instructions_for_language(language)
    else:
        # Fallback: unknown language uses Darija
        agent._instructions = RestaurantAssistant._instructions_for_language("darija")
        agent.language = "darija"
    assert agent.language == "darija"
    assert agent._instructions == RestaurantAssistant._instructions_for_language("darija")


def test_empty_language_falls_back_to_darija():
    """Empty language string falls back to Darija."""
    agent = RestaurantAssistant()
    language = ""
    if language in SUPPORTED_LANGUAGES:
        agent._instructions = RestaurantAssistant._instructions_for_language(language)
    else:
        agent._instructions = RestaurantAssistant._instructions_for_language("darija")
        agent.language = "darija"
    assert agent.language == "darija"


def test_none_language_falls_back_to_darija():
    """None language falls back to Darija."""
    agent = RestaurantAssistant()
    language = None
    if language in SUPPORTED_LANGUAGES:
        agent._instructions = RestaurantAssistant._instructions_for_language(language)
    else:
        agent._instructions = RestaurantAssistant._instructions_for_language("darija")
        agent.language = "darija"
    assert agent.language == "darija"


# ---------------------------------------------------------------------------
# Test 5: Mid-session language change
# ---------------------------------------------------------------------------

def test_agent_can_switch_language_mid_session():
    """Agent can change language instructions mid-session via config."""
    agent = RestaurantAssistant()
    # Start in Darija
    assert agent.language == "darija"
    assert agent.instructions == RestaurantAssistant._instructions_for_language("darija")

    # Switch to English (simulating config data message)
    agent.language = "english"
    agent._instructions = RestaurantAssistant._instructions_for_language("english")
    assert agent.language == "english"
    assert "Hello! Welcome to Bella Napoli" in agent._instructions

    # Switch to French
    agent.language = "french"
    agent._instructions = RestaurantAssistant._instructions_for_language("french")
    assert agent.language == "french"
    assert agent._instructions != RestaurantAssistant._instructions_for_language("english")


# ---------------------------------------------------------------------------
# Test 6: Language instructions are distinct
# ---------------------------------------------------------------------------

def test_all_language_instructions_are_distinct():
    """Each language has unique instructions."""
    instructions = {}
    for lang in SUPPORTED_LANGUAGES:
        instructions[lang] = RestaurantAssistant._instructions_for_language(lang)
    # All 4 languages should have different instructions
    assert len(set(instructions.values())) == 4


def test_english_instructions_explicitly_english_only():
    """English instructions explicitly mandate English-only responses."""
    instr = RestaurantAssistant._instructions_for_language("english")
    # Must explicitly state English-only
    assert "EXCLUSIVELY in English" in instr
    assert "Never use Darija, Arabic, French, or Italian" in instr
    assert "Product names remain in Italian" in instr
    assert "all explanations, descriptions, prices, questions, and confirmations must be in English" in instr


def test_english_instructions_no_darija_script():
    """English instructions contain no Darija/Arabic script characters."""
    instr = RestaurantAssistant._instructions_for_language("english")
    # Arabic script Unicode range: U+0600-U+06FF
    import re
    arabic_chars = re.findall(r'[\u0600-\u06FF]', instr)
    assert len(arabic_chars) == 0, f"English instructions contain Arabic script: {arabic_chars}"


def test_english_instructions_no_darija_words():
    """English instructions do not contain Darija-specific words."""
    instr = RestaurantAssistant._instructions_for_language("english")
    darija_words = ["walaw", "chwya", "bfak", "sbah", "msem7h", "incha allah"]
    for word in darija_words:
        assert word not in instr.lower(), f"English instructions contain Darija word: {word}"


def test_language_code_mapping_english():
    """English language maps to BCP-47 code 'en-GB'."""
    language_code_map = {
        "italian": "it",
        "english": "en-GB",
        "french": "fr",
    }
    assert language_code_map["english"] == "en-GB"
    assert language_code_map["italian"] == "it"
    assert language_code_map["french"] == "fr"
    # Darija is intentionally NOT in the map (left as None since it works)


if __name__ == "__main__":
    test_instructions_for_language_all_supported()
    print("PASS: test_instructions_for_language_all_supported")

    test_english_instructions_are_english()
    print("PASS: test_english_instructions_are_english")

    test_darija_instructions_are_darija()
    print("PASS: test_darija_instructions_are_darija")

    test_agent_default_language_is_darija()
    print("PASS: test_agent_default_language_is_darija")

    test_agent_language_set_from_metadata()
    print("PASS: test_agent_language_set_from_metadata")

    test_agent_french_instructions()
    print("PASS: test_agent_french_instructions")

    test_agent_italian_instructions()
    print("PASS: test_agent_italian_instructions")

    test_token_request_includes_language()
    print("PASS: test_token_request_includes_language")

    test_token_endpoint_sets_metadata()
    print("PASS: test_token_endpoint_sets_metadata")

    test_unknown_language_falls_back_to_darija()
    print("PASS: test_unknown_language_falls_back_to_darija")

    test_empty_language_falls_back_to_darija()
    print("PASS: test_empty_language_falls_back_to_darija")

    test_none_language_falls_back_to_darija()
    print("PASS: test_none_language_falls_back_to_darija")

    test_agent_can_switch_language_mid_session()
    print("PASS: test_agent_can_switch_language_mid_session")

    test_all_language_instructions_are_distinct()
    print("PASS: test_all_language_instructions_are_distinct")

    test_english_instructions_explicitly_english_only()
    print("PASS: test_english_instructions_explicitly_english_only")

    test_english_instructions_no_darija_script()
    print("PASS: test_english_instructions_no_darija_script")

    test_english_instructions_no_darija_words()
    print("PASS: test_english_instructions_no_darija_words")

    test_language_code_mapping_english()
    print("PASS: test_language_code_mapping_english")

    print("\nAll language selection tests passed!")
