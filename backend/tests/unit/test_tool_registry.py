from uuid import uuid4

import pytest

from app.agents.tools.base import ToolContext
from app.agents.tools.factory import build_registry
from app.core.exceptions import ValidationError


class FakeRetrieval:
    def __init__(self):
        self.calls = []

    async def search(self, query, filters=None):
        self.filters = filters
        self.calls.append(filters)
        return []


@pytest.fixture
def retrieval():
    return FakeRetrieval()


@pytest.fixture
def registry(retrieval):
    return build_registry(None, retrieval, None)


def test_definitions_expose_the_built_in_tools(registry):
    assert [d["function"]["name"] for d in registry.definitions()] == [
        "search_documentation",
        "search_repository",
        "summarize_document",
        "analyze_code",
        "search_conversation",
        "create_artifact",
        "update_artifact",
        "get_artifact",
    ]


@pytest.mark.parametrize(
    "name,args",
    [
        ("run_shell", {}),
        ("search_documentation", {}),
        ("search_documentation", {"query": "x", "path": "/etc/passwd"}),
        ("search_repository", {"query": "x", "repository_id": "nope"}),
        ("analyze_code", {"code": "", "question": "why"}),
    ],
)
async def test_bad_calls_are_rejected(registry, name, args):
    with pytest.raises(ValidationError):
        await registry.execute(name, args, ToolContext())


async def test_request_scope_is_the_default_filter(registry, retrieval):
    document_id = uuid4()
    await registry.execute(
        "search_documentation", {"query": "x"}, ToolContext(document_id=document_id)
    )
    assert retrieval.filters.document_id == document_id


async def test_model_cannot_leave_the_request_scope(registry, retrieval):
    scoped, other = uuid4(), uuid4()

    await registry.execute(
        "search_documentation",
        {"query": "x", "document_id": str(other)},
        ToolContext(document_id=scoped),
    )
    assert (retrieval.filters.document_id, retrieval.filters.repository_id) == (scoped, None)

    await registry.execute(
        "search_documentation",
        {"query": "x", "document_id": str(other)},
        ToolContext(repository_id=scoped),
    )
    assert (retrieval.filters.document_id, retrieval.filters.repository_id) == (None, scoped)

    args = {"query": "x", "repository_id": str(other)}
    await registry.execute("search_repository", args, ToolContext(repository_id=scoped))
    assert retrieval.filters.repository_id == scoped
    await registry.execute("search_repository", args, ToolContext(document_id=scoped))
    assert retrieval.filters.document_id == scoped

    for ctx in (ToolContext(document_id=scoped), ToolContext(repository_id=scoped)):
        with pytest.raises(ValidationError, match="outside the scope"):
            await registry.execute("summarize_document", {"document_id": str(other)}, ctx)


async def test_model_may_narrow_without_a_request_scope(registry, retrieval):
    document_id = uuid4()
    args = {"query": "x", "document_id": str(document_id)}
    await registry.execute("search_documentation", args, ToolContext())
    assert retrieval.calls[0].document_id == document_id


async def test_model_filters_that_match_nothing_are_retried_without(registry, retrieval):
    outcome = await registry.execute(
        "search_documentation", {"query": "x", "source_type": "text"}, ToolContext()
    )
    assert [f.source_type for f in retrieval.calls] == ["text", None]
    assert outcome.content_for_llm.startswith("Nothing matched the requested filters")


async def test_request_scope_survives_the_retry(registry, retrieval):
    scope = uuid4()
    args = {"query": "x", "source_type": "pdf"}
    await registry.execute("search_documentation", args, ToolContext(document_id=scope))
    assert [(f.document_id, f.source_type) for f in retrieval.calls] == [
        (scope, "pdf"),
        (scope, None),
    ]


def test_source_type_is_an_enum_and_rejects_all(registry):
    schema = registry.definitions()[0]["function"]["parameters"]["properties"]["source_type"]
    assert schema["anyOf"][0]["enum"] == ["pdf", "markdown", "text", "code", "github"]
