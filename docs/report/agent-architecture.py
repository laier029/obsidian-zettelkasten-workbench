"""Draw the vector figure for Section IV. Run with Python and ReportLab."""
from math import atan2, cos, sin
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas


out = Path(__file__).with_suffix(".pdf")
c = Canvas(str(out), pagesize=(530, 152), invariant=1, pageCompression=1)
c.setTitle("Agent execution and host responsibilities in a single turn")
ink, stroke, neutral = "#1B3039", "#52636C", "#F5F6F6"


def box(x, y, width, title, lines, tint=neutral):
    c.setFillColor(HexColor(tint))
    c.setStrokeColor(HexColor(stroke))
    c.setLineWidth(0.75)
    c.roundRect(x, y, width, 45, 4, fill=1, stroke=1)
    c.setFillColor(HexColor(ink))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(x + 7, y + 30, title)
    c.setFont("Helvetica", 8.6)
    for row, line in enumerate(lines):
        c.drawString(x + 7, y + 17 - row * 10.5, line)


def arrow(points, both=False):
    c.setStrokeColor(HexColor(stroke))
    c.setFillColor(HexColor(stroke))
    c.setLineWidth(0.95)
    for first, second in zip(points, points[1:]):
        c.line(*first, *second)
    ends = [(points[-2], points[-1])]
    if both:
        ends.append((points[1], points[0]))
    for (a, b), (x, y) in ends:
        theta = atan2(y - b, x - a)
        path = c.beginPath()
        path.moveTo(x, y)
        for delta in (0.45, -0.45):
            path.lineTo(x - 5.5 * cos(theta + delta), y - 5.5 * sin(theta + delta))
        path.close()
        c.drawPath(path, fill=1, stroke=0)


def label(x, y, message):
    c.setFillColor(HexColor(stroke))
    c.setFont("Helvetica", 8.1)
    c.drawCentredString(x, y, message)


box(2, 97, 141, "Obsidian chat controller",
    ["Bind selected text and target", "Capture the current version"])
box(195, 97, 144, "DSH session in Node.js",
    ["Resume a chat or project", "Run the model and tool loop"], "#E8F0F0")
box(390, 97, 138, "Model endpoint",
    ["Gemini or a local service", "Request a tool or answer"])
box(195, 8, 144, "DSH learning plugin",
    ["Register permitted tools", "Read or propose changes"], "#E8F0F0")
box(390, 8, 138, "Current-turn resources",
    ["Note catalog and selections", "Draft or project context"])
box(2, 8, 141, "Obsidian workbench",
    ["Show reads as links", "Check writes, apply, reread"])

arrow([(143, 120), (195, 120)])
label(169, 127, "turn")
arrow([(339, 120), (390, 120)], both=True)
label(364, 127, "request")
arrow([(267, 97), (267, 53)], both=True)
label(287, 72, "call")
arrow([(339, 30), (390, 30)], both=True)
label(365, 37, "read")
arrow([(220, 97), (220, 75), (69, 75), (69, 53)])
label(142, 80, "tool results or edit proposal")

c.showPage()
c.save()
