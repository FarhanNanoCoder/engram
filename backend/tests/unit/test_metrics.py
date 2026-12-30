from tests.evaluation.metrics import mrr, precision_at_k, recall_at_k

RETRIEVED = ["x", "a", "a", "y"]


def test_metrics():
    assert precision_at_k(RETRIEVED, {"a", "b"}, 4) == 0.5
    assert recall_at_k(RETRIEVED, {"a", "b"}, 4) == 0.5
    assert mrr(RETRIEVED, {"a"}) == 0.5
    assert mrr(RETRIEVED, {"z"}) == 0.0
