import re

from langchain_text_splitters import Language, RecursiveCharacterTextSplitter

from app.ingestion.chunkers.base import split_with_lines, splitter_options
from app.ingestion.parsers.registry import extension_of

LANGUAGES = {
    ".py": Language.PYTHON,
    ".js": Language.JS,
    ".jsx": Language.JS,
    ".ts": Language.TS,
    ".tsx": Language.TS,
    ".go": Language.GO,
    ".java": Language.JAVA,
    ".rs": Language.RUST,
    ".rb": Language.RUBY,
    ".php": Language.PHP,
    ".cs": Language.CSHARP,
    ".c": Language.C,
    ".h": Language.CPP,
    ".cpp": Language.CPP,
    ".kt": Language.KOTLIN,
    ".swift": Language.SWIFT,
    ".scala": Language.SCALA,
}
MODIFIERS = (
    r"^\s*(?:(?:export|default|public|private|protected|static|final|abstract|async|pub)\s+)*"
)
DEFINITIONS = {
    "class": re.compile(MODIFIERS + r"(?:class|interface|struct|enum|trait)\s", re.MULTILINE),
    "function": re.compile(MODIFIERS + r"(?:def|function|func|fn|fun)\s", re.MULTILINE),
}


def _chunk_type(content: str) -> str:
    matches = [(m.start(), name) for name, p in DEFINITIONS.items() if (m := p.search(content))]
    return min(matches)[1] if matches else "code"


def chunk_code(text: str, path: str) -> list[tuple[str, str, int, int]]:
    language = LANGUAGES.get(extension_of(path))
    splitter = (
        RecursiveCharacterTextSplitter.from_language(language, **splitter_options())
        if language
        else RecursiveCharacterTextSplitter(**splitter_options())
    )
    return [(_chunk_type(piece[0]), *piece) for piece in split_with_lines(splitter, text)]
