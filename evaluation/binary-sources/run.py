"""Run the current-source check through a desktop Obsidian trial vault (offline)."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "workbench/tests/fixtures/epub-src"
OLD = "Sample group has 12 cases."
NEW = "Sample group has 19 cases."
OTHER = "Second group has 13 cases."


def make_epub(path, revision):
    with ZipFile(path, "w") as book:
        for source in [BOOK / "mimetype", *sorted(p for p in BOOK.rglob("*") if p.is_file() and p.name != "mimetype")]:
            data = source.read_bytes()
            if source.name in ["ch1.xhtml", "ch2.xhtml"]:
                paragraphs = [OLD, OTHER]
                if source.name == "ch1.xhtml":
                    if revision in ["new", "reordered"]:
                        paragraphs[0] = NEW
                    elif revision == "moved":
                        paragraphs.reverse()
                body = f'<i hidden="">{OLD}</i>' + "".join(f"<p>{s}</p>" for s in paragraphs)
                data = f'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Group</title></head><body>{body}</body></html>'.encode()
            if source.name == "content.opf" and revision == "reordered":
                a, b = b'<itemref idref="c1"/>', b'<itemref idref="c2"/>'
                assert a + b in data
                data = data.replace(a + b, b + a)
            book.writestr(ZipInfo(source.relative_to(BOOK).as_posix()), data)


def make_pdf(path, first_page):
    def stream(sentence):
        content = f"BT /F0 16 Tf 40 180 Td ({sentence}) Tj ET".encode()
        return f"<< /Length {len(content)} >>\nstream\n".encode() + content + b"\nendstream"
    def page(index):
        return f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F0 4 0 R >> >> /Contents {index} 0 R >>".encode()
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>",
               page(5), b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", stream(first_page), page(7), stream(OLD)]
    result, offsets = bytearray(b"%PDF-1.4\n"), [0]
    for i, obj in enumerate(objects, 1):
        offsets.append(len(result))
        result.extend(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
    table = len(result)
    result.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        result.extend(f"{offset:010} 00000 n \n".encode())
    result.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{table}\n%%EOF\n".encode())
    path.write_bytes(result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default="/Applications/Obsidian.app/Contents/MacOS/obsidian-cli")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory:
        folder = Path(directory)
        for revision in ["old", "new", "reordered", "moved"]:
            make_epub(folder / f"{revision}.epub", revision)
        for revision, first in [("old", OLD), ("new", NEW), ("blank", " " * len(OLD))]:
            make_pdf(folder / f"{revision}.pdf", first)
        probe = (HERE / "probe.cjs").read_text().replace("__FIXTURE_PATH__", json.dumps(str(folder)))
        completed = subprocess.run([options.cli, "vault=trial-vault", "eval", "code=" + probe],
                                   text=True, stdout=subprocess.PIPE, timeout=90, check=True)
        data = json.loads(completed.stdout.partition("=>")[-1])
    print(json.dumps(data, indent=2))
    for kind in ["epub", "pdf"]:
        row = data[kind]
        assert row["sameStat"] and row["freshFirstHasNew"] and not row["freshFirstHasOld"] and row["freshSecondHasOld"], kind
        assert (row["baseline"], row["afterOld"], row["afterNew"]) == ([OLD], [], [NEW]), kind
    assert (data["pdf"]["blank"], data["pdf"]["otherPage"], data["pdf"]["invalidPage"]) == ([], [OLD], [])
    epub = data["epub"]
    assert epub["conflictingLocator"] == epub["afterReorder"] == epub["legacyReorder"] == epub["uncorroboratedLegacy"] == epub["hiddenRange"] == epub["malformedChapter"] == []
    assert (epub["legacyNew"], epub["rangeBeforeMove"], epub["rangeAfterMove"], epub["chapterAfterMove"]) == ([NEW], [OLD], [], [OLD])


if __name__ == "__main__":
    main()
