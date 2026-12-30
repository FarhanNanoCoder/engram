import re
from collections.abc import Iterable
from uuid import UUID

from app.db.models import McpServer

MAX_NAME_LENGTH = 64
INVALID = re.compile(r"[^a-zA-Z0-9_-]")


def exposed_names(servers: Iterable[McpServer]) -> dict[tuple[UUID, str], str]:
    """LLM-facing name of every cached tool. Pass all servers so names do not depend on state."""
    names: dict[tuple[UUID, str], str] = {}
    taken: set[str] = set()
    for server in servers:
        slug = INVALID.sub("_", server.name.lower()).strip("_") or "server"
        for tool in server.tools:
            base = f"mcp_{slug}_{INVALID.sub('_', tool['name'])}"[:MAX_NAME_LENGTH]
            name, number = base, 2
            while name in taken:
                suffix = f"_{number}"
                name, number = base[: MAX_NAME_LENGTH - len(suffix)] + suffix, number + 1
            taken.add(name)
            names[server.id, tool["name"]] = name
    return names
