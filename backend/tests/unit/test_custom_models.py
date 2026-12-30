from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from pydantic import ValidationError as SchemaError
from sqlalchemy.exc import IntegrityError

from app.agents.agent_loop import AgentLoop
from app.agents.events import TurnRecorder
from app.agents.providers import catalog, custom_models
from app.agents.tools.base import ToolContext
from app.agents.tools.factory import build_registry
from app.core.exceptions import ConflictError, ValidationError
from app.schemas.settings import CustomModelIn
from tests.unit.test_orchestrator import FakeLLM, FakeRetrieval


def entry(model_id, *parameters):
    return {"id": model_id, "name": model_id.upper(), "supported_parameters": list(parameters)}


CATALOG = catalog.parse_openrouter_catalog(
    {
        "data": [
            entry("qwen/a", "tools"),
            entry("qwen/b", "tools"),
            entry("acme/closed", "reasoning")
            | {"context_length": 9, "reasoning": {"default_enabled": False}},
        ]
    }
)


def row(model_id, supports_tools=True):
    return SimpleNamespace(
        model_id=model_id,
        display_name="Mine",
        context_length=9,
        supports_tools=supports_tools,
        supports_reasoning=True,
        free=False,
    )


@pytest.fixture
def openrouter(monkeypatch):
    state = SimpleNamespace(key="k", rows=[])

    async def provider(_):
        return SimpleNamespace(id="openrouter", api_key=state.key, default_model="qwen/a")

    async def rows():
        return state.rows

    async def fetched():
        return CATALOG

    async def full():
        return CATALOG.models

    monkeypatch.setattr(catalog, "get_provider", provider)
    monkeypatch.setattr(catalog, "custom_models", rows)
    monkeypatch.setattr(catalog, "_openrouter_catalog", fetched)
    monkeypatch.setattr(custom_models, "get_provider", provider)
    monkeypatch.setattr(custom_models, "full_openrouter_catalog", full)
    return state


async def test_custom_models_come_first_without_duplicates(openrouter):
    openrouter.rows = [row("acme/closed"), row("qwen/b")]

    models = await catalog.list_openrouter_models()

    assert [(m.id, m.custom) for m in models] == [
        ("acme/closed", True),
        ("qwen/b", True),
        ("qwen/a", False),
    ]
    assert (models[0].name, models[0].display_name) == ("ACME/CLOSED", "Mine")
    assert CATALOG.reasoning_opt_in == {"acme/closed"}


async def test_resolve_accepts_custom_models(openrouter):
    with pytest.raises(ValidationError, match="not available"):
        await catalog.resolve("openrouter", "acme/closed")

    openrouter.rows = [row("acme/closed", supports_tools=False)]

    assert await catalog.resolve("openrouter", "acme/closed") == ("openrouter", "acme/closed")
    assert await catalog.context_window("openrouter", "acme/closed") == 9
    assert not await catalog.supports_tools("openrouter", "acme/closed")
    assert await catalog.supports_tools("openrouter", "qwen/a")


async def test_add_requires_a_key_and_a_known_model(openrouter):
    openrouter.key = ""
    with pytest.raises(ValidationError, match="API key first"):
        await custom_models.add_custom_model(None, "acme/closed", None)

    openrouter.key = "k"
    with pytest.raises(ValidationError, match="not found on OpenRouter"):
        await custom_models.add_custom_model(None, "acme/nope", None)


async def test_adding_twice_is_a_conflict(openrouter, monkeypatch):
    class Repository:
        def __init__(self, _):
            pass

        async def add(self, **fields):
            raise IntegrityError("insert", {}, Exception("unique"))

    monkeypatch.setattr(custom_models, "CustomModelRepository", Repository)

    with pytest.raises(ConflictError):
        await custom_models.add_custom_model(None, "acme/closed", None)


@pytest.mark.parametrize("model_id", ["plain", "a/b/c", "a/b c", "a/" + "b" * 200])
def test_model_id_format(model_id):
    with pytest.raises(SchemaError):
        CustomModelIn(provider="openrouter", model_id=model_id)


def test_blank_display_name_is_none():
    body = CustomModelIn(provider="openrouter", model_id=" a/b:free ", display_name="  ")

    assert (body.model_id, body.display_name) == ("a/b:free", None)


async def test_model_without_tools_searches_first_and_binds_nothing():
    seen, events = [], []

    class NoTools(FakeLLM):
        def bind_tools(self, _):
            raise AssertionError("tools must not be bound")

        async def astream(self, messages):
            seen.append(messages)
            async for chunk in super().astream(messages):
                yield chunk

    llm = NoTools(AIMessage("15 minutes [1]."))
    turn = TurnRecorder(lambda event, data: events.append(event))
    ctx = ToolContext()

    result = await AgentLoop(llm, build_registry(llm, FakeRetrieval(), None)).run(
        [SystemMessage("s"), HumanMessage("How long?")], ctx, turn=turn, use_tools=False
    )

    assert events == ["tool_start", "tool_end", "answer"]
    assert [r.info.tool for r in result.tool_runs] == ["search_documentation"]
    assert [m.type for m in seen[0]] == ["system", "human"]
    assert "Tokens expire" in seen[0][-1].text and "How long?" in seen[0][-1].text
    assert (result.iterations, len(ctx.sources)) == (1, 1)
    assert result.breakdown.tool_results
