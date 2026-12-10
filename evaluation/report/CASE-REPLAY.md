# Recheck the published case

The material and model archives used in the report are pinned at revision `b5c7877f8dcef984e967fc97dd1408738399ddfb`. These files are also present on the current branch with the supplementary scorer. Run the commands below from the repository root.

## Re-score the archived conversations

```sh
python3 evaluation/report/verify_case.py . --rows
```

The scorer uses the Python standard library and reads the recorded tool events and replies locally.

The committed input is `evaluation/learning-simulation/growth-cycle-sample.json`, SHA-256 `7ec9151a84b1d4383c4c0b18c34f941a82db777dd21894e578d8fd3b8c9088b7`. The script derives stable IDs from material, block and claim identifiers, extracts citations from answer text, and checks the recorded parent/child reads and counts of unresolved links. For the fourth, child-only state, it also compares both Chinese strings with the archived expected reflections, including punctuation. The optional `--rows` output shows strict per-turn checks.

| Archived conversation | Expected adopted blocks | Calls per turn | Recognized results |
| --- | --- | --- | --- |
| Before the version rule | AB, AC, AB | 2, 0, 0 | Pass, fail, fail |
| With the version rule | AB, AC, AB | 4, 4, 4 | Pass, pass, pass |
| Separate child-edit conversation | AB, AC, AB, AB | 4, 4, 4, 4 | First three passed. In the fourth, the correct pair was read and cited; B was reproduced exactly, A was not. |

A fixed A+B answer agrees with the adopted ID set at two of the three main states. That calculation has no current-turn read requirement. In the child-edit archive B contained the fresh review code `45008cdf`. A's inner quotation marks changed from U+201C and U+201D to U+2018 and U+2019; the archived reply contains the full A sentence after only these two substitutions. The extra state includes a stricter request for verbatim reader reflections. Its pass/fail outcome has a different criterion from the three link-only states.

## Rebuild the vault

Use the [installation instructions](../../README.md#reproduce-the-papers-case) (reference platform: Apple Silicon macOS, Node.js 24.22.3, pnpm 11.25.0). After installing the two frozen lockfiles:

```sh
node scripts/reproduce-case.mjs
(cd workbench && node --import tsx ../evaluation/learning-simulation/growth-cycle.ts --child-edit)
```

The first command exercises the production parser, write planner, evidence traversal and journal through a file adapter, then re-scores the first two archives. The second exercises the same changes and overwrites only the B reflection at the fourth state. Its printed round directory contains the generated vault and `result.json`. Optionally add `--rebuilt PATH/TO/result.json` to the Python command above to compare file/block positions and IDs with the archive. Each offline child-edit run creates its own random review code; the comparison therefore tests the identities and locations, not equality between independent review codes.

The case does not launch Obsidian or issue live Gemini calls during local verification. The archive provides responses and tool summaries, not a full transcript of every model message or a separately replayable list of proposed writes.

## Independent check for this edition

Both host commands and the independent Python reader were run on an isolated checkout of the cited revision using frozen, offline-installed dependencies. The original three file states and the expanded four-state sequence passed their host assertions. As a negative control on the supplementary scorer, replacing the response in the A+C state with the earlier A+B response made the check exit with an error for that state.

## Replay reading-margin edits

After the frozen installs, run `(cd workbench && node --import tsx ../evaluation/learning-simulation/draft-fields.ts)`. The script replays the recorded single-JSON and tool-based responses through the same editor and checks the resulting draft. The [summary](draft-replay-summary.json) records six conditions, edited fields and counts for completed requests.
