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
    if response.status_code in (403, 429):
        raise UpstreamError("GitHub rate limit reached; set GITHUB_TOKEN or try again later")
    if not response.is_success:
        raise UpstreamError(f"GitHub returned {response.status_code}")


REF = re.compile(r"[0-9a-f]{40} refs/heads/([^\s\x00]+)")
HEAD_SYMREF = re.compile(r"symref=HEAD:refs/heads/([^\s\x00]+)")


async def list_branches(repo: GithubRepo) -> tuple[str | None, set[str]]:
    # git's ref advertisement is not subject to the REST API rate limit
    url = f"{repo.url}.git/info/refs?service=git-upload-pack"
    try:
        async with httpx.AsyncClient(
            headers={"User-Agent": "engram"}, timeout=HTTP_TIMEOUT_SECONDS, follow_redirects=True
        ) as client:
            response = await client.get(url)
    except httpx.HTTPError as exc:
        raise UpstreamError("Could not reach GitHub") from exc
    if response.status_code in (401, 404):
        raise NotFoundError("Repository not found or not public")
    if not response.is_success:
        raise UpstreamError(f"GitHub returned {response.status_code}")
    default = HEAD_SYMREF.search(response.text)
    return (default[1] if default else None), set(REF.findall(response.text))


async def resolve_default_branch(repo: GithubRepo) -> str:
    default, _ = await list_branches(repo)
    if not default:
        raise ValidationError(f"{repo.owner}/{repo.name} has no default branch (is it empty?)")
    return default


def prefixes(tree: str) -> list[str]:
    """Possible branch names in a /tree/<...> path, longest first."""
    parts = tree.split("/")
    # ponytail: branch names deeper than 10 segments are not looked up
    return ["/".join(parts[:end]) for end in range(min(len(parts), 10), 0, -1)]


async def find_branch(repo: GithubRepo, candidates: list[str]) -> str:
    _, branches = await list_branches(repo)
    for branch in candidates:
        if branch in branches:
            return branch
    raise ValidationError(f"Branch not found in {repo.owner}/{repo.name}, or it is not accessible")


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


def extract_files(archive: bytes, subdir: str | None = None) -> tuple[list[tuple[str, str]], int]:
    """Read indexable files from a GitHub tarball in memory; nothing is written to disk.

    Returns the files and how many were eligible, which is larger when the cap cut some off.
    """
    allowed = set(settings.allowed_extensions) - {".pdf"}
    files: list[tuple[str, str]] = []
    skipped = 0
    try:
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
            for member in tar:
                path = PurePosixPath(member.name)
                if not member.isfile() or path.is_absolute() or ".." in path.parts:
                    continue
                parts = path.parts[1:]  # drop the "<repo>-<ref>/" root
                if not parts or SKIPPED_DIRS.intersection(parts[:-1]):
                    continue
                if subdir and not "/".join(parts).startswith(f"{subdir}/"):
                    continue
                if path.suffix.lower() not in allowed:
                    continue
                if member.size > settings.github_max_file_kb * 1024:
                    continue
                if len(files) >= settings.github_max_files:
                    skipped += 1
                    continue
                data = tar.extractfile(member).read()
                if b"\x00" in data:
                    continue
                files.append(("/".join(parts), data.decode("utf-8", errors="replace")))
    except tarfile.TarError as exc:
        raise UpstreamError("Invalid repository archive") from exc
    return files, len(files) + skipped


async def fetch_repository(
    url: str, branch: str, subdir: str | None = None
) -> tuple[list[tuple[str, str]], int]:
    archive = await _download(parse_github_url(url), validate_branch(branch))
    return await asyncio.to_thread(extract_files, archive, subdir)
