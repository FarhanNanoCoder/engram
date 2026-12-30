from uuid import uuid4

import pytest

from app.agents.tools.base import ToolContext
from app.agents.tools.factory import build_registry
from app.core.exceptions import ValidationError


class FakeRetrieval:
    async def search(self, query, filters=None):
        self.filters = filters
        return []


@pytest.fixture
def retrieval():
    return FakeRetrieval()


@pytest.fixture
def registry(retrieval):
    return build_registry(None, retrieval, None)


def test_definitions_expose_the_four_tools(registry):
    assert [d["function"]["name"] for d in registry.definitions()] == [
        "search_documentation",
        "search_repository",
        "summarize_document",
        "analyze_code",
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
    assert retrieval.filters.document_id == document_id
