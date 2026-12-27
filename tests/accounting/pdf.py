"""Render the synthetic business example and optional two-month reconciliation."""

import json
import sys
from datetime import date
from io import BytesIO
from pathlib import Path

from pypdf import PdfReader
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


def money(cents):
    sign = "-" if cents < 0 else ""
    return f"{sign}{abs(cents) // 100}.{abs(cents) % 100:02d}"


left, right = 42, A4[0] - 42
ink, gray, blue = "#15223A", "#50627C", "#1D519C"


def render(doc, periods=None):
    if (doc.get("fixture") is not True or doc["kind"] != "supply"
            or not doc["number"].startswith("TEST-")
            or doc["seller"]["id"] != "TEST-LAB" or doc["buyer"]["id"] != "TEST-STUDIO"
            or len(doc["lines"]) != 2 or len(doc["applied"]) != 1):
        raise ValueError("Expected the synthetic business example")

    payment = doc["applied"][0]
    if not payment["advance"].startswith("TEST-") or doc["currency"] != "EUR":
        raise ValueError("Expected a synthetic EUR advance")
    for line in doc["lines"]:
        if line["quantity"] * line["unitCents"] - line["discountCents"] != line["netCents"]:
            raise ValueError("Line differs from the comparison record")
    net = sum(line["netCents"] for line in doc["lines"])
    vat = sum(line["vatCents"] for line in doc["lines"])
    if (net != doc["netCents"] or vat != doc["vatCents"]
            or net + vat != doc["grossCents"] or payment["cents"] != doc["appliedCents"]
            or net + vat - payment["cents"] != doc["balanceCents"]):
        raise ValueError("Totals differ from the comparison record")

    stream = BytesIO()
    page = Canvas(stream, pagesize=A4, invariant=1)
    page.setTitle("Synthetic reconciliation" if periods else "Synthetic invoice example " + doc["number"])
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
    if periods:
        reconciliation(doc, periods, put, rule)
    else:
        invoice(doc, payment, net, vat, put, rule)
    rule(87)
    put(left, 65, "Test data only. Amounts and tax entries are illustrative.", 9, color=gray)
    put(right, 65, "1 / 1", 9, color=gray, align_right=True)
    page.save()
    rendered = PdfReader(stream)
    extracted = rendered.pages[0].extract_text().splitlines()
    if len(rendered.pages) != 1 or extracted != text:
        raise ValueError("PDF text or page count differs from the fixture")
    return stream.getvalue()


def invoice(doc, payment, net, vat, put, rule):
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
    put(left, 355, "Advance document", 9, color=gray)
    put(left, 336, payment["advance"], 11)
    put(left, 302, "Bank reference", 9, color=gray)
    put(left, 283, payment["transaction"], 11)
    rows = [("Taxable amount", net), ("VAT", vat), ("Total", net + vat),
            ("Advance applied", -payment["cents"])]
    for i, (label, amount) in enumerate(rows):
        put(304, 355 - i * 24, label, color=gray)
        put(right, 355 - i * 24, money(amount), align_right=True)
    rule(263, 304)
    put(304, 236, "Balance", 13, bold=True)
    put(right, 236, money(doc["balanceCents"]) + " EUR", 13, bold=True, align_right=True)


def reconciliation(doc, periods, put, rule):
    first, second = periods
    if (first["totals"]["closing"] != doc["balanceCents"]
            or first["totals"]["closing"] != second["totals"]["opening"]
            or [len(m["entries"]) for m in periods] != [4, 3]):
        raise ValueError("The two example periods do not reconcile")
    _, bank, advance, supply = first["entries"]
    settlement, credit, refund = second["entries"]
    payment = doc["applied"][0]
    if (supply["reference"] != doc["number"] or supply["applied"] != doc["applied"]
            or supply["change"] != doc["grossCents"] or advance["reference"] != payment["advance"]
            or bank["reference"] != payment["transaction"] or bank["change"] != -payment["cents"]
            or settlement["document"] != doc["number"] or credit["original"] != doc["number"]
            or refund["document"] != credit["reference"] or refund["reverses"] != settlement["reference"]):
        raise ValueError("The monthly references differ from the example")
    put(left, 721, "Monthly reconciliation", 23, bold=True)
    put(right, 722, doc["order"], 14, align_right=True, bold=True)
    put(left, 697, "Amounts in EUR. A negative balance is credit in the buyer’s favour.", color=gray)
    labels = {"proforma": "Pro forma", "advance": "Advance document", "supply": "Supply invoice",
              "bank": "Bank transfer", "correction": "Credit", "refund": "Refund"}
    for month, top in zip(periods, [652, 369]):
        if month["currency"] != "EUR" or month["unit"] != "cent" or month["unmatched"]:
            raise ValueError("Expected matched EUR entries only")
        balance = month["totals"]["opening"]
        put(left, top, date.fromisoformat(month["period"] + "-01").strftime("%B %Y"),
            14, bold=True, color=blue)
        put(right, top, "Opening balance    " + money(balance), align_right=True)
        for x, label in [(left, "Date"), (111, "Activity"), (282, "Reference"),
                         (456, "Change"), (right, "Balance")]:
            put(x, top - 28, label, 9, color=gray, align_right=x >= 456)
        rule(top - 38)
        y = top - 58
        for row in month["entries"]:
            if row["order"] != doc["order"] or row["date"][:7] != month["period"]:
                raise ValueError("Unexpected order or period")
            balance += row["change"]
            put(left, y, date.fromisoformat(row["date"]).strftime("%d %b"))
            put(111, y, labels[row["kind"]], bold=True)
            put(282, y, row["reference"])
            put(456, y, money(row["change"]), align_right=True)
            put(right, y, money(balance), align_right=True)
            if row["kind"] == "advance":
                note = "Acknowledges " + row["applied"][0]["transaction"]
            elif row["kind"] == "supply":
                note = "Applies " + row["applied"][0]["advance"]
            elif row["kind"] == "correction":
                note = "Adjusts " + row["original"]
            elif row["kind"] == "refund":
                note = "Returns part of " + row["reverses"] + " against " + row["document"]
            elif row.get("document"):
                note = "Settles " + row["document"]
            else:
                note = ""
            if note:
                put(111, y - 14, note, 8, color=gray)
            y -= 38
        if balance != month["totals"]["closing"]:
            raise ValueError("Entry changes differ from the closing balance")
        rule(y + 8)
        put(left, y - 13, "Closing balance", 11, bold=True)
        put(right, y - 13, money(balance) + " EUR", 12, color=blue, bold=True, align_right=True)


if __name__ == "__main__":
    fonts = Path("/usr/share/fonts/truetype/dejavu")
    pdfmetrics.registerFont(TTFont("Regular", fonts / "DejaVuSans.ttf"))
    pdfmetrics.registerFont(TTFont("Bold", fonts / "DejaVuSans-Bold.ttf"))
    source = Path(sys.argv[1])
    record = json.loads(source.read_text())

    def save(target, periods=None):
        first = render(record, periods)
        if first != render(record, periods):
            raise ValueError("Rendering the same record changed the PDF")
        target.write_bytes(first)

    save(source.with_suffix(".pdf"))
    if len(sys.argv) > 2:
        save(source.with_name("reconciliation.pdf"),
             [json.loads(Path(path).read_text()) for path in sys.argv[2:]])
