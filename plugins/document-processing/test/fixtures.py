from pathlib import Path
from io import BytesIO
from pypdf import PdfWriter
from pypdf.generic import NameObject, DictionaryObject, DecodedStreamObject
from docx import Document
from pptx import Presentation
from pptx.util import Inches
from PIL import Image
from openpyxl import Workbook
import sys

root=Path(sys.argv[1])
root.mkdir(exist_ok=True)
writer=PdfWriter()
for value in ['Synthetic page one', 'Exact page two clearance 1.20 mm', 'Synthetic page three']:
    p=writer.add_blank_page(width=612,height=792)
    font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
    p[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):writer._add_object(font)})})
    stream=DecodedStreamObject();stream.set_data(f'BT /F1 12 Tf 72 700 Td ({value}) Tj ET'.encode())
    p[NameObject('/Contents')]=writer._add_object(stream)
writer.write(root/'source.pdf')
doc=Document();doc.add_heading('Exact heading',1);doc.add_paragraph('Before table')
table=doc.add_table(rows=2,cols=2)
for row,values in zip(table.rows,[['Part','Clearance'],['A-31','1.20 mm']]):
    for cell,value in zip(row.cells,values):cell.text=value
doc.add_paragraph('After table');doc.save(root/'source.docx')
presentation=Presentation()
img=BytesIO();Image.new('RGB',(32,20),(22,123,151)).save(img,format='PNG')
(root/'fixture-image.png').write_bytes(img.getvalue())
for i in range(2):
    slide=presentation.slides.add_slide(presentation.slide_layouts[5]);slide.shapes.title.text=f'Synthetic slide {i+1}'
    if i==1:
        slide.shapes.add_picture(BytesIO(img.getvalue()),Inches(1),Inches(2))
        slide.notes_slide.notes_text_frame.text='Exact speaker note for slide two'
presentation.save(root/'source.pptx')
wb=Workbook();details=wb.active;details.title='Main'
details.append(['Part','Value']);details.append(['A-1', '=1+2']);details.append(['A-2', 2.3]);details.append(['Excluded row',99]);details['A60']='Beyond former fixed row cap'
s=wb.create_sheet('Other');s['A1']='Other sheet exact';s['C2']=9
wb.save(root/'source.xlsx')
