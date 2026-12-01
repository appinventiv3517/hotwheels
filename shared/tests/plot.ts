// Dev tool: render a track layout to SVG (top view + side profile) and print diagnostics.
import { writeFileSync } from 'node:fs';
import { Track } from '../track/track';
import { TRACK_LIST } from '../configs/tracks';
import { vdist } from '../math/vec';

const out = process.argv[2] ?? '/tmp/tracks';
for (const def of TRACK_LIST) {
  const t = new Track(def);
  const b = t.bounds;
  const pad = 40, W = 900;
  const sx = Math.min(W / (b.maxX - b.minX + pad * 2), 900 / (b.maxZ - b.minZ + pad * 2));
  const H = (b.maxZ - b.minZ + pad * 2) * sx;
  const X = (x: number) => (x - b.minX + pad) * sx, Z = (z: number) => (z - b.minZ + pad) * sx;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 260}" style="background:#111">`;
  for (let i = 0; i < t.n; i += 2) {
    const p = t.p(i), q = t.p(i + 2);
    const hue = 30 + (p.y / 80) * 200;
    const col = t.gap[i] ? '#fff' : t.inverted[i] ? '#f0f' : `hsl(${hue},90%,55%)`;
    svg += `<line x1="${X(p.x)}" y1="${Z(p.z)}" x2="${X(q.x)}" y2="${Z(q.z)}" stroke="${col}" stroke-width="${Math.max(1, t.width[i] * sx)}" stroke-opacity="0.6"/>`;
  }
  for (const s of t.sections) { const p = t.worldPos(s.s0, 0); svg += `<text x="${X(p.x)}" y="${Z(p.z)}" fill="#fff" font-size="11">${s.label}</text>`; }
  for (const c of t.checkpoints) { const p = t.worldPos(c.s, 0); svg += `<circle cx="${X(p.x)}" cy="${Z(p.z)}" r="5" fill="${c.kind === 'finish' ? '#0f0' : '#08f'}"/>`; }
  const sy = 2;
  for (let i = 0; i < t.n; i += 2) {
    const x = (i / t.n) * W;
    svg += `<rect x="${x}" y="${H + 240 - t.p(i).y * sy}" width="2" height="2" fill="${t.safe[i] ? '#0f0' : '#f80'}"/>`;
  }
  svg += '</svg>';
  writeFileSync(`${out}-${def.id}.svg`, svg);
  // diagnostics: self-intersection clearance
  let worst = Infinity, where = '';
  for (let i = 0; i < t.n; i += 3) {
    for (let j = i + 60; j < t.n; j += 3) {
      if (t.n - j + i < 60) continue;
      if (t.gap[i] || t.gap[j]) continue;
      const d = vdist(t.p(i), t.p(j));
      if (d < worst) { worst = d; where = `${i}@${t.sectionAt(i)?.label} vs ${j}@${t.sectionAt(j)?.label}`; }
    }
  }
  console.log(`${def.id}: length=${t.length.toFixed(0)} cps=${t.checkpoints.length} boosters=${t.boosters.length} y=[${b.minY.toFixed(1)},${b.maxY.toFixed(1)}] minClearance=${worst.toFixed(1)} (${where})`);
  console.log('  sections:', t.sections.map((s) => `${s.label}@${s.s0.toFixed(0)}`).join(', '));
}
