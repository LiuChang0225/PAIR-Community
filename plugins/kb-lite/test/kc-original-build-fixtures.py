"""Only synthetic documents; the already-qualified extract extras create valid OOXML test fixtures."""
from pathlib import Path
import sys
from docx import Document
from pptx import Presentation
from pptx.util import Inches
from openpyxl import Workbook

root = Path(sys.argv[1]).resolve(strict=True)
word = Document()
word.add_heading("Fixture design", 1)
word.add_paragraph("DOCX-CALIBRATION-ALPHA")
tab = word.add_table(rows=1, cols=2)
tab.cell(0, 0).text = "stage"
tab.cell(0, 1).text = "DOCX-ALPHA-TABLE"
word.save(root / "doc-fixture.docx")
slides = Presentation()
slide = slides.slides.add_slide(slides.slide_layouts[6])
slide.shapes.add_textbox(Inches(1), Inches(1), Inches(6), Inches(1)).text = "PPTX-CALIBRATION-BRAVO"
slides.save(root / "slide-fixture.pptx")
book = Workbook()
sheet = book.active
sheet.title = "synthetic"
sheet.append(["row", "marker"])
for i in range(1, 66):
    sheet.append([i, f"XLSX-ROW-{i:03}"])
book.save(root / "sheet-fixture.xlsx")
# Deliberately uncompressed, standards-compliant single-page text PDF.
stream = b"BT /F1 12 Tf 32 740 Td (PDF-CALIBRATION-CHARLIE) Tj ET\n"
objs = [
    b"<< /Type /Catalog /Pages 2 0 R >>",
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"endstream",
]
data = bytearray(b"%PDF-1.4\n")
offsets = [0]
for i, obj in enumerate(objs, 1):
    offsets.append(len(data))
    data.extend(f"{i} 0 obj\n".encode() + obj + b"\nendobj\n")
xref = len(data)
data.extend(b"xref\n0 6\n0000000000 65535 f \n")
for off in offsets[1:]:
    data.extend(f"{off:010d} 00000 n \n".encode())
data.extend(f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
(root / "pdf-fixture.pdf").write_bytes(data)
