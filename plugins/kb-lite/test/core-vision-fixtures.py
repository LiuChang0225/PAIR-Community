"""Synthetic raster, presentation and document examples; no external data."""
from pathlib import Path
import sys, zipfile
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.util import Inches
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
base = Path(sys.argv[1]); base.mkdir()
for name, color, fmt in (("diagram-a.png","white","PNG"),("diagram-b.png","lightyellow","PNG"),("diagram-c.jpg","lightblue","JPEG"),("webp-placeholder.png","lavender","PNG"),("unsupported.bmp","white","BMP")):
    image = Image.new("RGB",(480,120),color)
    ImageDraw.Draw(image).text((18,36),name+" / synthetic fixture only",fill="black")
    image.save(base/name,format=fmt)
for name,fmt in (("animated.gif","GIF"),("animated.webp","WEBP")):
    frames=[Image.new("RGB",(480,120),c) for c in ("white","lightgreen")]
    for i,img in enumerate(frames):
        ImageDraw.Draw(img).text((18,36),name+f" / synthetic frame {i+1}",fill="black")
    frames[0].save(base/name,format=fmt,save_all=True,append_images=frames[1:],duration=500,loop=0)
Image.new("RGB",(4200,10),"white").save(base/"wide-4200.png")
Image.new("RGB",(70000,1),"white").save(base/"over-native-side.png")
def replace_webp(deck_path):
    # python-pptx creates valid placement/relationship using a synthetic PNG;
    # replace that one exact owned embedded member with native WebP, retaining
    # the original presentation relationship and source shape ID.
    import xml.etree.ElementTree as ET
    placeholder=(base/"webp-placeholder.png").read_bytes()
    replacement=(base/"animated.webp").read_bytes()
    temp=deck_path.with_suffix(".rewrite")
    with zipfile.ZipFile(deck_path) as src, zipfile.ZipFile(temp,"w",compression=zipfile.ZIP_DEFLATED) as dst:
        members=[n for n in src.namelist() if n.startswith("ppt/media/") and src.read(n)==placeholder]
        assert len(members)==1, members
        old=members[0]; new=old.rsplit(".",1)[0]+".webp"; old_name=Path(old).name; new_name=Path(new).name
        replacements=0
        for entry in src.infolist():
            name=entry.filename; data=src.read(entry)
            if name==old:name=new;data=replacement
            elif name.endswith(".rels"):
                before=data;data=data.replace(("../media/"+old_name).encode(),("../media/"+new_name).encode())
                if data!=before:replacements+=1
            elif name=="[Content_Types].xml":
                root=ET.fromstring(data);ns="{http://schemas.openxmlformats.org/package/2006/content-types}"
                if not any(x.get("Extension")=="webp" for x in root):ET.SubElement(root,ns+"Default",Extension="webp",ContentType="image/webp")
                data=ET.tostring(root,encoding="utf-8",xml_declaration=True)
            dst.writestr(name,data)
        assert replacements==1
    temp.replace(deck_path)
def deck(name, first, *, text=False):
    p=Presentation()
    for i in range(2):
        slide=p.slides.add_slide(p.slide_layouts[6])
        if text: slide.shapes.add_textbox(Inches(1),Inches(.2),Inches(7),Inches(.5)).text="Engineering review / image source"
        slide.shapes.add_picture(str(base/first), Inches(.4), Inches(1))
        if i==0:
            slide.shapes.add_picture(str(base/"diagram-c.jpg"), Inches(.4), Inches(3))
            slide.shapes.add_picture(str(base/"animated.gif"), Inches(.4), Inches(4))
            slide.shapes.add_picture(str(base/"wide-4200.png"), Inches(.4), Inches(5),width=Inches(4))
            slide.shapes.add_picture(str(base/"over-native-side.png"), Inches(.4), Inches(5.3),width=Inches(4))
            slide.shapes.add_picture(str(base/"webp-placeholder.png"), Inches(.4), Inches(6))
            slide.shapes.add_picture(str(base/"unsupported.bmp"), Inches(.4), Inches(7))
    p.save(base/name)
    replace_webp(base/name)
    # An unused media file is not a verified occurrence of a placed slide image.
    with zipfile.ZipFile(base/name,"a",compression=zipfile.ZIP_DEFLATED) as z:
        z.write(base/"diagram-b.png", "ppt/media/not-referenced.png")
deck("visual-a.pptx","diagram-a.png")
deck("visual-b.pptx","diagram-b.png")
deck("mixed.pptx","diagram-a.png",text=True)
def pdf(name, *, text=False):
    c=Canvas(str(base/name),invariant=1)
    if text: c.drawString(40,700,"Synthetic text layer page.")
    else: c.drawImage(ImageReader(str(base/"diagram-a.png")),40,660,width=240,height=60)
    c.showPage()
    c.drawImage(ImageReader(str(base/"diagram-b.png")),40,660,width=240,height=60)
    c.showPage()
    c.save()
pdf("scan-only.pdf")
pdf("mixed.pdf",text=True)
