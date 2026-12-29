#!/usr/bin/env python3
"""Render the community artwork for the legacy public image routes; no external graphics."""
from pathlib import Path
from shutil import which
from subprocess import run
root = Path(__file__).resolve().parents[1] / 'assets'
def render(source, target, width, height):
    # Exactly sized transparent PNG; SVG viewBox + default xMidYMid meet preserves aspect.
    import xml.etree.ElementTree as ET
    s = ET.fromstring((root / source).read_bytes()); s.set('width', str(width)); s.set('height', str(height))
    s.set('preserveAspectRatio', 'xMidYMid meet')
    run([which('rsvg-convert') or 'rsvg-convert', '-o', str(root / target)], input=ET.tostring(s), check=True)
render('seal-micro-light.svg', 'logo-v.png', 1254, 1254)
for theme, suffix in [('light',''),('dark','-dark')]:
    render(f'signature-{theme}.svg', f'pair-first-logo{suffix}.png', 1317, 388)
    render(f'seal-micro-{theme}.svg', f'pair-first-icon{suffix}.png', 422, 368)
