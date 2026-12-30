import re

_CODE = re.compile(r"(```.*?```|`[^`\n]*`)", re.DOTALL)
# "[1]", "[1, 2]" or a run like "[1][2]"; not an index such as items[0], not a markdown link label
_MARKERS = re.compile(r"([ \t]*)(?<![\w\])])((?:\[\d+(?:\s*,\s*\d+)*\](?!\())+)")
_MARKER = re.compile(r"\[([^\]]+)\]")


def strip_dangling_citations(answer: str, source_count: int) -> str:
    def keep_known(match: re.Match) -> str:
        numbers = [int(n) for n in match[1].split(",")]
        known = [n for n in numbers if 1 <= n <= source_count]
        if known == numbers:
            return match[0]
        return f"[{', '.join(map(str, known))}]" if known else ""

    def keep_run(match: re.Match) -> str:
        markers = _MARKER.sub(keep_known, match[2])
        return match[1] + markers if markers else ""

    # odd parts are code, where [0] is an index rather than a citation
    parts = _CODE.split(answer)
    parts[::2] = [_MARKERS.sub(keep_run, part) for part in parts[::2]]
    return "".join(parts)
