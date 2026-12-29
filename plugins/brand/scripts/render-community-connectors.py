#!/usr/bin/env python3
"""Rebuild the original, locally hosted connector pictograms. No network or vendor art.
Requires Python 3, and rsvg-convert only when regenerating the PNG/ICO files.
The checked-in outputs do not require a renderer at build or runtime.
"""
import hashlib
import json
from pathlib import Path
import struct
import subprocess

# An icon depicts a task (mail, modelling, testing, etc.), not a supplier trademark.
# Stable filenames keep existing extension routes and cached records compatible.
glyphs = {
    'github.svg': ('Code repository', 'M5 5v14m0-7q11 0 13-7m-2 0h3v3 M8 17l3 2-3 2'),
    'teams.svg': ('Discussion', 'M3 5h14v9H8l-4 4v-4H3z M9 17h5l4 3v-3h3V9'),
    'outlook.svg': ('Mail', 'M3 6h18v13H3z M3 7l9 7 9-7'),
    'sharepoint.svg': ('Shared files', 'M3 7h7l2 3h9v10H3z M6 5h6l2 2h4 M9 15h6m-3-3v6'),
    'confluence.svg': ('Knowledge pages', 'M3 6q5-1 9 2 4-3 9-2v12q-5-1-9 2-4-3-9-2z M12 8v12 M6 10l3 1m6 0 3-1'),
    'creo.svg': ('Solid modelling', 'M3 8l9-5 9 5-9 5z M3 8v9l9 5 9-5V8 M12 13v9'),
    'kicad.png': ('Electronics layout', 'M6 6h12v12H6z M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3 M10 10h4v4h-4z'),
    'ptc.svg': ('Requirements trace', 'M3 4h7v5H3z M14 15h7v5h-7z M7 10v7h6 M15 5h5m-5 3h3'),
    'tessy.svg': ('Test suite', 'M4 4h16v16H4z M7 9l2 2 4-5m-5 9h9'),
    'vector.svg': ('Signal capture', 'M3 19h18 M3 13h4V6h4v10h4V9h6'),
    'simulia-mark.png': ('Mechanical simulation', 'M4 19l3-13 5 4 5-5 3 14z M4 19l8-9 8 9m-13-13 2 12m8-13-2 13'),
    'ansa.svg': ('Mesh preparation', 'M3 7l9-3 9 3-4 12H7z M3 7l14 12m4-12L7 19m5-15v10'),
    'ansys.png': ('Numerical analysis', 'M4 4v16h16 M6 16l4-7 4 4 5-8'),
    'pyansys.png': ('Analysis scripting', 'M7 5L2 12l5 7m10-14 5 7-5 7 M14 4l-4 16'),
    'lammps.png': ('Particle dynamics', 'M5 7l7-3 7 8-7 8-7-3z M5 7l14 5-14 5m7-13v16'),
    'ovito.png': ('Particle visualization', 'M3 12q9-12 18 0-9 12-18 0z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z'),
    'freecad.svg': ('Parametric geometry', 'M3 18l8-13 9 13z M3 21h17m-17-2v3m17-3v3 M9 12h5'),
    'elmer.png': ('Field solver', 'M3 5q7 8 18 0M3 12q7 8 18 0M3 19q7 6 18 0'),
    'paraview.png': ('Scientific visualization', 'M3 18l7-13 5 9 3-5 4 9 M3 21h18 M6 14h3m4-4h2'),
    'peridigm.png': ('Material interactions', 'M4 7l8-3 8 3-3 10-8 3-5-5z M4 7l13 10m3-10L9 20m3-16-1 7'),
    'matlab.png': ('Numerical computing', 'M4 5h3M4 5v14h3m10-14h3v14h-3 M8 9h2m4 0h2m-8 6h2m4 0h2'),
    'adams.png': ('Multibody motion', 'M4 18l5-11 10 9 M6 19H2m14-3h5 M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0z'),
    'hyperworks-icon.png': ('Engineering analysis', 'M3 6h18v12H3z M6 14l4-4 3 2 4-4 M8 21h8'),
    'comsol.ico': ('Coupled fields', 'M3 7q4-4 9 0t9 0M3 12q4 4 9 0t9 0M3 17q4-4 9 0t9 0'),
    'enterprise-architect.ico': ('Architecture diagrams', 'M9 3h6v4H9z M3 16h6v5H3z M15 16h6v5h-6z M12 7v4m-6 4v-4h12v4'),
}
# One aligned family; the line color plus the fixed pale tile works in dark and light host themes.
def svg(path):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">'
            '<rect x="1" y="1" width="30" height="30" rx="7" fill="#e7f1ed"/>'
            '<path transform="translate(4 4)" fill="none" stroke="#245747" stroke-width="1.6" '
            'stroke-linecap="round" stroke-linejoin="round" d="'+path+'"/></svg>\n').encode()

def main():
    out=Path(__file__).resolve().parents[1]/'assets'/'connectors'
    roster=[]
    for name,(label,path) in sorted(glyphs.items()):
        data=svg(path)
        if not name.endswith('.svg'):
            png=subprocess.run(['rsvg-convert','--format','png','--width','64','--height','64'],input=data,capture_output=True,check=True).stdout
            assert png.startswith(b'\x89PNG\r\n\x1a\n')
            data=png if name.endswith('.png') else struct.pack('<HHHBBBBHHII',0,1,1,64,64,0,0,1,32,len(png),22)+png
        (out/name).write_bytes(data)
        roster.append({'file':name,'label':label,'owner':'PAIR contributors','license':'MIT','markType':'community schematic','sha256':hashlib.sha256(data).hexdigest()})
    assert len(roster)==25
    (out/'sources.json').write_text(json.dumps({'schema':1,'scope':'Original PAIR Community tool-category illustrations. Filenames identify compatibility slots; they do not contain official logos or imply endorsement or an installed connector.','assets':roster},indent=2,ensure_ascii=False)+'\n')
if __name__=='__main__': main()
