import os
import sys
import time
from pathlib import Path

import httpx

API_URL = os.environ.get("ENGRAM_API_URL", "http://localhost:8000/api/v1").rstrip("/")
FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "docs"
POLL_SECONDS = 2
TIMEOUT_SECONDS = 300


def main() -> None:
    with httpx.Client(base_url=API_URL, timeout=60) as client:
        pending = set()
        for path in sorted(p for p in FIXTURES.iterdir() if p.is_file()):
            response = client.post("/documents", files={"file": (path.name, path.read_bytes())})
            response.raise_for_status()
            pending.add(response.json()["document"]["id"])

        deadline = time.monotonic() + TIMEOUT_SECONDS
        finished = []
        while pending and time.monotonic() < deadline:
            for document in client.get("/documents").raise_for_status().json():
                if document["id"] in pending and document["status"] in {"COMPLETED", "FAILED"}:
                    pending.remove(document["id"])
                    finished.append(document)
            if pending:
                time.sleep(POLL_SECONDS)

    for document in finished:
        detail = document["error_message"] or f"{document['chunk_count']} chunks"
        print(f"{document['status']:<10}{document['name']:<32}{detail}")
    if pending:
        sys.exit(f"Timed out waiting for {len(pending)} documents")
    if any(d["status"] == "FAILED" for d in finished):
        sys.exit(1)


if __name__ == "__main__":
    main()
