import argparse
import asyncio
import json
import sys
from pathlib import Path

from app.retrieval.service import get_retrieval_service
from tests.evaluation.metrics import mrr, precision_at_k, recall_at_k

DATASET = Path(__file__).with_name("dataset.json")


async def evaluate(k: int) -> list[tuple[str, float, float, float]]:
    service = get_retrieval_service()
    rows = []
    for case in json.loads(DATASET.read_text()):
        results = await service.search(case["question"], top_k=k)
        names = [r.document_name for r in results]
        relevant = set(case["expected_documents"])
        rows.append(
            (
                case["question"],
                precision_at_k(names, relevant, k),
                recall_at_k(names, relevant, k),
                mrr(names, relevant),
            )
        )
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="Retrieval evaluation against the fixture corpus")
    parser.add_argument("-k", type=int, default=5)
    parser.add_argument("--min-precision", type=float, default=0.2)
    parser.add_argument("--min-recall", type=float, default=0.8)
    parser.add_argument("--min-mrr", type=float, default=0.7)
    args = parser.parse_args()

    rows = asyncio.run(evaluate(args.k))
    averages = [sum(row[i] for row in rows) / len(rows) for i in (1, 2, 3)]

    print(f"{'question':<62}{'P@' + str(args.k):>8}{'R@' + str(args.k):>8}{'MRR':>8}")
    for question, *scores in [*rows, ("AVERAGE", *averages)]:
        print(f"{question[:60]:<62}" + "".join(f"{score:>8.2f}" for score in scores))

    floors = (args.min_precision, args.min_recall, args.min_mrr)
    if any(value < floor for value, floor in zip(averages, floors, strict=True)):
        sys.exit("Retrieval quality is below the configured floor")


if __name__ == "__main__":
    main()
