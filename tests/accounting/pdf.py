"""Render and verify the one-page business example produced by accounting.test.mjs."""

import json
import sys
from io import BytesIO
from pathlib import Path

from pypdf import PdfReader
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


def money(cents):
    return f"{cents // 100}.{cents % 100:02d}"


def render(doc):
    if (doc.get("fixture") is not True or doc["kind"] != "supply"
            or not doc["number"].startswith("TEST-")
            or doc["seller"]["id"] != "TEST-LAB" or doc["buyer"]["id"] != "TEST-STUDIO"
            or len(doc["lines"]) != 2 or len(doc["applied"]) != 1):
        raise ValueError("Expected the synthetic business example")

    stream = BytesIO()
    page = Canvas(stream, pagesize=A4, invariant=1)
    page.setTitle("Synthetic invoice example " + doc["number"])
    left, right = 42, A4[0] - 42
    ink, gray, blue = "#15223A", "#50627C", "#1D519C"
    text = []

    def put(x, y, value, size=10, *, color=ink, bold=False, align_right=False):
        label = str(value)
        page.setFont("Bold" if bold else "Regular", size)
        page.setFillColor(color)
        (page.drawRightString if align_right else page.drawString)(x, y, label)
        text.append(label)

    def rule(y, start=left):
        page.setStrokeColor("#C4CFDD")
        page.line(start, y, right, y)

    put(left, 785, "SYNTHETIC EXAMPLE", color=blue, bold=True)
    put(right, 785, "No payment requested", color=blue, align_right=True)
    rule(767)
    put(left, 721, "Sample invoice", 24, bold=True)
    put(right, 722, doc["number"], 16, align_right=True, bold=True)
    for x, label, key in [(left, "Order", "order"), (185, "Issue date", "issueDate"),
                          (326, "Supply date", "eventDate"), (475, "Currency", "currency")]:
        put(x, 682, label, 9, color=gray)
        put(x, 664, doc[key], 11)
    for x, label, party in [(left, "Seller", doc["seller"]), (326, "Buyer", doc["buyer"])]:
        put(x, 619, label, 9, color=gray)
        put(x, 597, party["name"], 13, bold=True)
        put(x, 579, party["address"])
        put(x, 562, party["id"], 9, color=gray)
    positions = [211, 294, 380, 468, right]
    put(left, 504, "Description", 9, color=gray)
    for x, label in zip(positions, ["Quantity", "Unit net", "Discount", "Net", "VAT"]):
        put(x, 504, label, 9, color=gray, align_right=True)
    rule(493)
    for i, line in enumerate(doc["lines"]):
        y = 470 - 51 * i
        put(left, y, line["description"], bold=True)
        put(left, y - 15, line["treatment"], 8, color=gray)
        put(positions[0], y, line["quantity"], align_right=True)
        for x, field in zip(positions[1:], ["unitCents", "discountCents", "netCents", "vatCents"]):
            put(x, y, money(line[field]), align_right=True)
        rule(y - 28)
    rows = [("Taxable amount", "netCents"), ("VAT", "vatCents"), ("Total", "grossCents"),
            ("Advance " + doc["applied"][0]["transaction"], "appliedCents")]
    for i, (label, key) in enumerate(rows):
        put(304, 355 - i * 24, label, color=gray)
        put(right, 355 - i * 24, money(doc[key]), align_right=True)
    rule(263, 304)
    put(304, 236, "Balance", 13, bold=True)
    put(right, 236, money(doc["balanceCents"]) + " EUR", 13, bold=True, align_right=True)
    rule(87)
    put(left, 65, "Test data only. Amounts and tax entries are illustrative.", 9, color=gray)
    put(right, 65, "1 / 1", 9, color=gray, align_right=True)
    page.save()
    rendered = PdfReader(stream)
    extracted = rendered.pages[0].extract_text().splitlines()
    if len(rendered.pages) != 1 or extracted != text:
        raise ValueError("PDF text or page count differs from the fixture")
    return stream.getvalue()


if __name__ == "__main__":
    fonts = Path("/usr/share/fonts/truetype/dejavu")
    pdfmetrics.registerFont(TTFont("Regular", fonts / "DejaVuSans.ttf"))
    pdfmetrics.registerFont(TTFont("Bold", fonts / "DejaVuSans-Bold.ttf"))
    source = Path(sys.argv[1])
    record = json.loads(source.read_text())
    first = render(record)
    if first != render(record):
        raise ValueError("Rendering the same record changed the PDF")
    source.with_suffix(".pdf").write_bytes(first)
