import pytest
from pydantic import SecretStr

from app.agents.providers import catalog, credentials
from app.agents.think import strip_think
from app.core.config import settings
from app.core.exceptions import UpstreamError, ValidationError


async def test_context_window_is_unknown_when_the_catalog_fails(monkeypatch):
    async def fail():
        raise UpstreamError("Could not load the OpenRouter model list")

    async def no_custom():
        return []

    monkeypatch.setattr(catalog, "list_openrouter_models", fail)
    monkeypatch.setattr(catalog, "custom_models", no_custom)
    assert await catalog.context_window("openrouter", "qwen/x") is None


def entry(model_id, name, tools=True, price="0.1"):
    return {
        "id": model_id,
        "name": name,
        "context_length": 1000,
        "supported_parameters": ["tools"] if tools else ["temperature"],
        "pricing": {"prompt": price, "completion": price},
    }


OPENROUTER = {
    "data": [
        entry("qwen/paid", "B paid"),
        entry("meta-llama/zero", "Z zero price", price="0"),
        entry("deepseek/x:free", "A suffix"),
        entry("google/gemma-3", "Gemma"),
        entry("google/gemini-pro", "Gemini"),
        entry("openai/gpt-oss-20b", "OSS"),
        entry("openai/gpt-4o", "GPT"),
        entry("anthropic/claude", "Claude"),
        entry("qwen/no-tools", "No tools", tools=False),
    ]
}


def test_openrouter_filter_sort_and_free_flag():
    models = catalog.parse_openrouter_catalog(OPENROUTER).open_weight

    assert [(m.id, m.free) for m in models] == [
        ("deepseek/x:free", True),
        ("meta-llama/zero", True),
        ("qwen/paid", False),
        ("google/gemma-3", False),
        ("openai/gpt-oss-20b", False),
    ]


def test_ollama_excludes_embedding_models():
    tags = {"models": [{"name": "qwen3:30b-a3b"}, {"name": "qwen3-embedding:0.6b"}]}

    assert [m.id for m in catalog.parse_ollama_models(tags)] == ["qwen3:30b-a3b"]


@pytest.fixture
def local_models(monkeypatch):
    async def fake():
        return catalog.parse_ollama_models({"models": [{"name": "qwen3:30b-a3b"}]})

    async def nothing_stored():
        return None

    monkeypatch.setattr(catalog, "list_ollama_models", fake)
    monkeypatch.setattr(credentials, "_stored_credential", nothing_stored)
    monkeypatch.setattr(settings, "llm_provider", "ollama")
    monkeypatch.setattr(settings, "ollama_chat_model", "qwen3:30b-a3b")
    monkeypatch.setattr(settings, "openrouter_api_key", SecretStr(""))


async def test_resolve_defaults(local_models):
    assert await catalog.resolve(None, None) == ("ollama", "qwen3:30b-a3b")


@pytest.mark.parametrize(
    "provider,model,message",
    [
        ("nope", None, "Unknown provider"),
        ("ollama", "missing", "not available"),
        ("openrouter", None, "No OpenRouter API key configured"),
    ],
)
async def test_resolve_rejects(local_models, provider, model, message):
    with pytest.raises(ValidationError, match=message):
        await catalog.resolve(provider, model)


async def test_resolve_reports_unreachable_ollama(local_models, monkeypatch):
    async def down():
        raise UpstreamError("Ollama is unreachable")

    monkeypatch.setattr(catalog, "list_ollama_models", down)

    with pytest.raises(ValidationError, match="unreachable"):
        await catalog.resolve("ollama", None)


@pytest.mark.parametrize(
    "raw,clean",
    [
        ("<think>a\nb</think>\n\nAnswer", "Answer"),
        ("reasoning</think>Answer", "Answer"),
        ("<think>cut off mid-thought", ""),
        ("Plain answer", "Plain answer"),
    ],
)
def test_strip_think(raw, clean):
    assert strip_think(raw) == clean
