import re

_BLOCK = re.compile(r"<think>.*?</think>", re.DOTALL)


def strip_think(text: str) -> str:
    text = _BLOCK.sub("", text)
    # some chat templates swallow the opening tag, truncated replies lose the closing one
    if "</think>" in text:
        text = text.split("</think>", 1)[1]
    if text.lstrip().startswith("<think>"):
        return ""
    return text.strip()


OPEN, CLOSE = "<think>", "</think>"


class ThinkSplitter:
    """Splits a streamed reply into ("thinking" | "answer" | "reset", text) parts.

    "reset" means the opening tag was implicit: the answer so far was really thinking.
    """

    def __init__(self) -> None:
        self._buffer = ""
        self._thinking = False
        self._seen_close = False

    def feed(self, text: str) -> list[tuple[str, str]]:
        self._buffer += text
        parts = []
        while True:
            tags = [CLOSE] if self._thinking else [OPEN] if self._seen_close else [OPEN, CLOSE]
            found = [(at, tag) for tag in tags if (at := self._buffer.find(tag)) >= 0]
            if not found:
                break
            at, tag = min(found)
            self._emit(parts, self._buffer[:at])
            self._buffer = self._buffer[at + len(tag) :]
            if tag == CLOSE:
                if not self._thinking:
                    parts.append(("reset", ""))
                self._seen_close = True
            self._thinking = tag == OPEN
        # hold back what could be the start of a tag
        held = next(
            (
                size
                for size in range(min(len(self._buffer), len(CLOSE) - 1), 0, -1)
                if any(tag.startswith(self._buffer[-size:]) for tag in tags)
            ),
            0,
        )
        self._emit(parts, self._buffer[: len(self._buffer) - held])
        self._buffer = self._buffer[len(self._buffer) - held :]
        return parts

    def flush(self) -> list[tuple[str, str]]:
        parts: list[tuple[str, str]] = []
        self._emit(parts, self._buffer)
        self._buffer = ""
        return parts

    def _emit(self, parts: list[tuple[str, str]], text: str) -> None:
        if text:
            parts.append(("thinking" if self._thinking else "answer", text))
