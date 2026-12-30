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
