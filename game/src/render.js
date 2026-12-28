// MORPHWING renderer: chase camera over a projected heightfield sea.
// Everything is drawn from the live sim state — islands, rings, strips,
// rafts, thermals, traffic — and the aircraft silhouette is built from the
// actual interpolated wing geometry, so a morph reads in a single frame.

import { terrainHeight } from './world.js';
import { wingState, FORMS, clamp } from './flight.js';

function lerp(a, b, t) { return a + (b - a) * t; }
function mixColor(c1, c2, t) {
  return [0, 1, 2].map((i) => Math.round(lerp(c1[i], c2[i], t)));
}
function css(c, a = 1) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

// Sky palettes keyed by dayPhase: 0 dawn, 0.3 noon, 0.62 dusk, 0.85 night.
const SKY = [
  { top: [58, 84, 140], mid: [240, 166, 110], low: [255, 205, 150], sea: [38, 92, 120], sun: [255, 190, 110] },
  { top: [42, 118, 196], mid: [120, 190, 235], low: [205, 238, 250], sea: [22, 110, 150], sun: [255, 246, 200] },
  { top: [44, 52, 110], mid: [214, 110, 92], low: [255, 170, 105], sea: [30, 70, 105], sun: [255, 140, 80] },
  { top: [8, 14, 38], mid: [22, 34, 72], low: [44, 58, 102], sea: [10, 30, 58], sun: [220, 230, 255] },
];
export function skyAt(dayPhase, storm) {
  const stops = [0, 0.3, 0.62, 0.85, 1];
  let i = 0;
  while (i < 3 && dayPhase > stops[i + 1]) i++;
  const t = clamp((dayPhase - stops[i]) / (stops[i + 1] - stops[i]), 0, 1);
  const a = SKY[i], b = SKY[(i + 1) % 4];
  const out = {};
  for (const k of ['top', 'mid', 'low', 'sea', 'sun']) {
    out[k] = mixColor(a[k], b[k], t);
    if (storm > 0) out[k] = mixColor(out[k], [52, 58, 68], storm * 0.72);
  }
  out.dark = clamp((dayPhase - 0.66) / 0.2, 0, 1) * (dayPhase < 0.98 ? 1 : 0.4);
  return out;
}

export function makeProjector(W, H, plane) {
  const focal = H * 1.05;
  const fx = Math.sin(plane.heading), fy = Math.cos(plane.heading);
  const rx = Math.cos(plane.heading), ry = -Math.sin(plane.heading);
  const horizon = H * 0.46 + plane.pitch * H * 0.55;
  return {
    horizon, focal,
    project(x, y, z) {
      const dx = x - plane.x, dy = y - plane.y;
      const fwd = dx * fx + dy * fy;
      const right = dx * rx + dy * ry;
      if (fwd < 8) return null;
      return {
        x: W / 2 + (right / fwd) * focal,
        y: horizon + ((plane.alt - z) / fwd) * focal,
        fwd, scale: focal / fwd,
      };
    },
    groundPoint(dist, rightFrac) {
      return {
        x: plane.x + fx * dist + rx * rightFrac * dist,
        y: plane.y + fy * dist + ry * rightFrac * dist,
      };
    },
  };
}

function drawSky(ctx, W, H, sky, plane, time, storm) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, css(sky.top));
  g.addColorStop(0.55, css(sky.mid));
  g.addColorStop(1, css(sky.low));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun / moon, drifting with heading so turns feel real.
  const sunAng = -plane.heading + 0.7;
  const sx = W / 2 + Math.sin(sunAng) * W * 0.42;
  const sy = H * (0.16 + sky.dark * 0.05);
  if (Math.cos(sunAng) > -0.25 && storm < 0.75) {
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, H * 0.34);
    glow.addColorStop(0, css(sky.sun, 0.85));
    glow.addColorStop(0.18, css(sky.sun, 0.32));
    glow.addColorStop(1, css(sky.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sx - H * 0.34, sy - H * 0.34, H * 0.68, H * 0.68);
    ctx.fillStyle = css(sky.sun);
    ctx.beginPath(); ctx.arc(sx, sy, sky.dark > 0.5 ? 17 : 24, 0, 7); ctx.fill();
    if (sky.dark > 0.5) { // crescent bite
      ctx.fillStyle = css(sky.top);
      ctx.beginPath(); ctx.arc(sx + 9, sy - 5, 15, 0, 7); ctx.fill();
    }
  }
  if (sky.dark > 0.25 && storm < 0.6) { // stars
    ctx.fillStyle = `rgba(255,255,255,${0.75 * sky.dark})`;
    for (let i = 0; i < 130; i++) {
      const px = ((i * 733 + Math.floor(-plane.heading * 320)) % W + W) % W;
      const py = (i * 389) % Math.floor(H * 0.44);
      ctx.fillRect(px, py, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1);
    }
  }
  // Far ridge silhouettes, two parallax layers.
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = css(mixColor(sky.mid, sky.top, 0.35 + layer * 0.3), 0.5 + layer * 0.28);
    ctx.beginPath();
    ctx.moveTo(0, H * 0.52);
    for (let px = 0; px <= W; px += 26) {
      const n = Math.sin(px * 0.006 + plane.heading * (2.2 + layer) + layer * 9)
        + 0.55 * Math.sin(px * 0.017 - plane.heading * 3.1 + layer * 4);
      ctx.lineTo(px, H * (0.485 - layer * 0.035) - Math.max(0, n) * H * (0.045 - layer * 0.014));
    }
    ctx.lineTo(W, H * 0.52); ctx.closePath(); ctx.fill();
  }
}

function terrainColor(h, slope, sky, dist, jitter = 1) {
  let c;
  if (h < 1.5) c = sky.sea;
  else if (h < 7) c = [232, 205, 150];            // sand
  else if (h < 55) c = [86, 158, 84];             // grass
  else if (h < 130) c = [58, 122, 70];            // forest
  else if (h < 240) c = [112, 104, 96];           // rock
  else c = [238, 242, 248];                       // snow cap
  const shade = clamp(1 - slope * 0.55, 0.55, 1.12);
  c = c.map((v) => clamp(Math.round(v * shade * jitter * (1 - sky.dark * 0.55)), 0, 255));
  const haze = clamp(dist / 9500, 0, 0.82);
  return css(mixColor(c, sky.low, haze));
}

function drawTerrain(ctx, W, H, world, plane, proj, sky, time) {
  const rows = [];
  for (let d = 50; d < 9800; d *= 1.17) rows.push(d);
  const cols = 37;
  const grid = rows.map((dist) => {
    const row = [];
    for (let i = 0; i < cols; i++) {
      const frac = -1.55 + (i / (cols - 1)) * 3.1;
      const gp = proj.groundPoint(dist, frac);
      const h = terrainHeight(world, gp.x, gp.y);
      row.push({ ...proj.project(gp.x, gp.y, Math.max(h, 0)), h, dist, wx: gp.x, wy: gp.y });
    }
    return row;
  });
  const seaGrad = ctx.createLinearGradient(0, proj.horizon, 0, H);
  seaGrad.addColorStop(0, css(mixColor(sky.sea, sky.low, 0.55)));
  seaGrad.addColorStop(1, css(sky.sea));
  ctx.fillStyle = seaGrad;
  ctx.fillRect(-W * 0.3, proj.horizon - 2, W * 1.6, H - proj.horizon + 4);
  // Far to near so nearer ground paints over.
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let i = 0; i < cols - 1; i++) {
      const a = grid[r][i], b = grid[r][i + 1], c = grid[r + 1][i + 1], d = grid[r + 1][i];
      if (!a || !b || !c || !d) continue;
      const hAvg = (a.h + b.h + c.h + d.h) / 4;
      const slope = Math.abs(a.h - c.h) / Math.max(a.dist * 0.24, 1);
      const hash = Math.sin((Math.round(a.wx / 210) * 37.7 + Math.round(a.wy / 210) * 17.3) * 12.9898) * 43758.5453;
      const jitter = 0.92 + (hash - Math.floor(hash)) * 0.16;
      ctx.fillStyle = terrainColor(hAvg, slope, sky, a.dist, jitter);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      if (hAvg < 1.5 && a.dist < 2600 && ((i + r) % 3 === 0)) {
        // Sun glitter on the sea.
        ctx.fillStyle = `rgba(255,255,240,${0.10 + 0.08 * Math.sin(time * 2.4 + i * 1.7 + r)})`;
        ctx.fillRect((a.x + c.x) / 2 - 7, (a.y + c.y) / 2, 14, 1.6);
      }
    }
  }
}

function drawRunways(ctx, world, plane, proj, sky, time) {
  for (const rw of world.runways) {
    const fx = Math.sin(rw.heading), fy = Math.cos(rw.heading);
    const rx = Math.cos(rw.heading), ry = -Math.sin(rw.heading);
    const corner = (along, across) => {
      const x = rw.x + fx * along + rx * across;
      const y = rw.y + fy * along + ry * across;
      return proj.project(x, y, Math.max(terrainHeight(world, x, y), 2));
    };
    const pts = [corner(-rw.length / 2, -rw.width / 2), corner(-rw.length / 2, rw.width / 2),
      corner(rw.length / 2, rw.width / 2), corner(rw.length / 2, -rw.width / 2)];
    if (pts.some((p) => !p) || pts[0].fwd > 9000) continue;
    ctx.fillStyle = sky.dark > 0.4 ? '#2c3038' : '#3d434c';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
    // Centreline dashes + threshold bars.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, pts[0].scale * 1.6);
    ctx.setLineDash([pts[0].scale * 14, pts[0].scale * 11]);
    const c1 = corner(-rw.length / 2 + 30, 0), c2 = corner(rw.length / 2 - 30, 0);
    if (c1 && c2) { ctx.beginPath(); ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y); ctx.stroke(); }
    ctx.setLineDash([]);
    if (rw.lit) { // edge lights, the night/storm beacon
      for (let s = -1; s <= 1; s += 0.2) {
        for (const side of [-1, 1]) {
          const p = corner(s * rw.length / 2, side * rw.width / 2);
          if (!p) continue;
          const tw = 0.65 + 0.35 * Math.sin(time * 3 + s * 9);
          ctx.fillStyle = `rgba(255,214,120,${(0.35 + sky.dark * 0.65) * tw})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 1.5), 0, 7); ctx.fill();
        }
      }
    }
  }
}

function drawRings(ctx, leg, plane, proj, time) {
  if (!leg || !leg.rings) return;
  leg.rings.forEach((ring, i) => {
    const p = proj.project(ring.x, ring.y, ring.alt);
    if (!p || p.fwd > 7000) return;
    const r = Math.max(4, ring.radius * p.scale);
    const isNext = i === leg.progress;
    const passed = i < leg.progress;
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.strokeStyle = passed ? 'rgba(90,220,140,0.55)'
      : isNext ? `rgba(255,197,61,${0.8 + 0.2 * Math.sin(time * 6)})` : 'rgba(120,220,255,0.75)';
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1, r * 0.03);
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.86, 0, 7); ctx.stroke();
    if (isNext) { // chevrons point the way through
      ctx.fillStyle = '#ffc53d';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + s * (r + 14), p.y - 9);
        ctx.lineTo(p.x + s * (r + 26), p.y);
        ctx.lineTo(p.x + s * (r + 14), p.y + 9);
        ctx.closePath(); ctx.fill();
      }
    }
  });
}

function drawWorldObjects(ctx, state, proj, sky, time) {
  const { world, leg, crate } = state;
  // Thermals: translucent rising spirals.
  for (const th of world.thermals) {
    const base = proj.project(th.x, th.y, 0);
    if (!base || base.fwd > 6500) continue;
    const top = proj.project(th.x, th.y, 780);
    if (!top) continue;
    const w = th.radius * base.scale * 0.8;
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(140,240,230,0)');
    grad.addColorStop(1, 'rgba(140,240,230,0.16)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y); ctx.lineTo(top.x - w * 0.4, top.y);
    ctx.lineTo(top.x + w * 0.4, top.y); ctx.lineTo(base.x + w, base.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(160,250,240,0.4)';
    for (let i = 0; i < 3; i++) {
      const t = ((time * 0.14 + i / 3) % 1);
      const y = lerp(base.y, top.y, t);
      const rw = w * (1 - t * 0.55) * (0.55 + 0.2 * Math.sin(time * 2 + i * 2.1));
      ctx.beginPath(); ctx.ellipse(base.x, y, rw, rw * 0.16, 0, 0, 7); ctx.stroke();
    }
  }
  // Rescue rafts with orange flare smoke.
  for (const raft of world.rafts) {
    if (raft.rescued) continue;
    const p = proj.project(raft.x, raft.y, 2);
    if (!p || p.fwd > 6000) continue;
    const s = Math.max(2, p.scale * 12);
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 1.5, s * 0.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.fillRect(p.x - s * 0.16, p.y - s * 1.15, s * 0.32, s * 0.8);
    for (let i = 0; i < 4; i++) {
      const t = (time * 0.5 + i * 0.25 + raft.phase) % 1;
      ctx.fillStyle = `rgba(255,120,60,${0.5 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(p.x + t * s * 2.2, p.y - t * s * 4.4, s * (0.35 + t * 0.8), 0, 7);
      ctx.fill();
    }
  }
  // Cargo flare / drop target.
  if (leg && leg.kind.id === 'cargo' && !leg.done) {
    const p = proj.project(leg.x, leg.y, Math.max(terrainHeight(world, leg.x, leg.y), 2));
    if (p && p.fwd < 6000) {
      const r = Math.max(5, 55 * p.scale);
      ctx.strokeStyle = `rgba(255,90,90,${0.7 + 0.3 * Math.sin(time * 5)})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.55, r * 0.19, 0, 0, 7); ctx.stroke();
    }
  }
  if (crate && crate.active) {
    const p = proj.project(crate.x, crate.y, crate.alt);
    if (p) {
      const s = Math.max(3, p.scale * 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.7, p.y - s * 2.2); ctx.lineTo(p.x, p.y);
      ctx.lineTo(p.x + s * 1.7, p.y - s * 2.2); ctx.stroke();
      ctx.fillStyle = '#e8b34b';
      ctx.beginPath(); ctx.arc(p.x, p.y - s * 2.2, s * 1.8, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(p.x - s * 0.6, p.y, s * 1.2, s * 1.1);
    }
  }
}

function drawClouds(ctx, state, proj, sky, time) {
  const { clouds, storm } = state;
  for (const cloud of clouds) {
    const p = proj.project(cloud.x, cloud.y, cloud.alt);
    if (!p || p.fwd > 9000 || p.fwd < 130) continue;
    const w = cloud.size * p.scale;
    if (w < 6) continue;
    const shade = storm > 0.4 ? [70, 74, 84] : mixColor([255, 255, 255], sky.low, sky.dark * 0.7);
    ctx.fillStyle = css(shade, cloud.alpha * (storm > 0.4 ? 0.9 : 0.78));
    ctx.beginPath();
    const bumps = 6;
    for (let i = 0; i <= bumps; i++) {
      const bx = p.x - w + (i / bumps) * w * 2;
      const by = p.y - Math.sin((i / bumps) * Math.PI) * w * 0.34
        - Math.sin(cloud.seed + i * 1.7) * w * 0.05;
      if (i === 0) ctx.moveTo(bx, by);
      else ctx.quadraticCurveTo(bx - w / bumps, by - w * 0.16, bx, by);
    }
    ctx.lineTo(p.x + w, p.y + w * 0.14);
    ctx.quadraticCurveTo(p.x, p.y + w * 0.3, p.x - w, p.y + w * 0.14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = css(mixColor(shade, [90, 110, 140], 0.4), cloud.alpha * 0.45);
    ctx.beginPath(); ctx.ellipse(p.x, p.y + w * 0.13, w * 0.86, w * 0.1, 0, 0, 7); ctx.fill();
  }
}

function drawTrafficAndBirds(ctx, state, proj, time) {
  for (const bird of state.birds) {
    const p = proj.project(bird.x, bird.y, bird.alt);
    if (!p || p.fwd > 2400) continue;
    const s = Math.max(2, p.scale * 2.4);
    const flap = Math.sin(time * 9 + bird.phase) * s * 0.8;
    ctx.strokeStyle = 'rgba(30,40,55,0.85)';
    ctx.lineWidth = Math.max(1, s * 0.16);
    ctx.beginPath();
    ctx.moveTo(p.x - s * 1.6, p.y - flap);
    ctx.quadraticCurveTo(p.x, p.y + s * 0.3, p.x + s * 1.6, p.y - flap);
    ctx.stroke();
  }
  const t = state.traffic;
  if (t) {
    const p = proj.project(t.x, t.y, t.alt);
    if (p && p.fwd < 7000 && p.fwd > 60) {
      const s = clamp(p.scale * 16, 3, 90);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(time * 0.5) * 0.18);
      ctx.fillStyle = '#e8edf2';
      ctx.beginPath(); // distant morphwing, glider form
      ctx.moveTo(-s * 2.6, s * 0.28); ctx.lineTo(-s * 0.2, -s * 0.1);
      ctx.lineTo(s * 0.2, -s * 0.1); ctx.lineTo(s * 2.6, s * 0.28);
      ctx.lineTo(s * 0.24, s * 0.34); ctx.lineTo(-s * 0.24, s * 0.34);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff7847';
      ctx.fillRect(-s * 0.09, -s * 0.52, s * 0.18, s * 0.5);
      if (Math.sin(time * 7) > 0.6) {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
  }
}

// The aircraft itself: segmented morphing wings with visible hinge servos.
export function drawPlane(ctx, W, H, plane, time, sky) {
  const wing = wingState(plane);
  const cx = W / 2, cy = H * 0.635;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.62);
  const squash = 1 - Math.abs(plane.pitch) * 0.35;
  ctx.scale(1, squash);

  const halfSpan = 46 + wing.span * 13.5;         // px, glider ~286, dart ~173
  const sweepBack = wing.sweep * 118;             // tip trails behind root
  const chordPx = wing.chord * 30;
  const droop = wing.flap * 17;                   // STOL flaps hang down

  // Exhaust shimmer + contrails from the tips.
  if (plane.speed > 60) {
    ctx.strokeStyle = `rgba(255,255,255,${clamp((plane.speed - 60) / 220, 0, 0.4)})`;
    ctx.lineWidth = 3;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * halfSpan, sweepBack * 0.82 + droop * 0.4);
      ctx.quadraticCurveTo(s * (halfSpan + 26), sweepBack + 66, s * (halfSpan + 8), sweepBack + 168);
      ctx.stroke();
    }
  }

  for (const side of [-1, 1]) {
    // Three wing segments; hinges at 38% and 72% span fold visibly mid-morph.
    const seg = [0, 0.38, 0.72, 1];
    const pts = seg.map((t) => ({
      x: side * (26 + (halfSpan - 26) * t),
      y: -6 + sweepBack * Math.pow(t, 1.35) + droop * t * t
        + (wing.morphing ? Math.sin(t * Math.PI) * -14 * Math.sin(wing.morphT * Math.PI) : 0),
      c: chordPx * (1 - t * 0.55),
    }));
    for (let i = 0; i < 3; i++) {
      const a = pts[i], b = pts[i + 1];
      const grad = ctx.createLinearGradient(a.x, a.y - a.c / 2, a.x, a.y + a.c / 2);
      grad.addColorStop(0, '#f4f7fa');
      grad.addColorStop(0.55, '#c9d4df');
      grad.addColorStop(1, '#8fa2b5');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - a.c / 2);
      ctx.lineTo(b.x, b.y - b.c / 2);
      ctx.lineTo(b.x, b.y + b.c / 2);
      ctx.lineTo(a.x, a.y + a.c / 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,55,75,0.35)';
      ctx.lineWidth = 1; ctx.stroke();
      // Accent stripe in the active form's colour.
      ctx.fillStyle = wing.accent;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + a.c * 0.18);
      ctx.lineTo(b.x, b.y + b.c * 0.18);
      ctx.lineTo(b.x, b.y + b.c * 0.42);
      ctx.lineTo(a.x, a.y + a.c * 0.42);
      ctx.closePath(); ctx.fill();
    }
    // Hinge servo discs.
    for (const t of [0.38, 0.72]) {
      const hx = side * (26 + (halfSpan - 26) * t);
      const hy = -6 + sweepBack * Math.pow(t, 1.35) + droop * t * t;
      ctx.fillStyle = '#2c3a4a';
      ctx.beginPath(); ctx.arc(hx, hy, 6.5, 0, 7); ctx.fill();
      ctx.fillStyle = wing.morphing ? '#ffd34d' : '#9fd8e8';
      ctx.beginPath(); ctx.arc(hx, hy, 2.6, 0, 7); ctx.fill();
    }
    // Winglet + nav light (red left, green right), strobe flash.
    const tip = pts[3];
    ctx.fillStyle = wing.accent;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y - tip.c / 2);
    ctx.lineTo(tip.x + side * 4, tip.y - tip.c / 2 - 17);
    ctx.lineTo(tip.x + side * 9, tip.y + tip.c / 2 - 4);
    ctx.lineTo(tip.x, tip.y + tip.c / 2);
    ctx.closePath(); ctx.fill();
    const blink = Math.sin(time * 6.2) > 0.55;
    ctx.fillStyle = side < 0 ? '#ff4040' : '#2fe673';
    ctx.beginPath(); ctx.arc(tip.x, tip.y, blink ? 4.6 : 3, 0, 7); ctx.fill();
    if (blink) {
      ctx.fillStyle = side < 0 ? 'rgba(255,64,64,0.3)' : 'rgba(47,230,115,0.3)';
      ctx.beginPath(); ctx.arc(tip.x, tip.y, 11, 0, 7); ctx.fill();
    }
  }

  // Tailplane + fin.
  ctx.fillStyle = '#d7e0ea';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 10, 74);
    ctx.lineTo(side * 74, 96 + wing.sweep * 16);
    ctx.lineTo(side * 74, 108 + wing.sweep * 16);
    ctx.lineTo(side * 10, 92);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = wing.accent;
  ctx.beginPath();
  ctx.moveTo(-5, 62); ctx.lineTo(0, 6); ctx.lineTo(6, 62); ctx.lineTo(10, 96); ctx.lineTo(-10, 96);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MW', 0, 52);

  // Fuselage: teardrop spine, glass canopy, engine nozzle glow.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, '#93a7bc');
  body.addColorStop(0.38, '#f2f6fa');
  body.addColorStop(0.62, '#e3ebf3');
  body.addColorStop(1, '#7e93a9');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -104);
  ctx.bezierCurveTo(24, -78, 30, -28, 27, 34);
  ctx.bezierCurveTo(25, 78, 15, 104, 0, 110);
  ctx.bezierCurveTo(-15, 104, -25, 78, -27, 34);
  ctx.bezierCurveTo(-30, -28, -24, -78, 0, -104);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,55,75,0.4)'; ctx.stroke();
  const glass = ctx.createLinearGradient(0, -88, 0, -26);
  glass.addColorStop(0, '#bfe9ff');
  glass.addColorStop(0.5, '#3d7ea6');
  glass.addColorStop(1, '#173d57');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -90);
  ctx.bezierCurveTo(15, -74, 17, -44, 12, -24);
  ctx.bezierCurveTo(5, -14, -5, -14, -12, -24);
  ctx.bezierCurveTo(-17, -44, -15, -74, 0, -90);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-6, -66, 4.5, 15, 0.35, 0, 7); ctx.fill();
  ctx.fillStyle = wing.accent;
  ctx.beginPath();
  ctx.moveTo(-4, 30); ctx.lineTo(0, -16); ctx.lineTo(5, 30); ctx.lineTo(8, 78); ctx.lineTo(-8, 78);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MW', 0, 34);
  // Spine stripe + registration.
  ctx.fillStyle = wing.accent;
  ctx.fillRect(-3, -12, 6, 96);
  ctx.fillStyle = '#33465c';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('MORPHWING', 0, 40);
  // Nozzle glow scales with throttle.
  const glowR = 7 + plane.throttle * 15;
  const glow = ctx.createRadialGradient(0, 108, 1, 0, 108, glowR * 2.1);
  glow.addColorStop(0, `rgba(255,${170 + Math.round(plane.throttle * 60)},90,${0.55 + plane.throttle * 0.4})`);
  glow.addColorStop(1, 'rgba(255,120,50,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 108, glowR * 2.1, 0, 7); ctx.fill();
  ctx.fillStyle = '#26313f';
  ctx.beginPath(); ctx.ellipse(0, 106, 9, 6, 0, 0, 7); ctx.fill();

  // Cargo crate slung under the belly when loaded.
  if (plane.cargo > 0) {
    ctx.strokeStyle = 'rgba(30,40,55,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-12, 30); ctx.lineTo(-14, 58); ctx.moveTo(12, 30); ctx.lineTo(14, 58); ctx.stroke();
    ctx.fillStyle = '#c98f3d';
    ctx.fillRect(-17, 58, 34, 26);
    ctx.strokeStyle = '#7c5520'; ctx.strokeRect(-17, 58, 34, 26);
    ctx.beginPath(); ctx.moveTo(-17, 58); ctx.lineTo(17, 84); ctx.moveTo(17, 58); ctx.lineTo(-17, 84); ctx.stroke();
  }
  ctx.restore();

  // Morph readout arc under the aircraft while servos travel.
  if (wing.morphing) {
    const from = FORMS[plane.morphFrom], to = FORMS[plane.form];
    ctx.save();
    ctx.translate(cx, cy + 148);
    ctx.fillStyle = 'rgba(10,18,30,0.72)';
    roundRect(ctx, -168, -17, 336, 36, 10); ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `MORPHING ${from.name} → ${to.name} · span ${wing.span.toFixed(1)} m · stall ${Math.round(wing.stall * 1.944)} kt`,
      0, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, -150, 11, 300, 4, 2); ctx.fill();
    ctx.fillStyle = '#ffd34d';
    roundRect(ctx, -150, 11, 300 * wing.morphT, 4, 2); ctx.fill();
    ctx.restore();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawScene(ctx, W, H, state) {
  const { plane, world, time, dayPhase, storm } = state;
  const sky = skyAt(dayPhase, storm);
  const proj = makeProjector(W, H, plane);
  drawSky(ctx, W, H, sky, plane, time, storm);
  ctx.save();
  // Roll the world opposite the bank, around the aircraft.
  ctx.translate(W / 2, H * 0.635);
  ctx.rotate(plane.roll * 0.34);
  ctx.translate(-W / 2, -H * 0.635);
  drawTerrain(ctx, W, H, world, plane, proj, sky, time);
  drawRunways(ctx, world, plane, proj, sky, time);
  drawWorldObjects(ctx, state, proj, sky, time);
  drawRings(ctx, state.leg, plane, proj, time);
  drawTrafficAndBirds(ctx, state, proj, time);
  drawClouds(ctx, state, proj, sky, time);
  // Particles: spray, sparks, winch cable handled by caller positions.
  for (const p of state.particles) {
    const pr = proj.project(p.x, p.y, p.alt);
    if (!pr) continue;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.beginPath(); ctx.arc(pr.x, pr.y, Math.max(1.2, p.size * pr.scale), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Ground shadow when low: sells altitude better than any number.
  const groundH = Math.max(terrainHeight(world, plane.x, plane.y), 0);
  const agl = plane.alt - groundH;
  if (agl < 260) {
    const wing = wingState(plane);
    ctx.fillStyle = `rgba(10,25,40,${clamp(0.34 - agl / 900, 0.04, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.635 + 90 + agl * 0.55, 40 + wing.span * 9, 13, 0, 0, 7);
    ctx.fill();
  }

  drawPlane(ctx, W, H, plane, time, sky);

  if (storm > 0.25) { // rain streaks, slanted by speed
    ctx.strokeStyle = `rgba(200,220,240,${0.35 * storm})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 150 * storm; i++) {
      const x = ((i * 613 + time * 900) % (W + 120)) - 60;
      const y = ((i * 389 + time * 1500) % H);
      ctx.moveTo(x, y);
      ctx.lineTo(x - 7 - plane.speed * 0.05, y + 17);
    }
    ctx.stroke();
  }
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(235,242,255,${state.flash * 0.55})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (sky.dark > 0.3) { // vignette for night instruments to glow against
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, 'rgba(0,0,10,0)');
    v.addColorStop(1, `rgba(0,0,12,${0.42 * sky.dark})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
  return sky;
}
