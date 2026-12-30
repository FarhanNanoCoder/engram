from functools import lru_cache

import tiktoken


@lru_cache
def get_encoding():
    return tiktoken.get_encoding("cl100k_base")


def count_tokens(text: str) -> int:
    return len(get_encoding().encode(text, disallowed_special=()))
