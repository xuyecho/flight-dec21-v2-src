// MORPHWING instruments: lit tapes for speed/altitude, heading strip,
// attitude ball, the three-form morph gauge, fuel/hull, mission card and
// a moving map. Sized to stay readable when the sheet is shrunk.

import { FORMS, wingState, knots, feet, clamp } from './flight.js';
import { compassName, wrapAngle } from './world.js';
import { roundRect } from './render.js';

const PANEL = 'rgba(8,16,28,0.66)';
const INK = '#eaf4ff';
const DIM = '#9db8cf';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,240,0.35)';
  ctx.lineWidth = 1; ctx.stroke();
}

function tape(ctx, x, y, w, h, value, unit, label, step, accent) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 2, y + 24, w - 4, h - 30); ctx.clip();
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'right';
  const pxPer = 34 / step;
  const first = Math.floor((value - h / 2 / pxPer) / step) * step;
  for (let v = first; v < value + h / 2 / pxPer + step; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPer;
    ctx.fillStyle = DIM;
    ctx.fillRect(x + w - 16, yy, 10, 1.6);
    ctx.fillText(String(Math.round(v)), x + w - 20, yy + 4);
  }
  ctx.restore();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(x + w - 2, y + h / 2 - 11);
  ctx.lineTo(x + w + 9, y + h / 2);
  ctx.lineTo(x + w - 2, y + h / 2 + 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 16);
  ctx.fillStyle = INK;
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText(`${Math.round(value)}`, x + w / 2, y + h - 18);
  ctx.fillStyle = DIM;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText(unit, x + w / 2, y + h - 6);
}

function headingStrip(ctx, W, plane) {
  const w = 380, x = W / 2 - w / 2, y = 14;
  panel(ctx, x, y, w, 44);
  const deg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 4, y + 4, w - 8, 36); ctx.clip();
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const base = Math.floor(deg / 15) * 15;
  for (let d = -75; d <= 75; d += 15) {
    const heading = ((base + d) % 360 + 360) % 360;
    const xx = W / 2 + (base + d - deg) * 3.1;
    if (heading % 30 === 0) {
      const label = heading === 0 ? 'N' : heading === 90 ? 'E' : heading === 180 ? 'S'
        : heading === 270 ? 'W' : String(heading / 10).padStart(2, '0');
      ctx.fillStyle = heading % 90 === 0 ? '#ffd34d' : DIM;
      ctx.fillText(label, xx, y + 22);
    }
    ctx.fillRect(xx - 0.8, y + 28, 1.6, 7);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, y + 44); ctx.lineTo(W / 2 + 7, y + 44); ctx.lineTo(W / 2, y + 35);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`HDG ${String(Math.round(deg)).padStart(3, '0')}° ${compassName(plane.heading)}`, x + w + 12, y + 28);
}

function attitudeBall(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.5;
  ctx.fillStyle = '#2e7fc2';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#7a5a38';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-r * 1.5, pitchPx - 1, r * 3, 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  for (const d of [-0.45, 0.45]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, pitchPx + d * r);
    ctx.lineTo(r * 0.34, pitchPx + d * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(170,215,250,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x, y + 5);
  ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.62, y);
  ctx.stroke();
}

// Three wing silhouettes; the folded-in form lights up. The game's whole
// idea in one gauge.
function morphGauge(ctx, x, y, plane) {
  panel(ctx, x, y, 252, 96);
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WING FORM  [1] [2] [3]', x + 12, y + 18);
  FORMS.forEach((form, i) => {
    const cx = x + 44 + i * 82, cy = y + 52;
    const active = plane.form === i;
    const travelling = active && plane.morphT < 1;
    if (active) {
      ctx.fillStyle = travelling ? 'rgba(255,211,77,0.22)' : 'rgba(90,220,180,0.18)';
      roundRect(ctx, cx - 38, y + 24, 76, 62, 8); ctx.fill();
      ctx.strokeStyle = travelling ? '#ffd34d' : form.accent;
      ctx.stroke();
    }
    const half = 8 + form.span * 1.55;
    const sweep = form.sweep * 15;
    ctx.fillStyle = active ? form.accent : '#7d93a9';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 3, cy - 5);
      ctx.lineTo(cx + s * half, cy - 5 + sweep);
      ctx.lineTo(cx + s * half, cy + 1 + sweep + form.flap * 5);
      ctx.lineTo(cx + s * 3, cy + 4);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillRect(cx - 2.4, cy - 13, 4.8, 24);
    ctx.fillStyle = active ? INK : DIM;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(form.name, cx, y + 82);
  });
}

function bar(ctx, x, y, w, label, frac, color, text) {
  ctx.fillStyle = DIM;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x + 52, y - 6, w, 11, 5); ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x + 52, y - 6, Math.max(3, w * clamp(frac, 0, 1)), 11, 5); ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(text, x + 58 + w, y + 4);
}

function minimap(ctx, W, state) {
  const { world, plane, leg } = state;
  const size = 146, x = W - size - 16, y = 66;
  panel(ctx, x, y, size, size);
  ctx.save();
  ctx.beginPath(); roundRect(ctx, x + 3, y + 3, size - 6, size - 6, 8); ctx.clip();
  ctx.fillStyle = '#123a5c';
  ctx.fillRect(x, y, size, size);
  const scale = size / 19000;
  const px = (wx) => x + size / 2 + (wx - plane.x) * scale;
  const py = (wy) => y + size / 2 - (wy - plane.y) * scale;
  for (const isl of world.islands) {
    ctx.fillStyle = isl.peak > 220 ? '#8a9a6a' : '#4e9a5f';
    ctx.beginPath();
    ctx.ellipse(px(isl.x), py(isl.y), isl.radius * scale, isl.radius * scale * 0.82, 0, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd34d';
  for (const rw of world.runways) ctx.fillRect(px(rw.x) - 2, py(rw.y) - 2, 4, 4);
  if (leg && !leg.done) {
    const tx = leg.rings ? leg.rings[Math.min(leg.progress, leg.rings.length - 1)].x : leg.x;
    const ty = leg.rings ? leg.rings[Math.min(leg.progress, leg.rings.length - 1)].y : leg.y;
    ctx.strokeStyle = '#ff5a5a';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px(tx), py(ty), 7 + Math.sin(state.time * 5) * 1.6, 0, 7); ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,120,120,0.55)';
    ctx.beginPath(); ctx.moveTo(x + size / 2, y + size / 2); ctx.lineTo(px(tx), py(ty)); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = DIM;
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('N ↑  ARCHIPELAGO', x + 9, y + 15);
}

function missionCard(ctx, state) {
  const { leg, score, sortieIndex, legsTotal, hint } = state;
  panel(ctx, 16, 14, 356, 104);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`SORTIE LEG ${sortieIndex + 1}/${legsTotal} · SCORE ${score}`, 30, 36);
  ctx.fillStyle = INK;
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText(leg ? leg.label : 'Free flight', 30, 62);
  ctx.fillStyle = DIM;
  ctx.font = '600 13px system-ui, sans-serif';
  const progress = leg && leg.need > 1
    ? `Progress ${Math.min(Math.floor(leg.progress), leg.need)}/${leg.need}${leg.limit ? ` · ${Math.max(0, Math.ceil(leg.limit - leg.timer))}s left` : ''}`
    : leg && leg.limit ? `${Math.max(0, Math.ceil(leg.limit - leg.timer))}s left` : '';
  ctx.fillText(progress || hint || '', 30, 84);
  if (progress && hint) {
    ctx.fillStyle = '#8fe3d4';
    ctx.fillText(hint, 30, 103);
  }
}

export function drawHud(ctx, W, H, state) {
  const { plane, message, warning } = state;
  const wing = wingState(plane);
  headingStrip(ctx, W, plane);
  missionCard(ctx, state);
  minimap(ctx, W, state);
  tape(ctx, 18, H * 0.3, 84, H * 0.4, knots(plane.speed), 'KT · SPD', 'SPEED', 20, wing.accent);
  tape(ctx, W - 102, H * 0.3, 84, H * 0.4, feet(plane.alt), 'FT · ALT', 'ALTITUDE', 200, '#8fe3d4');
  // Vertical speed readout under the altimeter.
  ctx.fillStyle = plane.vspeed < -6 ? '#ff8a7a' : DIM;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`VS ${plane.vspeed >= 0 ? '+' : ''}${Math.round(plane.vspeed * 196.85)} fpm`, W - 60, H * 0.3 + H * 0.4 + 22);

  attitudeBall(ctx, 78, H - 128, 52, plane);
  morphGauge(ctx, 148, H - 112, plane);

  panel(ctx, W - 316, H - 112, 300, 96);
  bar(ctx, W - 302, H - 88, 150, 'FUEL', plane.fuel / 100,
    plane.fuel < 22 ? '#ff5a5a' : '#ffc53d', `${Math.round(plane.fuel)}%`);
  bar(ctx, W - 302, H - 62, 150, 'HULL', plane.hull / 100,
    plane.hull < 35 ? '#ff5a5a' : '#5ad98a', `${Math.round(plane.hull)}%`);
  bar(ctx, W - 302, H - 36, 150, 'THR', plane.throttle, '#6fc3ff',
    `${Math.round(plane.throttle * 100)}%`);

  // Target bearing arrow at screen centre-top of the aircraft.
  if (state.leg && !state.leg.done) {
    const leg = state.leg;
    const tx = leg.rings ? leg.rings[Math.min(leg.progress, leg.rings.length - 1)].x : leg.x;
    const ty = leg.rings ? leg.rings[Math.min(leg.progress, leg.rings.length - 1)].y : leg.y;
    const bearing = Math.atan2(tx - plane.x, ty - plane.y);
    const rel = wrapAngle(bearing - plane.heading);
    const dist = Math.round(Math.hypot(tx - plane.x, ty - plane.y));
    ctx.save();
    ctx.translate(W / 2, H * 0.24);
    ctx.rotate(rel);
    ctx.fillStyle = '#ff5a5a';
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(9, 8); ctx.lineTo(0, 2); ctx.lineTo(-9, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = INK;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${dist} m`, W / 2, H * 0.24 + 30);
  }

  if (warning) {
    ctx.fillStyle = 'rgba(160,30,30,0.82)';
    roundRect(ctx, W / 2 - 130, H * 0.155, 260, 34, 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(warning, W / 2, H * 0.155 + 23);
  }
  if (message) {
    ctx.fillStyle = 'rgba(8,16,28,0.78)';
    const w = Math.max(320, message.length * 9.4);
    roundRect(ctx, W / 2 - w / 2, H - 168, w, 38, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,211,77,0.6)'; ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(message, W / 2, H - 143);
  }
  // Controls footer, small but present in every frame.
  ctx.fillStyle = 'rgba(230,242,255,0.72)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('←→↑↓ / WASD fly · Shift/Ctrl throttle · 1 DART · 2 GLIDER · 3 STOL · Space drop/brake · G autopilot · C camera · P pause',
    W / 2, H - 8);
}
