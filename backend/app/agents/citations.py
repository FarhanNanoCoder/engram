import re

_CODE = re.compile(
    # fenced block, closed or running to the end
    r"^[ \t]*(?P<fence>`{3,}|~{3,}).*?(?:^[ \t]*(?P=fence)[`~]*[ \t]*$|\Z)"
    # indented block after a blank line
    # ponytail: also skips indented list paragraphs, a markdown parser would tell them apart
    r"|(?:\A|(?<=\n\n))(?:(?: {4}|\t)[^\n]*(?:\n|\Z))+"
    # inline code delimited by any number of backticks
    r"|(?<!`)(?P<ticks>`+)(?!`)(?:(?!\n[ \t]*\n).)+?(?<!`)(?P=ticks)(?!`)",
    re.DOTALL | re.MULTILINE,
)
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

    # code is left alone, [0] there is an index rather than a citation
    parts, end = [], 0
    for code in _CODE.finditer(answer):
        parts += [_MARKERS.sub(keep_run, answer[end : code.start()]), code[0]]
        end = code.end()
    parts.append(_MARKERS.sub(keep_run, answer[end:]))
    return "".join(parts)
