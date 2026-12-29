"""Synthetic engineering packet only; no private documents or models."""
from pathlib import Path
import sys
import time
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from PIL import Image, ImageDraw
from docx import Document
from pptx import Presentation
from pptx.util import Inches
from openpyxl import Workbook
base=Path(sys.argv[1]); base.mkdir()
def spec(p,rev,val):
 # Use only the shipped parser/toolbox to generate ordinary test fixtures;
 # don't make a second Python environment (or reportlab) a product prerequisite.
 writer=PdfWriter()
 font=DictionaryObject({NameObject("/Type"):NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),NameObject("/BaseFont"):NameObject("/Helvetica")})
 for text in ("Synthetic tray / Revision "+rev+" / X, 22 C","Section 4.2. SR-08. Maximum lateral shift "+val+" mm."):
  page=writer.add_blank_page(width=612,height=792)
  page[NameObject("/Resources")]=DictionaryObject({NameObject("/Font"):DictionaryObject({NameObject("/F1"):font})})
  stream=DecodedStreamObject();stream.set_data(("BT /F1 12 Tf 55 754 Td ("+text+") Tj ET\n").encode("ascii"))
  page.replace_contents(stream)
 writer.write(p)

(base/"A").mkdir();(base/"B").mkdir()
spec(base/"A"/"same.pdf","A","2.85")
spec(base/"B"/"same.pdf","B","2.35")
im=Image.new("RGB",(450,100),"white");ImageDraw.Draw(im).text((12,40),"IMAGE TEXT ONLY",fill="black")
im.save(base/"scan.pdf",format="PDF",title="Synthetic scan",creationDate=time.gmtime(0),modDate=time.gmtime(0))
d=Document(); d.add_heading("Inspection planning",1);d.add_paragraph("No inspection result has been measured.");table=d.add_table(rows=2,cols=3)
for i,row in enumerate([["Requirement","Inspection","State"],["SR-08","INS-572","Planned only"]]):
 for j,t in enumerate(row):table.cell(i,j).text=t
d.save(base/"plan.docx")
p=Presentation();slide=p.slides.add_slide(p.slide_layouts[5]);slide.shapes.add_textbox(Inches(1),Inches(1),Inches(6),Inches(2)).text="IrisTray reference edge / SR-08"
p.save(base/"handoff.pptx")
w=Workbook();ws=w.active;ws.title="Verification"
ws["A1"]="Requirement";ws["B1"]="Value";ws["A2"]="SR-08";ws["B2"]=2.35;ws["C2"]="=B2+1";ws["CW2"]="outside-column"
for i in range(3,56):ws.cell(i,1,f"ROW-{i}")
w.save(base/"matrix.xlsx")
(base/"glossary.md").write_text("# Engineering glossary\n\nA requirement is not an inspection result.\n")
