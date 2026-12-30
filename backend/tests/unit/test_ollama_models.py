import json
from types import SimpleNamespace

import pytest
from pydantic import ValidationError as SchemaError

from app.agents.providers import catalog, custom_models, ollama
from app.core.config import settings
from app.core.exceptions import ConflictError, UpstreamError, ValidationError
from app.schemas.models import ModelInfo
from app.schemas.settings import CustomModelIn
from tests.unit.test_custom_models import row


@pytest.fixture
def server(monkeypatch):
    state = SimpleNamespace(
        running=True,
        capabilities=["completion", "tools", "thinking"],
        library={"new:1b": (4920738944, {"model_type": "8.0B", "file_type": "Q4_K_M"})},
        started=[],
    )

    async def request(method, path, **kwargs):
        if not state.running:
            raise UpstreamError(ollama.NOT_RUNNING)
        if path == "/api/tags":
            return {"models": [{"name": "here:1b", "size": 100}]}
        return {
            "capabilities": state.capabilities,
            "details": {"parameter_size": "30.5B"},
            "model_info": {"general.architecture": "q", "q.context_length": 40960},
        }

    async def library(name):
        return state.library.get(name)

    class Repository:
        def __init__(self, _):
            pass

        async def add(self, **fields):
            return SimpleNamespace(id=1, **fields)

    monkeypatch.setattr(ollama, "_request", request)
    monkeypatch.setattr(ollama, "_library", library)
    monkeypatch.setattr(ollama, "start_pull", lambda *args: state.started.append(args))
    monkeypatch.setattr(custom_models, "CustomModelRepository", Repository)
    monkeypatch.setattr(settings, "host_memory_gb", 36.0)
    return state


class Session:
    async def commit(self):
        pass


def add(model_id, download=False):
    return custom_models.add_custom_model(Session(), model_id, None, "ollama", download)


async def test_inspect(server):
    here = await ollama.inspect("here:1b")
    assert (here.installed, here.size_bytes, here.parameters) == (True, 100, "30.5B")
    assert here.context_length == min(40960, settings.ollama_context_length)

    new = await ollama.inspect("new:1b")
    assert (new.installed, new.available, new.quantization) == (False, True, "Q4_K_M")
    assert new.capabilities is None
    assert new.fit_reason == "Needs about 5.5 GB of your 36 GB memory."

    assert not (await ollama.inspect("nope:1b")).available


@pytest.mark.parametrize(
    ("memory", "fit"), [(36, "good"), (7, "tight"), (6, "too_large"), (0, "unknown")]
)
def test_device_fit(monkeypatch, memory, fit):
    monkeypatch.setattr(settings, "host_memory_gb", memory)

    assert ollama.device_fit(4920738944)[0] == fit


async def test_installed_model_is_ready(server):
    model = await add("here:1b")

    assert model.supports_tools and model.supports_reasoning and model.free
    assert not hasattr(model, "status") and server.started == []


async def test_missing_model_is_downloaded_only_on_request(server):
    with pytest.raises(ConflictError, match="not installed"):
        await add("new:1b")
    assert server.started == []

    model = await add("new:1b", download=True)

    assert (model.status, model.size_bytes) == ("pulling", 4920738944)
    assert server.started == [(1, "new:1b")]

    with pytest.raises(ValidationError, match="not found in the Ollama library"):
        await add("nope:1b", download=True)


async def test_embedding_model_and_stopped_ollama_are_rejected(server):
    server.capabilities = ["embedding"]
    with pytest.raises(ValidationError, match="embedding model"):
        await add("here:1b")
    server.library["nomic-embed-text:latest"] = (1, {"model_family": "nomic-bert"})
    with pytest.raises(ValidationError, match="embedding model"):
        await add("nomic-embed-text:latest", download=True)

    server.running = False
    with pytest.raises(ValidationError, match="not running"):
        await add("here:1b")


def test_name_format():
    assert CustomModelIn(provider="ollama", model_id="llama3.2").model_id == "llama3.2:latest"
    for bad in ("Llama:8b", "a/b/c", "a b", "../x"):
        with pytest.raises(SchemaError):
            CustomModelIn(provider="ollama", model_id=bad)


async def percentages(*events):
    async def lines():
        for event in events:
            yield json.dumps(event)

    return [p async for p in ollama.parse_pull(lines())]


async def test_pull_progress():
    def layer(digest, completed, total):
        return {"digest": digest, "completed": completed, "total": total}

    assert await percentages(
        {"status": "pulling manifest"},
        layer("a", 50, 100),
        layer("a", 100, 100),
        layer("b", 0, 100),  # a new layer never moves the bar back
        layer("b", 100, 100),
        {"status": "success"},
    ) == [50, 99, 100]

    with pytest.raises(UpstreamError, match="not found in the Ollama library"):
        await percentages({"error": "pull model manifest: file does not exist"})
    with pytest.raises(UpstreamError, match="interrupted"):
        await percentages({"status": "pulling manifest"})


def test_only_ready_installed_custom_models_are_listed_first():
    installed = [ModelInfo(id=n, name=n, free=True) for n in ("a:1b", "b:1b")]
    custom = [
        row("b:1b", provider="ollama"),
        row("c:1b", provider="ollama", status="pulling"),
        row("gone:1b", provider="ollama"),
        row("a:1b"),  # an OpenRouter row never leaks into Ollama
    ]

    merged = catalog.merge_ollama(custom, installed)

    assert [(m.id, m.custom) for m in merged] == [("b:1b", True), ("a:1b", False)]
