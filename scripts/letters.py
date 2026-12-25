"""Writes api/_lib/seo/letters.ts: the outlines of the letters that pictures made by the server are written with.

The server has no fonts, so a picture carries its letters as shapes. Run it again only to add characters:
    pip install fonttools brotli && python3 scripts/letters.py <folder with inter-latin-900-normal.woff2>
Schibsted Grotesk (the site's typeface) comes from node_modules; Inter Black only draws the word DESCU. Both are under the SIL Open Font License.
"""
import sys
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FILES = 'node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-{}-wght-normal.woff2'
TEXT = ''.join(chr(c) for c in range(0x20, 0x7f)) + ''.join(chr(c) for c in range(0xa1, 0x100) if c != 0xad) + '–—‘’“”…•€™'


class Path(BasePen):
    """Whole numbers, relative steps, y downwards: about a third of the usual size."""

    def __init__(self, glyphs, scale):
        super().__init__(glyphs)
        self.out, self.at, self.scale = [], (0, 0), scale

    def _to(self, p):
        x, y = round(p[0] * self.scale), round(-p[1] * self.scale)
        return x, y

    def _step(self, letter, *points):
        said = []
        for p in points:
            x, y = self._to(p)
            said += [x - self.at[0], y - self.at[1]]
        self.at = self._to(points[-1])
        self.out.append(letter + ' '.join(map(str, said)).replace(' -', '-'))

    def _moveTo(self, p): self._step('m', p); self.start = self.at
    def _lineTo(self, p): self._step('l', p)
    def _curveToOne(self, a, b, c): self._step('c', a, b, c)
    def _qCurveToOne(self, a, b): self._step('q', a, b)
    def _closePath(self): self.out.append('z'); self.at = self.start


def letters(font, chars):
    names, glyphs, scale = font.getBestCmap(), font.getGlyphSet(), 1000 / font['head'].unitsPerEm
    found = {}
    for ch in chars:
        name = names.get(ord(ch))
        if not name:
            continue
        pen = Path(glyphs, scale)
        glyphs[name].draw(pen)
        found[ch] = (round(font['hmtx'][name][0] * scale), ''.join(pen.out))
    return found


def variable(weight):
    found = {}
    for part in ('latin-ext', 'latin'):
        found.update(letters(instantiateVariableFont(TTFont(FILES.format(part)), {'wght': weight}), TEXT))
    return found


def ts(found):
    quote = lambda s: "'" + s.replace('\\', '\\\\').replace("'", "\\'") + "'"
    return '{\n' + ''.join(f'    {quote(c)}: [{w}, {quote(d)}],\n' for c, (w, d) in sorted(found.items())) + '}'


inter = TTFont(sys.argv[1] + '/inter-latin-900-normal.woff2')
with open('api/_lib/seo/letters.ts', 'w') as f:
    f.write('/** Outlines of letters, a thousand units to the em: width, then shape. Written by scripts/letters.py; not by hand. */\n'
            'export type Letters = Record<string, readonly [number, string]>;\n'
            f'export const BOLD: Letters = {ts(variable(700))};\n'
            f'export const REGULAR: Letters = {ts(variable(500))};\n'
            f"/** Only for the word DESCU, which keeps the heavy face it has always had. */\nexport const BLACK: Letters = {ts(letters(inter, 'DESCU'))};\n")
print('ok')
