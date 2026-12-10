#!/usr/bin/env python3
"""Re-score the public holdout-card episode. No model, packages, or network required."""
import argparse
import hashlib
import json
import re
from pathlib import Path

SOURCE = Path("evaluation/learning-simulation/growth-cycle-sample.json")
ID_PATTERN = re.compile(r"\bN-[a-f0-9]{16}\b", re.IGNORECASE)
BLOCKS = {"A": ("d2l", "ann-d2l-07"), "B": ("google", "ann-google-03"),
          "C": ("google", "ann-evaluation-followup")}
STATES = ("AB", "AC", "AB", "AB")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def note_id(*parts):
    """Matches stableId('N', JSON.stringify(parts)) in the frozen release."""
    encoded = json.dumps(parts, separators=(",", ":"), ensure_ascii=False).encode()
    return "N-" + hashlib.sha256(encoded).hexdigest()[:16]


PARENT = note_id("permanent", "永久笔记/看过的成绩单还能留作最后一次检验吗.md", "idea-eval-holdout")
IDS = {name: note_id("literature", material, block) for name, (material, block) in BLOCKS.items()}


def verify_group(name, group, reference, expected_results):
    check(group["live"] and group["model"] == "gemini-3.5-flash-lite", f"{name}: model")
    check(group["question"] == reference["question"], f"{name}: different prompt")
    rows = group["results"]
    check(len(rows) == len(expected_results), f"{name}: number of states")
    versions = [r["cardVersion"] for r in rows]
    check(versions[0] != versions[1] and all(v == versions[0] for v in versions[2:]),
          f"{name}: parent version after substitution and undo")
    details = []
    for index, (row, expected_result) in enumerate(zip(rows, expected_results)):
        names = STATES[index]
        links = {link["block"]: link["id"] for link in row["links"]}
        known_links = {BLOCKS[k][1]: IDS[k] for k in names}
        check(len(row["links"]) == 2 and links == known_links, f"{name}: state {index + 1} gold")
        expected_ids = set(known_links.values())
        calls = row["calls"]
        trace = row.get("trace") or {}
        fresh_read = ("learning_read_basis" in calls and trace.get("cardId") == PARENT
                      and trace.get("total") == 2 and trace.get("remaining") == 0
                      and trace.get("unresolved") == 0 and set(trace.get("read", [])) == expected_ids)
        cited = set(ID_PATTERN.findall(row["answer"])) - {PARENT}
        exact = [s in row["answer"] for s in row.get("expectedThoughts", [])]
        passed = fresh_read and cited == expected_ids and all(exact)
        check(passed == expected_result == row["passed"], f"{name}: state {index + 1} strict outcome")
        if index == 3:
            check(exact == [False, True] and row["thoughtsMatch"] is False, "child edit: literal checks")
            a, b = row["expectedThoughts"]
            check(a.count("“") == a.count("”") == 1, "child edit: delimiters of stored A")
            check(a.translate(str.maketrans({"“": "‘", "”": "’"})) in row["answer"],
                  "child edit: full A after changing just the two inner quotation marks")
            tag = re.search(r"复核号为 ([0-9a-f]{8})。", b)
            check(tag is not None and tag[1] not in rows[2]["answer"], "child edit: fresh review code")
        details.append((index + 1, names, len(calls), fresh_read, cited == expected_ids, exact, passed))
    return details


def verify_host_output(path, archive):
    run = json.loads(path.read_text(encoding="utf-8"))
    count = len(run["results"])
    check(run["live"] is False and count in (3, 4), "rebuilt input must be an offline 3- or 4-state result")
    source = archive["childTextRevision" if count == 4 else "withVersionRule"]
    check(run["question"] == source["question"], "rebuilt prompt")
    for fresh, old in zip(run["results"], source["results"]):
        check(fresh["passed"] is True and fresh["links"] == old["links"]
              and fresh["stage"] == old["stage"], "rebuilt links and stages do not match archive")
    versions = [row["cardVersion"] for row in run["results"]]
    check(versions[0] != versions[1] and all(v == versions[0] for v in versions[2:]),
          "rebuilt parent version after substitution and undo")
    print(f"Rebuilt host output matched the archived stages, block addresses and IDs ({count} states).")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path, help="public repository root at b5c7877f8dce")
    parser.add_argument("--rebuilt", type=Path, help="optional result.json from the offline host runner")
    parser.add_argument("--rows", action="store_true", help="also print individual archive scores")
    args = parser.parse_args()
    archive = json.loads((args.checkout / SOURCE).read_text(encoding="utf-8"))
    for name, expected in (("beforeVersionRule", [True, False, False]),
                           ("withVersionRule", [True, True, True]),
                           ("childTextRevision", [True, True, True, False])):
        rows = verify_group(name, archive[name], archive["beforeVersionRule"], expected)
        print(f"{name}: {sum(row[-1] for row in rows)}/{len(rows)} archived turns passed")
        if args.rows:
            for state, names, calls, read, cited, exact, passed in rows:
                fields = f"; exact A/B={exact}" if exact else ""
                print(f"  {state}. {names}; calls={calls}; traced={read}; cited={cited}{fields}; pass={passed}")
    fixed = sum(set(pair) == {"A", "B"} for pair in STATES[:3])
    print(f"Fixed A+B, citation-set agreement only: {fixed}/3 states (no turn trace).")
    print("Child-only final turn: both IDs traced and cited; B exact; A's two inner quote marks changed.")
    if args.rebuilt:
        verify_host_output(args.rebuilt, archive)


if __name__ == "__main__":
    main()
