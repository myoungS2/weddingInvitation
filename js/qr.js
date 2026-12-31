/* QR 코드 만들기 (편집기 전용)
   글자를 바이트 방식, 오류 복원 수준 M으로 담습니다. 버전 1~10(약 210바이트)까지 지원해 청첩장 주소에는 충분합니다.
   QR.matrix(text) → true(검은 칸)/false 의 2차원 배열, QR.svg(text, { shape: 'square' | 'heart', color }) → SVG 문자열 */
(function () {
  'use strict';

  // 버전별 [전체 코드워드 수, 블록당 오류 정정 코드워드 수, 블록 수]
  const VER = [null, [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4], [196, 18, 4], [242, 22, 4], [292, 22, 5], [346, 26, 5]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  // GF(256) 곱셈 (기약 다항식 0x11d)
  function mul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) { r[j] = mul(r[j], root); if (j + 1 < degree) r[j] ^= r[j + 1]; }
      root = mul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = new Array(div.length).fill(0);
    for (const b of data) {
      const f = b ^ r.shift();
      r.push(0);
      div.forEach((c, i) => { r[i] ^= mul(c, f); });
    }
    return r;
  }

  function matrix(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let ver = 0, dataLen = 0;
    for (let v = 1; v <= 10; v++) {
      const [total, ec, blocks] = VER[v];
      const cap = total - ec * blocks;
      if (bytes.length <= Math.floor((cap * 8 - 4 - (v < 10 ? 8 : 16)) / 8)) { ver = v; dataLen = cap; break; }
    }
    if (!ver) throw new Error('주소가 너무 깁니다');
    const [total, ecLen, nBlocks] = VER[ver];
    const size = ver * 4 + 17;

    // 1) 데이터 비트열
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(4, 4); push(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach((b) => push(b, 8));
    push(0, Math.min(4, dataLen * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; data.length < dataLen; pad ^= 0xec ^ 0x11) data.push(pad);

    // 2) 블록으로 나눠 오류 정정 코드를 붙이고 번갈아 섞습니다
    const shortLen = Math.floor(total / nBlocks) - ecLen, nShort = nBlocks - (total % nBlocks);
    const div = rsDivisor(ecLen), blocks = [];
    for (let i = 0, k = 0; i < nBlocks; i++) {
      const len = shortLen + (i < nShort ? 0 : 1);
      const d = data.slice(k, k + len); k += len;
      blocks.push({ d, e: rsRemainder(d, div) });
    }
    const out = [];
    for (let i = 0; i <= shortLen; i++) blocks.forEach((b) => { if (i < b.d.length) out.push(b.d[i]); });
    for (let i = 0; i < ecLen; i++) blocks.forEach((b) => out.push(b.e[i]));

    // 3) 기능 무늬
    const m = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, on) => { m[y][x] = !!on; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const al = ALIGN[ver];
    al.forEach((cy, i) => al.forEach((cx, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const drawFormat = (mask) => {
      let rem = mask; // 오류 복원 수준 M의 표시 비트는 00
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((mask << 10) | rem) ^ 0x5412, bit = (i) => ((b >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const b = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) !== 0, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, on); set(c, a, on); }
    }

    // 4) 데이터를 지그재그로 채웁니다
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && k < out.length * 8) { m[y][x] = ((out[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0; k++; }
      }
    }

    // 5) 마스크: 여덟 가지를 모두 입혀 보고 가장 읽기 좋은 것을 고릅니다
    const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
    const apply = (i) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASK[i](x, y)) m[y][x] = !m[y][x]; };
    const penalty = () => {
      let p = 0, dark = 0;
      const line = (get) => {
        for (let a = 0; a < size; a++) {
          let run = 1, str = get(a, 0) ? '1' : '0';
          for (let b = 1; b < size; b++) {
            str += get(a, b) ? '1' : '0';
            if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
          }
          for (const pat of ['10111010000', '00001011101']) for (let i = str.indexOf(pat); i >= 0; i = str.indexOf(pat, i + 1)) p += 40;
        }
      };
      line((a, b) => m[a][b]); line((a, b) => m[b][a]);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (m[y][x]) dark++;
        if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
      }
      return p + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
    };
    let best = 0, bestP = Infinity;
    for (let i = 0; i < 8; i++) { apply(i); drawFormat(i); const p = penalty(); if (p < bestP) { bestP = p; best = i; } apply(i); }
    apply(best); drawFormat(best);
    return m;
  }

  // 하트 안쪽인지 (x, y는 -1.3~1.3 근처, y는 위가 +)
  const inHeart = (x, y) => { const a = x * x + y * y - 1; return a * a * a - x * x * y * y * y <= 0; };

  // 칸 배열을 돌려줍니다: 사각형은 QR 그대로(둘레 여백 포함), 하트는 QR 둘레를 점으로 채워 하트 모양으로 만듭니다
  function cells(text, shape) {
    const q = matrix(text), n = q.length;
    if (shape !== 'heart') {
      const pad = 3, g = n + pad * 2;
      return Array.from({ length: g }, (_, y) => Array.from({ length: g }, (_, x) => (y >= pad && y < pad + n && x >= pad && x < pad + n ? q[y - pad][x - pad] : false)));
    }
    const quiet = 2, need = n + quiet * 2;
    for (let g = Math.ceil(need * 1.6); g < need * 4; g++) {
      const at = (i) => ((i + 0.5) / g) * 2.6 - 1.3; // 칸 가운데의 하트 좌표
      const inside = (x, y) => inHeart(at(x), -(at(y) - 0.12)); // 하트를 살짝 아래로
      const x0 = Math.round((g - need) / 2);
      let y0 = -1;
      for (let y = 0; y + need <= g && y0 < 0; y++) {
        const ok = inside(x0, y) && inside(x0 + need - 1, y) && inside(x0, y + need - 1) && inside(x0 + need - 1, y + need - 1);
        if (ok) y0 = y;
      }
      if (y0 < 0) continue;
      // 여유가 있으면 세로로 가운데쯤에 둡니다
      let y1 = y0;
      while (y1 + 1 + need <= g && inside(x0, y1 + need) && inside(x0 + need - 1, y1 + need)) y1++;
      const top = Math.round((y0 + y1) / 2);
      let seed = 7;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      return Array.from({ length: g }, (_, y) => Array.from({ length: g }, (_, x) => {
        const qx = x - x0 - quiet, qy = y - top - quiet;
        if (qx >= 0 && qx < n && qy >= 0 && qy < n) return q[qy][qx];
        if (qx >= -quiet && qx < n + quiet && qy >= -quiet && qy < n + quiet) return false; // QR 둘레 여백
        return inside(x, y) && rnd() < 0.5;
      }));
    }
    return cells(text, 'square');
  }

  function svg(text, o) {
    o = o || {};
    const c = cells(text, o.shape), g = c.length;
    let d = '';
    c.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g} ${g}" shape-rendering="crispEdges"><rect width="${g}" height="${g}" fill="#fff"/><path d="${d}" fill="${o.color || '#111'}"/></svg>`;
  }

  const api = { matrix, cells, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.QR = api;
})();
