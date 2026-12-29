"""Only the synthetic two-page B/same.pdf used by this single native fixture.
Use the sealed pypdf itself (no fixture-only reportlab or product dependency).
The two texts and physical page anchors are identical to the original test.
"""
from pathlib import Path
from sys import argv
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
base=Path(argv[1]); (base/'B').mkdir(parents=True)
writer=PdfWriter()
for text in ("Synthetic tray / Revision B / X, 22 C", "Section 4.2. SR-08. Maximum lateral shift 2.35 mm."):
    page=writer.add_blank_page(width=595,height=842)
    pdfname=NameObject
    page[pdfname('/Resources')]=DictionaryObject({pdfname('/Font'):DictionaryObject({pdfname('/F1'):DictionaryObject({pdfname('/Type'):pdfname('/Font'),pdfname('/Subtype'):pdfname('/Type1'),pdfname('/BaseFont'):pdfname('/Helvetica')})})})
    stream=DecodedStreamObject();stream.set_data(f'BT /F1 12 Tf 55 754 Td ({text}) Tj ET'.encode('ascii'))
    page[pdfname('/Contents')]=writer._add_object(stream)
with (base/'B'/'same.pdf').open('wb') as output:writer.write(output)
