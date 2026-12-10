# Obsidian Zettelkasten Learning Workbench

A desktop Obsidian workbench for reading Markdown, PDF and EPUB, keeping source-linked Literature notes and revising permanent claims. Readers write their judgments and choose their evidence. A separate chat plugin connects to DeepSeek Harness (DSH) for questions, retrieval, draft edits and requests to change a note. The interface and synthetic learning materials are in Chinese. This repository accompanies a DASE7506 course project.

[Read the full English report (PDF)](docs/report/paper.pdf) · [Editable manuscript and diagrams](docs/report/) · [Complete diffusion tutorial and my 61 reading records](example/diffusion-reading/)

## A reading session in Obsidian

The following screenshots show the current trial vault in desktop Obsidian. They follow a sample inventory study from a reader's annotation to a saved claim. The separate case used for scoring is described below.

**Read and annotate.** The chapter outline stays on the left, the original passage in the middle and Literature entries in the right margin. Expand an entry to see the figures it quotes.

![Reading view with a chapter outline, the inventory passage and two marginal notes, including four source figures](docs/screenshots/reading-margins.png)

**Ask about the passage.** In this saved DSH conversation, a follow-up uses an earlier note and a new selection. The references beneath the reply identify the attachments the agent read.

![DSH conversation answering a follow-up question with links to the note and inventory source used](docs/screenshots/chat-citations.png)

**Keep a judgment.** The permanent-claim view shows the reader's conclusion alongside its two adopted records. Each evidence link opens a specific Literature entry.

![Permanent claim about aggregate and subgroup inventory risk, with evidence links to two reading records](docs/screenshots/permanent-claim.png)

Open the [complete diffusion reading notebook](example/diffusion-reading/) to explore all 14 chapters in my vault and the 61 Literature entries I saved across the first 11. The chapter index links to the full tutorial on GitHub, the author's reading pages and my notes. It also includes the three upstream appendices and instructions for opening the material with its annotations in Obsidian. Section VI of the report highlights two entries from chapter 2.

## Reproduce the paper's case

The worked case asks which two Literature entries a permanent card currently adopts. A simulated reader adds a new observation, substitutes it for one old link and then undoes that substitution. A reviewer can regenerate the files and re-score the archived model responses without Obsidian, an API key or a model checkpoint.

**Environment.** The reference platform is macOS on Apple Silicon with standalone Node.js 24.22.3 and pnpm 11.25.0. Install Node and put it first on your shell's PATH; run `npm install --global pnpm@11.25.0` to obtain the reference package manager. The root lockfile pins DSH and its SDK/tools at 0.2.2-rc.5. The second lockfile pins the plugin build, parser and test dependencies. Use a local path where the process can create files. First-time installation needs internet access to the npm registry. DSH uses native platform packages; a cross-platform run on a different operating system is not part of the reported experiment.

From a clean directory, clone the public repository and run the following commands. The implementation and simulated inputs used for the tables are pinned at `b5c7877f8dce`. The current branch includes the revised manuscript, additional scoring instructions and the real reading example.

```sh
git clone https://github.com/laier029/obsidian-zettelkasten-workbench.git
cd obsidian-zettelkasten-workbench
node --version
pnpm --version
pnpm install --frozen-lockfile
(cd workbench && pnpm install --frozen-lockfile)
node scripts/reproduce-case.mjs
```

The final command generates a new vault, uses the production parsing, write-planning and undo logic through a filesystem adapter, and checks that each current link opens a unique block with a retrievable source passage. It then independently scores the stored Gemini tool receipts and answer citations against those freshly resolved block IDs. Inspect the generated vault, journal and `result.json` under the printed `.local/growth-cycles/round-*/` location. Each run receives its own directory.

| Case state | Literature entries in vault | Adopted blocks | Archived first run | Archived run with current-version instruction |
| --- | ---: | --- | --- | --- |
| Initial | 24 | A + B | Pass | Pass |
| After substitution | 25 | A + C | No read | Pass |
| After undo | 25 | A + B | No read | Pass |

A is `ann-d2l-07` (marking a validation table as development data), B is `ann-google-03` (tuning on a viewed test score), and C is `ann-evaluation-followup` (checking for duplicate emails across splits). The permanent card returns byte-for-byte to its original state; C remains in Literature. Each model pass requires a fresh tool trace for the correct parent with both expected children resolved, and the answer must cite exactly those children. The runner exits with a nonzero status on a mismatch. The expected summary is:

```text
beforeVersionRule: 1/3 archived answers passed
withVersionRule: 3/3 archived answers passed
```

The [frozen Gemini record](evaluation/learning-simulation/growth-cycle-sample.json) contains the question, model name, tool events and responses. Re-scoring does not issue new model calls. The three stages form one scripted learning episode, not three independent trials. A fourth, separately archived child-edit probe exercises exact quotation after an edit; it is outside the three-state table.

### Reproduce the revised report's other results

After the two frozen installs above, run from the repository root:

```sh
(cd workbench && node --import tsx ../evaluation/learning-simulation/growth-cycle.ts --child-edit)
python3 evaluation/report/verify_case.py . --rows
(cd workbench && node --import tsx ../evaluation/learning-simulation/draft-fields.ts)
```

- **Section V.D — current words inside an unchanged link.** The first command rebuilds a state where only the cited entry changes. The Python 3 scorer reads the frozen replies and checks both citations and both strings. In the fourth archived turn, both IDs were correct and only B was copied verbatim. In A, the model changed two inner quotation marks. Always returning the first pair of IDs would agree in two of the three earlier states.
- **Table IV — editing a draft without losing the reader's words.** The last command replays two sets of archived Gemini outputs through the same editor. The single JSON proposal meets 2/6 expected outcomes, and the DSH sequence meets 6/6. The completed outputs used 6 and 20 model responses respectively. The six requests share one starting draft. See the [field-level results and call counts](evaluation/report/draft-replay-summary.json).

These commands use public simulated files and archived model outputs. The [scoring guide](evaluation/report/CASE-REPLAY.md) explains how the receipts are checked. The [real reading example](example/diffusion-reading/) illustrates the note format independently of those results.

### Inputs, expected outputs and checkpoints

| Component | Where it comes from | Needed for the main table |
| --- | --- | --- |
| Source passages and simulated notes | [Bundled teaching adaptations, attributions and card seeds](example/learning-simulation) | Yes. The runner builds a new vault from these files. |
| Historical responses | [Archived Gemini answers, calls and receipts](evaluation/learning-simulation/growth-cycle-sample.json) | Yes. The runner reads the archive and calculates the reported passes against the new vault. |
| Trained weights or a Gemini key | No model was trained for this project. Gemini is hosted. Optional E5 weights are pinned below. | No. A key is only for new live calls; E5 is only for semantic retrieval. |

A zero exit status means the expected file states and both archived score sequences matched. The final lines above identify the two runs. A run with a nonzero exit status should be reported as a reproduction failure. The independent scorer reconstructs parent and child IDs and checks each archived answer and trace. The live runner additionally checks that no write was proposed; the archived JSON does not include a separate write-proposal log.

### Optional live rerun

Set `GEMINI_API_KEY` in your own shell environment and enable access to the named model on your account. Keep the key outside the repository. Then run:

```sh
cd workbench
LEARNING_MODEL=gemini-3.5-flash-lite node --import tsx ../evaluation/learning-simulation/growth-cycle.ts --live
```

This invokes the **current** harness once per stage within the same DSH conversation, using only the newly generated synthetic vault. It stores the new responses and runtime artifacts under a fresh round directory. The earlier pre-rule run remains available for independent scoring from the archive. Gemini is a hosted model and new answers can vary. An unavailable model or quota prevents a new live comparison; the offline reproduction still runs. No model was trained for this project.

## Run the workbench in Obsidian

1. Install both locked dependencies above. Install Obsidian **desktop** 1.14.4 or newer (plugin manifest requirement). Build both plugins and prepare the disposable vault:
   ```sh
   (cd workbench && pnpm run build)
   node scripts/prepare-trial.mjs
   ```
2. In Obsidian's vault picker, choose **Open folder as vault**, select the printed `trial-vault` folder and enable the included community plugins **学习工作台 · DSH** and **DSH 学习对话**. The installer writes only to the generated vault in this checkout. Its plugin runtime settings point to this checkout and the current standalone Node executable. If you move the checkout, rerun the installer (set `LEARNING_NODE` to the new standalone Node path if needed).
3. Open **阅读边注试用.md**. Follow its Markdown, PDF or EPUB link. Select a passage and use the reading panel to quote it into a Literature draft. Add a thought, save and open the Literature file to inspect its native Markdown. Open the command **浏览永久观点与使用处** to organize or revise claims and link their adopted Literature. **查看笔记操作回放** opens the history.
4. For a live conversation, open **Settings → DSH 学习对话** and enter your Gemini key. The plugin stores it using Obsidian SecretStorage. Open **打开 DSH 对话** using the command palette and attach a selection. Saved citations open the source. In the chat sidebar, **临时聊天** starts a temporary conversation; **学习项目** associates one or more permanent cards with a shared, editable project memory. You can alternatively select **本地服务** and configure your own tool-capable, OpenAI-compatible loopback endpoint and model name; the paper uses Gemini.
5. To inspect the paper's specific materials in the full UI, run `node scripts/prepare-trial.mjs --simulation` from the root after the build. Open the printed `.local/learning-simulation-vault` as a separate Obsidian vault with the two plugins enabled, and start at **开始模拟学习.md**. Use **重新扫描已登记资料** if the material list needs rebuilding. This interactive copy is separate from automated case runs. Later installer runs keep your edits.

### Optional appearance

The shipped plugin styles work with Obsidian's default theme. For the tinted-glass arrangement used in the author's desktop setup, select the community theme **Isinglass** (reference version 1.0.3, Amey Ambade), then copy the two CSS files from [workbench/appearance](workbench/appearance) into the generated vault's `.obsidian/snippets/` and enable them under **Appearance → CSS snippets**. The reference configuration uses the dark base scheme, accent `#8dcde2`, 16 px base font and the theme's Style Settings controls (custom tint hue 63, saturation 17, blur 20 and window opacity 0.9). Theme choice has no effect on note formats or the reported scores.

## Other checks and optional embeddings

```sh
(cd workbench && pnpm run verify)
node --test evaluation/*.test.mjs
node scripts/smoke.mjs
```

Host tests cover locators, writing and recovery. DSH integration tests use a deterministic local model fixture and need permission to bind loopback ports. Tests for an optional embedding model can skip when its runtime is absent. For the initial structural data check, run from a fresh checkout after installing dependencies:

```sh
cd workbench
node --import tsx ../scripts/build-learning-simulation.ts
node --import tsx ../evaluation/learning-simulation/check.ts
```

This generates two materials, 24 Literature entries, four permanent cards and eight adopted links. The generator protects a modified interactive simulation vault; pass an empty absolute destination to both commands if you already edited that vault. The fixed source adaptations, licenses and distinction between upstream quotations and simulated reader judgments are documented in [the data guide](example/learning-simulation/README.md).

The optional local semantic search uses the CPU ONNX export of multilingual-e5-small. On a Unix-like environment with Python 3.11+ and curl, run `python3 scripts/semantic-setup.py` from the root. It installs onnxruntime 1.23.2, tokenizers 0.22.1 and numpy 2.2.6 into a local venv, downloads the quantized weights and tokenizer from [Xenova/multilingual-e5-small at the pinned revision](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78), and verifies both SHA-256 digests. The files reside in `.local/semantic/model`. After generating the simulation vault, run `node --import tsx ../evaluation/learning-simulation/check.ts --retrieval` from `workbench/`. No E5 downloads are necessary for the main table.

## Find the implementation

| Path | Contents |
| --- | --- |
| [workbench/src](workbench/src) | Reader adapters, vault indexing, Literature parser, source navigation, permanent-claim UI, project memory and write journal |
| [workbench/src/chat-plugin.ts](workbench/src/chat-plugin.ts) | Independent Obsidian chat plugin: context capture, model profile, tool receipts and links |
| [learning-agent](learning-agent) | External DSH session runner, learning tools, retrieval, evidence trace and edit checks |
| [scripts/agent-turn.mjs](scripts/agent-turn.mjs) | Desktop-to-DSH process boundary, structured input and return events |
| [evaluation/learning-simulation/growth-cycle.ts](evaluation/learning-simulation/growth-cycle.ts) | Worked case, file changes, optional live rounds and scoring conditions |
| [workbench/THIRD_PARTY_NOTICES.md](workbench/THIRD_PARTY_NOTICES.md) | Notices for EPUB and PDF integration code |

The two lockfiles supply exact transitive versions. Model credentials, a personal vault and full chat histories are not distributed. All notes used for the worked case are supplied as reproducible fixtures.
