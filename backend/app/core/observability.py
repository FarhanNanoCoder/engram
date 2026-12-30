from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from time import perf_counter


@dataclass
class Timer:
    ms: float = 0.0


@contextmanager
def timer() -> Iterator[Timer]:
    result = Timer()
    start = perf_counter()
    try:
        yield result
    finally:
        result.ms = (perf_counter() - start) * 1000
