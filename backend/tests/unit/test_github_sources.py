import io
import tarfile

import httpx
import pytest

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.ingestion import sources
from app.ingestion.sources import (
    GithubRepo,
    extract_files,
    find_branch,
    parse_github_url,
    prefixes,
)


@pytest.mark.parametrize(
    "url,branch",
    [
        ("https://github.com/acme/repo", None),
        ("https://github.com/acme/repo.git/", None),
        ("https://github.com/acme/repo/tree/feature/x", "feature/x"),
    ],
)
def test_accepts_repository_urls(url, branch):
    repo = parse_github_url(url)
    assert (repo.url, repo.branch) == ("https://github.com/acme/repo", branch)


@pytest.mark.parametrize(
    "url",
    [
        "http://github.com/acme/repo",
        "https://github.com.evil.com/acme/repo",
        "https://user@github.com/acme/repo",
        "https://github.com/acme",
        "https://github.com/acme/..",
        "https://github.com/acme/repo?x=1",
        "https://github.com/acme/repo/tree/../../x",
        "git@github.com:acme/repo.git",
    ],
)
def test_rejects_other_urls(url):
    with pytest.raises(ValidationError):
        parse_github_url(url)


def test_extraction_skips_unsafe_and_unwanted_entries():
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for name in ["r/ok.py", "r/../up.py", "/abs/x.py", "r/node_modules/a.js", "r/a.bin"]:
            info = tarfile.TarInfo(name)
            info.size = 1
            tar.addfile(info, io.BytesIO(b"x"))
        link = tarfile.TarInfo("r/link.py")
        link.type, link.linkname = tarfile.SYMTYPE, "/etc/passwd"
        tar.addfile(link)
    assert extract_files(buffer.getvalue()) == ([("ok.py", "x")], 1)


def _archive(*names):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for name in names:
            info = tarfile.TarInfo(name)
            info.size = 1
            tar.addfile(info, io.BytesIO(b"x"))
    return buffer.getvalue()


def test_path_filter_and_truncation_count(monkeypatch):
    archive = _archive("r/docs/a.md", "r/docs/b.md", "r/docsx/c.md", "r/d.md")
    monkeypatch.setattr(settings, "github_max_files", 1)
    assert extract_files(archive, "docs") == ([("docs/a.md", "x")], 2)


@pytest.fixture
def github(monkeypatch):
    def handler(request):
        branch = request.url.path.split("/branches/")[1]
        return httpx.Response(200 if branch == "main" else 404)

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(sources, "_client", lambda: httpx.AsyncClient(transport=transport))


async def test_longest_existing_prefix_is_the_branch(github):
    repo = GithubRepo("acme", "repo")
    assert prefixes("main/docs") == ["main/docs", "main"]
    assert await find_branch(repo, prefixes("main/docs")) == "main"
    with pytest.raises(ValidationError, match="Branch not found"):
        await find_branch(repo, ["nope"])
