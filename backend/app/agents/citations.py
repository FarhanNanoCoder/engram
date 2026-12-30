import re

_CODE = re.compile(r"(```.*?```|`[^`\n]*`)", re.DOTALL)
# " [1]" or " [1, 2]", but not a markdown link label
_MARKER = re.compile(r"[ \t]*\[(\d+(?:\s*,\s*\d+)*)\](?!\()")


def strip_dangling_citations(answer: str, source_count: int) -> str:
    def keep_known(match: re.Match) -> str:
        numbers = [int(n) for n in match[1].split(",")]
        known = [n for n in numbers if 1 <= n <= source_count]
        if known == numbers:
            return match[0]
        prefix = match[0][: match[0].index("[")]
        return f"{prefix}[{', '.join(map(str, known))}]" if known else ""

    # odd parts are code, where [0] is an index rather than a citation
    parts = _CODE.split(answer)
    parts[::2] = [_MARKER.sub(keep_known, part) for part in parts[::2]]
    return "".join(parts)
