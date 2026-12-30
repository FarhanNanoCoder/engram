import io
import tarfile

import pytest

from app.core.exceptions import ValidationError
from app.ingestion.sources import extract_files, parse_github_url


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
    assert extract_files(buffer.getvalue()) == [("ok.py", "x")]
