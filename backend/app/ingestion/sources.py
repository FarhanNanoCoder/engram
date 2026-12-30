import asyncio
import io
import re
import tarfile
from dataclasses import dataclass
from pathlib import PurePosixPath
from urllib.parse import quote

import httpx

from app.core.config import settings
from app.core.exceptions import NotFoundError, PayloadTooLargeError, UpstreamError, ValidationError

REPO_URL = re.compile(
    r"https://github\.com/(?P<owner>[A-Za-z0-9-]+)/(?P<repo>[A-Za-z0-9._-]+?)"
    r"(?:\.git)?(?:/tree/(?P<branch>[A-Za-z0-9._/-]+?))?/?"
)
BRANCH = re.compile(r"[A-Za-z0-9._/-]+")
SKIPPED_DIRS = {"node_modules", ".git", "dist", "build", "vendor", "__pycache__", ".venv", "venv"}
MAX_ARCHIVE_BYTES = 200 * 1024 * 1024
HTTP_TIMEOUT_SECONDS = 60


@dataclass(frozen=True)
class GithubRepo:
    owner: str
    name: str
    branch: str | None = None

    @property
    def url(self) -> str:
        return f"https://github.com/{self.owner}/{self.name}"


def validate_branch(branch: str) -> str:
    if not BRANCH.fullmatch(branch) or ".." in branch:
        raise ValidationError("Invalid branch name")
    return branch


def parse_github_url(url: str) -> GithubRepo:
    match = REPO_URL.fullmatch(url.strip())
    if not match or match["repo"] in {".", ".."}:
        raise ValidationError("Expected https://github.com/<owner>/<repo>[/tree/<branch>]")
    branch = match["branch"]
    return GithubRepo(match["owner"], match["repo"], validate_branch(branch) if branch else None)


def _client() -> httpx.AsyncClient:
    headers = {"User-Agent": "engram"}
    if settings.github_token and settings.github_token.get_secret_value():
        headers["Authorization"] = f"Bearer {settings.github_token.get_secret_value()}"
    return httpx.AsyncClient(headers=headers, timeout=HTTP_TIMEOUT_SECONDS, follow_redirects=True)


def _check_status(response: httpx.Response) -> None:
    if response.status_code == 404:
        raise NotFoundError("Repository or branch not found")
    if not response.is_success:
        raise UpstreamError(f"GitHub returned {response.status_code}")


async def resolve_default_branch(repo: GithubRepo) -> str:
    try:
        async with _client() as client:
            response = await client.get(f"https://api.github.com/repos/{repo.owner}/{repo.name}")
    except httpx.HTTPError as exc:
        raise UpstreamError("Could not reach GitHub") from exc
    _check_status(response)
    return response.json()["default_branch"]


async def _download(repo: GithubRepo, branch: str) -> bytes:
    url = f"https://codeload.github.com/{repo.owner}/{repo.name}/tar.gz/{quote(branch)}"
    archive = bytearray()
    try:
        async with _client() as client, client.stream("GET", url) as response:
            _check_status(response)
            async for part in response.aiter_bytes():
                archive.extend(part)
                if len(archive) > MAX_ARCHIVE_BYTES:
                    raise PayloadTooLargeError("Repository archive is too large")
    except httpx.HTTPError as exc:
        raise UpstreamError("Could not download repository") from exc
    return bytes(archive)


def extract_files(archive: bytes) -> list[tuple[str, str]]:
    """Read indexable files from a GitHub tarball in memory; nothing is written to disk."""
    allowed = set(settings.allowed_extensions) - {".pdf"}
    files: list[tuple[str, str]] = []
    try:
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
            for member in tar:
                path = PurePosixPath(member.name)
                if not member.isfile() or path.is_absolute() or ".." in path.parts:
                    continue
                parts = path.parts[1:]  # drop the "<repo>-<ref>/" root
                if not parts or SKIPPED_DIRS.intersection(parts[:-1]):
                    continue
                if path.suffix.lower() not in allowed:
                    continue
                if member.size > settings.github_max_file_kb * 1024:
                    continue
                data = tar.extractfile(member).read()
                if b"\x00" in data:
                    continue
                files.append(("/".join(parts), data.decode("utf-8", errors="replace")))
                if len(files) >= settings.github_max_files:
                    break
    except tarfile.TarError as exc:
        raise UpstreamError("Invalid repository archive") from exc
    return files


async def fetch_repository(url: str, branch: str) -> list[tuple[str, str]]:
    archive = await _download(parse_github_url(url), validate_branch(branch))
    return await asyncio.to_thread(extract_files, archive)
