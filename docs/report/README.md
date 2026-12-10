# Rebuilding the English report

The manuscript is `paper.tex`. It uses the single-column IEEEtran conference class on A4 paper, 10-point type and slightly expanded line spacing. Both vector figures are included in this directory. The bibliography is in the manuscript.

With Tectonic 0.17.0, run the following command from this directory:

```sh
tectonic paper.tex
```

The first build may download the TeX bundle. For XeTeX, install Times New Roman or TeX Gyre Termes. The checked PDF used Times New Roman. Alternatively, select pdfLaTeX in a TeX Live or Overleaf installation with IEEEtran, booktabs, graphicx, iftex and hyperref:

```sh
pdflatex -halt-on-error paper.tex
pdflatex -halt-on-error paper.tex
```

The manuscript embeds `architecture.pdf` for the reader, vault and runtime overview and `agent-architecture.pdf` for a single agent turn. To regenerate the figures, install Python 3 and ReportLab and run:

```sh
python3 architecture.py
python3 agent-architecture.py
```

The [public repository](https://github.com/laier029/obsidian-zettelkasten-workbench) includes the source code, simulated materials, archived responses and reproduction instructions. Commit `b5c7877f8dce` pins the code and data used for the original experiments. The main repository README describes the extra checks accompanying this edition.
