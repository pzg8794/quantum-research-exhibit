"""Calculate cumulative M4 assignment scores from the pinned P165 and P170 rosters."""
import argparse
import gzip
import json
from collections import defaultdict
from pathlib import Path
from statistics import fmean
from build_family_checkpoints import ROOT, roster_cells


def score(cells, choice, threats):
    ratios, rates = [], []
    by_threat = defaultdict(list)
    for key, rewards in cells.items():
        threat, position = key[-2:]
        reward = rewards[choice[threat]]
        ratios.append(100 * reward / rewards["Oracle"])
        rate = reward / (4000 + 2000 * (position - 1))
        rates.append(rate)
        by_threat[threat].append(rate)
    means = [fmean(by_threat[threat]) for threat in threats]
    assert min(means) >= 0 and max(means) > 0
    return {"oracleGapReduction": fmean(ratios), "rewardPerFrame": fmean(rates),
            "threatJain": 100 * sum(means) ** 2 / (len(means) * sum(value ** 2 for value in means)),
            "choice": choice}


def classify(study, cells, threats):
    evaluated = [score(cells, row["choice"], threats) for row in study["evaluated"]]
    fixed = [row for row in evaluated if len(set(row["choice"].values())) == 1]
    tolerance = study["jointObjective"]["tolerancePp"]
    routing_leader = max(fixed, key=lambda row: (row["oracleGapReduction"], row["threatJain"]))
    target = {"oracleGapReduction": routing_leader["oracleGapReduction"],
              "threatJain": max(row["threatJain"] for row in fixed), "tolerancePp": tolerance}
    qualifying = [row for row in evaluated if row not in fixed and
                  all(row[metric] + tolerance >= target[metric]
                      for metric in ("oracleGapReduction", "threatJain"))]
    selection = max(qualifying, default=routing_leader,
                    key=lambda row: (row["threatJain"], row["oracleGapReduction"]))
    return {"pipeline": study["pipeline"], "conditions": len(cells), "jointObjective": target,
            "fixed": fixed, "qualifiedMixed": len(qualifying), "selection": selection,
            "evaluated": evaluated}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rosters", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    published = json.loads((ROOT / "data/mediation-results.json").read_text())
    checkpoints = {checkpoint: [] for checkpoint in (3, 5, 8)}
    for study in published["retrospective"]:
        with gzip.open(args.rosters / f'P{study["pipeline"]}.json.gz', "rt") as stream:
            cells, _ = roster_cells(json.load(stream), study["conditions"])
        endpoint = classify(study, cells, published["threats"])
        assert endpoint["selection"]["choice"] == study["selection"]["choice"]
        assert endpoint["qualifiedMixed"] == study["qualifiedMixed"]
        for expected, actual in zip(study["evaluated"], endpoint["evaluated"], strict=True):
            assert all(abs(expected[key] - actual[key]) < 1e-10
                       for key in ("oracleGapReduction", "rewardPerFrame", "threatJain"))
        for checkpoint, studies in checkpoints.items():
            prefix = {key: rewards for key, rewards in cells.items() if key[-1] <= checkpoint}
            studies.append(classify(study, prefix, published["threats"]))
    payload = {"schema": "quantum-research-m4-checkpoints/v1", "checkpoints": checkpoints}
    args.output.write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
