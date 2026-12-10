"""Project only public exhibit aggregates from the eight pinned roster files."""
import argparse
import gzip
import json
from collections import defaultdict
from pathlib import Path
from statistics import fmean

CHECKPOINTS = (3, 5, 8, 10)
POSITIONS = set(range(1, 11))
THREATS = {"none", "stochastic", "markov", "adaptive", "onlineadaptive"}
ROOT = Path(__file__).resolve().parents[1]


def roster_cells(prepared, expected_conditions):
    cells = defaultdict(dict)
    for record in prepared["records"].values():
        dimensions = record["dimensions"]
        outcome = record["outcome"]
        context = prepared["members"][record["memberId"]]["context"]
        position = int(dimensions["experiment"])
        assert dimensions["allocator"] == context["allocator"]
        assert outcome["source_record"]["frame_count"] == 4000 + 2000 * (position - 1)
        key = (context["allocator"], context["base_capacity"], context["scale"],
               dimensions["threat"], position)
        model = dimensions["model"]
        assert model not in cells[key]
        cells[key][model] = outcome["reward"]

    coverage = prepared.get("coverage") or prepared["pipeline"]["coverage"]
    assert coverage["complete"] and coverage["observedOutcomes"] == coverage["expectedOutcomes"]
    assert coverage["observedOutcomes"] == len(prepared["records"]) and len(cells) == expected_conditions
    assert prepared["definition"]["runCount"] == 10
    contexts = {key[:3] for key in cells}
    assert set(cells) == {(*context, threat, position) for context in contexts
                          for threat in THREATS for position in POSITIONS}
    roster = set(next(iter(cells.values())))
    assert all(set(scores) == roster and scores["Oracle"] > 0 for scores in cells.values())

    return cells, roster - {"Oracle"}


def checkpoint_leaders(prepared, family):
    cells, learners = roster_cells(prepared, family["conditions"])
    leaders = {}
    for checkpoint in CHECKPOINTS:
        selected = [scores for key, scores in cells.items() if key[-1] <= checkpoint]
        ranks = {model: fmean(100 * row[model] / row["Oracle"] for row in selected)
                 for model in learners}
        winner = min(ranks, key=lambda model: (-ranks[model], model))
        leaders[str(checkpoint)] = {"model": winner, "percent": ranks[winner],
                                    "conditions": len(selected)}
    assert leaders["10"]["model"] == family["model"]
    assert abs(leaders["10"]["percent"] - family["percent"]) < 1e-10
    return {"pipeline": family["pipeline"], "leaders": leaders}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rosters", type=Path, help="Directory with the exact pinned P<id>.json.gz files")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    families = json.loads((ROOT / "data/poster-evidence.json").read_text())["families"]
    aggregates = []
    for family in families:
        with gzip.open(args.rosters / f'P{family["pipeline"]}.json.gz', "rt") as source:
            aggregates.append(checkpoint_leaders(json.load(source), family))
    payload = {"schema": "quantum-research-family-checkpoints/v1", "families": aggregates}
    args.output.write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
