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
