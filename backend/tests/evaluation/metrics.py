"""Ranking metrics over retrieved document names, one entry per retrieved chunk in rank order."""


def precision_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    return sum(name in relevant for name in retrieved[:k]) / k if k else 0.0


def recall_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    return len(relevant.intersection(retrieved[:k])) / len(relevant) if relevant else 0.0


def mrr(retrieved: list[str], relevant: set[str]) -> float:
    return next((1 / rank for rank, name in enumerate(retrieved, 1) if name in relevant), 0.0)
