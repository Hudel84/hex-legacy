// Word wrap for more languages (v0.24):
// - Chinese: Phaser only breaks lines at spaces, Chinese has none. Lines may break between any two Chinese
//   characters, but not before closing punctuation (，。！？…) or after opening punctuation (（「《).
// - Any language: a single word wider than the wrap width (long Russian or Polish words in narrow cards) is split
//   with a hyphen instead of running over the edge. Other texts wrap exactly as before.
import Phaser from 'phaser';

const CJK = /[⺀-鿿豈-﫿　-〿＀-￯]/;
const NO_START = '，。、；：！？）」』》〉…—·％,.;:!?)]%';
const NO_END = '（「『《〈([';

interface Tok { s: string; sp: boolean; br?: boolean }

function tokens(line: string): Tok[] {
  const out: Tok[] = [];
  let buf = '';
  let sp = false;
  const push = () => { if (buf) { out.push({ s: buf, sp }); buf = ''; sp = false; } };
  for (const ch of line) {
    if (ch === ' ') { push(); sp = true; continue; }
    // closing punctuation sticks to what comes before it
    if (NO_START.includes(ch) && !sp && (buf || out.length)) {
      if (buf) buf += ch; else out[out.length - 1].s += ch;
      continue;
    }
    const last = buf[buf.length - 1];
    if (CJK.test(ch)) {
      if (buf && !NO_END.includes(last)) push();
      buf += ch;
      if (!NO_END.includes(ch)) push();
      continue;
    }
    if (buf && CJK.test(last) && !NO_END.includes(last)) push();
    buf += ch;
  }
  push();
  return out;
}

/** Split a word that is wider than the line into pieces that fit (a hyphen between Latin/Cyrillic pieces). */
function splitLong(tk: Tok, ctx: CanvasRenderingContext2D, width: number, ls: number): Tok[] {
  const measure = (s: string) => ctx.measureText(s).width + s.length * ls;
  if (measure(tk.s) <= width) return [tk];
  const out: Tok[] = [];
  let piece = '';
  for (const ch of tk.s) {
    const hy = CJK.test(ch) ? '' : '-';
    if (piece && measure(piece + ch + hy) > width) { out.push({ s: piece + (CJK.test(piece[piece.length - 1]) ? '' : '-'), sp: out.length ? false : tk.sp, br: out.length > 0 }); piece = ''; }
    piece += ch;
  }
  if (piece) out.push({ s: piece, sp: out.length ? false : tk.sp, br: out.length > 0 });
  return out;
}

export function cjkWrap(text: string, ctx: CanvasRenderingContext2D, width: number, letterSpacing = 0): string {
  const space = ctx.measureText(' ').width;
  return text.split(/\r?\n/).map((line) => {
    const lines: string[] = [];
    let cur = '';
    let w = 0;
    for (const tk of tokens(line).flatMap((x) => splitLong(x, ctx, width, letterSpacing))) {
      const tw = ctx.measureText(tk.s).width + tk.s.length * letterSpacing;
      if (tk.br && cur) { lines.push(cur); cur = tk.s; w = tw; continue; }
      const sw = tk.sp && cur ? space : 0;
      if (cur && w + sw + tw > width) { lines.push(cur); cur = tk.s; w = tw; continue; }
      cur += (sw ? ' ' : '') + tk.s;
      w += sw + tw;
    }
    lines.push(cur);
    return lines.join('\n');
  }).join('\n');
}

/** Install once before the game starts: both Phaser wrap modes use it for texts with Chinese characters. */
export function installCjkWrap(): void {
  type Wrap = (text: string, ctx: CanvasRenderingContext2D, width: number) => string;
  const proto = Phaser.GameObjects.Text.prototype as unknown as { basicWordWrap: Wrap; advancedWordWrap: Wrap; letterSpacing: number };
  for (const name of ['basicWordWrap', 'advancedWordWrap'] as const) {
    const orig = proto[name];
    proto[name] = function (this: { letterSpacing: number }, text: string, ctx: CanvasRenderingContext2D, width: number): string {
      const ls = this.letterSpacing ?? 0;
      if (CJK.test(text)) return cjkWrap(text, ctx, width, ls);
      const res = orig.call(this, text, ctx, width);
      // only lines that run over the edge (one word wider than the line) are wrapped again
      const lines = res.split('\n');
      if (lines.every((l) => ctx.measureText(l).width + l.length * ls <= width + 1)) return res;
      return lines.map((l) => (ctx.measureText(l).width + l.length * ls <= width + 1 ? l : cjkWrap(l, ctx, width, ls))).join('\n');
    };
  }
}
