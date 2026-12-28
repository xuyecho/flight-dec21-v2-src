// MORPHWING — one plane, three wings. Fold to a dart, spread to a glider,
// stub to a STOL, in the air, because every leg of the sortie wants a
// different wing. Game loop, input, autopilot, mission logic, staging.

import { buildWorld, makeRng, terrainHeight, wrapAngle } from './world.js';
import { createPlane, stepPlane, startMorph, FORMS, clamp } from './flight.js';
import { makeSortie, legHint, scoreLeg, MISSION_KINDS } from './missions.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shot = params.get('shot');

const world = buildWorld(seed);
const rng = makeRng(seed * 977 + 13);
const plane = createPlane();
const audio = createAudio();

const state = {
  world, plane, leg: null, legs: [], sortieIndex: 0, legsTotal: 6,
  score: 0, time: 0, dayPhase: 0.3, storm: 0, stormTarget: 0,
  particles: [], clouds: [], birds: [], traffic: null, crate: null,
  message: '', messageUntil: 0, warning: '', hint: '', flash: 0,
  paused: false, autopilot: true, zoom: 1, started: false, winchT: 0,
  thermalGain: 0, lastAlt: plane.alt, alarmAt: 0, sortiesDone: 0,
};

for (let i = 0; i < 46; i++) {
  state.clouds.push({
    x: (rng() - 0.5) * 20000, y: (rng() - 0.5) * 20000,
    alt: 620 + rng() * 750, size: 260 + rng() * 520,
    alpha: 0.34 + rng() * 0.34, seed: rng() * 9,
  });
}
for (let i = 0; i < 14; i++) {
  state.birds.push({
    x: (rng() - 0.5) * 6000, y: (rng() - 0.5) * 6000,
    alt: 180 + rng() * 260, heading: rng() * 6.28, phase: rng() * 9,
  });
}
state.traffic = { x: 2600, y: 3400, alt: 540, heading: 2.4, speed: 56 };

function newSortie() {
  state.legs = makeSortie(rng, world, 6);
  state.sortieIndex = 0;
  state.leg = state.legs[0];
  beginLeg(state.leg);
}
function beginLeg(leg) {
  leg.timer = 0; leg.progress = 0; leg.done = false; leg.failed = false;
  state.winchT = 0; state.thermalGain = 0;
  plane.cargo = leg.kind.id === 'cargo' ? 1 : 0;
  state.stormTarget = leg.kind.id === 'storm' ? 0.92 : 0;
  if (leg.kind.id === 'nightmail') state.dayPhase = 0.8;
  say(`${leg.label} — fold to ${FORMS[leg.kind.form].name} [${FORMS[leg.kind.form].key}]`, 4.2);
}
function say(text, seconds = 3) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}
function finishLeg(ok, why) {
  const leg = state.leg;
  leg.done = ok; leg.failed = !ok;
  if (ok) {
    const gained = scoreLeg(leg, leg.timer);
    state.score += gained;
    audio.legDone();
    say(`✔ ${leg.kind.name} complete +${gained} — ${why}`, 4);
  } else {
    say(`✘ ${leg.kind.name} missed — ${why}`, 4);
  }
  state.sortieIndex++;
  if (state.sortieIndex >= state.legs.length) {
    state.sortiesDone++;
    state.score += 500;
    say(`Sortie complete! +500 bonus · score ${state.score} · new sortie dealt`, 5);
    newSortie();
  } else {
    state.leg = state.legs[state.sortieIndex];
    beginLeg(state.leg);
  }
}

const keys = new Set();
let mouseSteer = null;
addEventListener('keydown', (e) => {
  audio.unlock();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  state.started = true;
  if (e.code === 'Digit1') morphTo(0);
  if (e.code === 'Digit2') morphTo(1);
  if (e.code === 'Digit3') morphTo(2);
  if (e.code === 'KeyQ') morphTo((plane.form + 2) % 3);
  if (e.code === 'KeyE') morphTo((plane.form + 1) % 3);
  if (e.code === 'Space') dropOrBrake();
  if (e.code === 'KeyG') { state.autopilot = !state.autopilot; say(state.autopilot ? 'Autopilot ON — it folds the wing for you' : 'Autopilot OFF — you have the aircraft', 2.6); }
  if (e.code === 'KeyC') state.zoom = state.zoom === 1 ? 1.38 : 1;
  if (e.code === 'KeyP') state.paused = !state.paused;
  if (e.code === 'KeyR' && plane.crashed) resetFlight();
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(e.code)) {
    state.autopilot = false;
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  mouseSteer = { x: (e.clientX / innerWidth - 0.5) * 2, y: (e.clientY / innerHeight - 0.5) * 2 };
});
canvas.addEventListener('pointerdown', () => { audio.unlock(); state.started = true; });

function morphTo(form) {
  if (startMorph(plane, form)) {
    audio.morph();
    say(`Folding to ${FORMS[form].name} — ${FORMS[form].blurb}`, 2.4);
  }
}
function dropOrBrake() {
  const leg = state.leg;
  if (plane.cargo > 0 && leg && leg.kind.id === 'cargo' && !state.crate?.active) {
    plane.cargo = 0;
    state.crate = {
      active: true, x: plane.x, y: plane.y, alt: plane.alt - 4,
      vx: Math.sin(plane.heading) * plane.speed * 0.55,
      vy: Math.cos(plane.heading) * plane.speed * 0.55, vspeed: 0,
    };
    say('Cargo away — parachute out', 2.2);
  }
}
function resetFlight() {
  Object.assign(plane, createPlane());
  state.score = Math.max(0, state.score - 250);
  newSortie();
  say('New airframe rolled out of the hangar (−250)', 3.4);
}

function readInput(dt) {
  const input = { turn: 0, pitch: 0, throttleDelta: 0, brake: keys.has('Space') && plane.cargo === 0 };
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.turn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.turn += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) input.pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) input.pitch -= 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) input.throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) input.throttleDelta -= 1;
  if (!state.autopilot && mouseSteer && Math.abs(mouseSteer.x) > 0.18 && input.turn === 0) {
    input.turn = clamp(mouseSteer.x * 1.3, -1, 1);
  }
  return input;
}

function autopilotInput(dt) {
  const leg = state.leg;
  const input = { turn: 0, pitch: 0, throttleDelta: 0, brake: false };
  if (!leg) return input;
  let tx = leg.x, ty = leg.y, tAlt = leg.alt;
  if (leg.rings) {
    const ring = leg.rings[Math.min(leg.progress, leg.rings.length - 1)];
    tx = ring.x; ty = ring.y; tAlt = ring.alt;
  }
  const distTo = Math.hypot(tx - plane.x, ty - plane.y);
  // Transit fast in DART, then fold to the wing the leg actually wants.
  const wantForm = leg.runway && distTo < 1700 ? 2
    : (leg.kind.id === 'rescue' || leg.kind.id === 'medevac') && distTo < 5600 ? 2
    : distTo > 3400 && !leg.rings ? 0 : leg.kind.form;
  if (plane.form !== wantForm && plane.morphT >= 1) morphTo(wantForm);
  if (leg.runway && distTo < 1100) { // line up on the strip heading
    const rw = leg.runway;
    tx = rw.x - Math.sin(rw.heading) * 420;
    ty = rw.y - Math.cos(rw.heading) * 420;
    tAlt = Math.max(terrainHeight(world, rw.x, rw.y), 2) + 26;
    if (distTo < 430) { tx = rw.x; ty = rw.y; tAlt = Math.max(terrainHeight(world, rw.x, rw.y), 2) + 4; }
  }
  if ((leg.kind.id === 'rescue' || leg.kind.id === 'medevac') && leg.progress === 0 && distTo > 650) {
    tx = leg.x; ty = leg.y - 720; tAlt = 95; // approach gate south of the raft
  }
  if (leg.kind.id === 'cargo') tAlt = Math.max(leg.alt, terrainHeight(world, leg.x, leg.y) + 175);
  const bearing = Math.atan2(tx - plane.x, ty - plane.y);
  const rel = wrapAngle(bearing - plane.heading);
  input.turn = clamp(rel * 1.6, -1, 1);
  const ahead = (d) => Math.max(terrainHeight(world,
    plane.x + Math.sin(plane.heading) * d, plane.y + Math.cos(plane.heading) * d), 0);
  const ground = Math.max(terrainHeight(world, plane.x, plane.y), 0, ahead(450), ahead(950), ahead(1500));
  const margin = leg.runway && distTo < 1100 ? 20
    : (leg.kind.id === 'rescue' || leg.kind.id === 'medevac') && distTo < 950 ? 36
    : leg.kind.id === 'cargo' ? 180
    : plane.speed > 80 ? 145 : 105;
  const safeAlt = Math.max(tAlt, ground + margin);
  input.pitch = clamp((safeAlt - plane.alt) / 150, -0.62, 0.62);
  const wantSpeed = leg.kind.id === 'rescue' || leg.kind.id === 'medevac'
    ? (distTo < 520 ? 24 : distTo < 1600 ? 38 : 86)
    : leg.runway && distTo < 1100 ? 34
    : FORMS[wantForm].cruise;
  let wantThrottle = clamp(0.25 + (wantSpeed - plane.speed) / 90, 0.05, 1);
  if (leg.kind.id === 'thermal' && distTo < 420 && plane.alt > ground + 260) {
    wantThrottle = 0.08; // engine idle: let the thermal do the climbing
    input.turn = 0.62;   // circle inside the rising air
    input.pitch = 0.12;
  }
  if (plane.stalled) { input.pitch = -0.55; wantThrottle = 1; } // stall recovery
  input.throttleDelta = clamp((wantThrottle - plane.throttle) * 3, -1, 1);
  if (leg.kind.id === 'cargo' && plane.cargo > 0
      && Math.hypot(tx - plane.x, ty - plane.y) < plane.speed * 2.1) dropOrBrake();
  return input;
}

function updateMission(dt, events) {
  const leg = state.leg;
  if (!leg || plane.crashed) return;
  leg.timer += dt;
  state.hint = legHint(leg, plane);
  if (leg.limit && leg.timer > leg.limit && !leg.rings) { finishLeg(false, 'out of time'); return; }
  if (leg.limit && leg.timer > leg.limit && leg.rings) { finishLeg(false, 'the clock beat the wing'); return; }

  if (leg.rings) {
    const ring = leg.rings[leg.progress];
    if (ring) {
      const d = Math.hypot(plane.x - ring.x, plane.y - ring.y, (plane.alt - ring.alt) * 1.15);
      if (d < ring.radius + 26) {
        leg.progress++;
        audio.ring();
        spawnBurst(ring.x, ring.y, ring.alt, '#ffd34d', 16);
        say(`Ring ${leg.progress}/${leg.need} ✔`, 1.6);
        if (leg.progress >= leg.need) { finishLeg(true, 'clean through every gate'); return; }
      }
    }
    return;
  }
  const dist = Math.hypot(plane.x - leg.x, plane.y - leg.y);
  switch (leg.kind.id) {
    case 'rescue': case 'medevac': {
      if (leg.progress === 0) {
        if (dist < 150 && plane.alt < 105 && plane.speed < 36 && plane.form === 2) {
          state.winchT += dt;
          say(`Winching… hold her steady ${(state.winchT / 2.5 * 100).toFixed(0)}%`, 0.4);
          if (state.winchT >= 2.5) {
            plane.passengers++;
            if (leg.kind.id === 'rescue') { finishLeg(true, 'survivor aboard, dripping and grinning'); return; }
            leg.progress = 1;
            leg.x = world.runways[0].x; leg.y = world.runways[0].y; leg.alt = 60;
            say('Patient aboard — now land soft at Kestrel Strip', 3.6);
          }
        } else state.winchT = Math.max(0, state.winchT - dt);
      } else if (events.some((e) => e.type === 'landed')) {
        finishLeg(true, 'patient delivered, gentle as snowfall'); return;
      }
      break;
    }
    case 'cargo': {
      const crate = state.crate;
      if (crate?.active) {
        crate.vspeed = Math.max(crate.vspeed - dt * 14, -7.5); // parachute
        crate.alt += crate.vspeed * dt;
        crate.x += crate.vx * dt; crate.y += crate.vy * dt;
        crate.vx *= (1 - dt * 0.7); crate.vy *= (1 - dt * 0.7);
        const ground = Math.max(terrainHeight(world, crate.x, crate.y), 0);
        if (crate.alt <= ground + 1) {
          crate.active = false;
          const miss = Math.hypot(crate.x - leg.x, crate.y - leg.y);
          if (miss < 120) { finishLeg(true, `crate down ${Math.round(miss)} m from the flare`); return; }
          say(`Crate ${Math.round(miss)} m off the flare — reloading another`, 3);
          setTimeout(() => { if (state.leg === leg) plane.cargo = 1; }, 3500);
        }
      }
      break;
    }
    case 'thermal': {
      if (plane.form === 1 && plane.throttle < 0.3 && plane.alt > state.lastAlt) {
        state.thermalGain += plane.alt - state.lastAlt;
        leg.progress = Math.min(leg.need, state.thermalGain);
        if (state.thermalGain >= leg.need) { finishLeg(true, '400 m of free sky'); return; }
      }
      break;
    }
    case 'photo': case 'survey': {
      if (dist < 760 && Math.abs(plane.alt - leg.alt) < 150) {
        leg.progress += dt;
        if (leg.progress >= leg.need) { finishLeg(true, 'the shot of the season'); return; }
      }
      break;
    }
    case 'storm': case 'supply': case 'nightmail': {
      const landed = events.find((e) => e.type === 'landed');
      if (landed && dist < 700) { finishLeg(true, `${landed.quality} landing, wheels kiss the strip`); return; }
      break;
    }
    default: break;
  }
  state.lastAlt = plane.alt;
}

function spawnBurst(x, y, alt, color, n) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x: x + (rng() - 0.5) * 30, y: y + (rng() - 0.5) * 30,
      alt: alt + (rng() - 0.5) * 30, life: 1, size: 2.4, color,
      vx: (rng() - 0.5) * 22, vy: (rng() - 0.5) * 22, vz: rng() * 12,
    });
  }
}

function step(dt) {
  state.time += dt;
  state.dayPhase = (state.dayPhase + dt / 900) % 1;
  state.storm += (state.stormTarget - state.storm) * Math.min(1, dt * 0.25);
  if (state.storm > 0.55 && rng() < dt * 0.22) state.flash = 0.8 + rng() * 0.4;
  state.flash = Math.max(0, state.flash - dt * 3.2);

  const input = state.autopilot ? autopilotInput(dt) : readInput(dt);
  const events = stepPlane(plane, input, dt, world);
  for (const e of events) {
    if (e.type === 'landed') { audio.thud(); say(`Touchdown — ${e.quality}. Fuel +55, hull patched`, 3); }
    if (e.type === 'bounced') { audio.thud(); say(`Hard bounce! Hull −${e.damage}`, 3); }
    if (e.type === 'ditched') { audio.splash(); say('Water landing in STOL form — she floats, mostly', 3.4); }
    if (e.type === 'crashed') { audio.thud(); say(`Down in the ${e.where}. Press R for a new airframe`, 6); }
    if (e.type === 'morph-done') say(`${FORMS[e.form].name} wing locked in`, 1.8);
  }
  updateMission(dt, events);

  // Ambient life: birds wheel, traffic circles, clouds drift.
  for (const bird of state.birds) {
    bird.heading += dt * 0.24;
    bird.x += Math.sin(bird.heading) * 13 * dt;
    bird.y += Math.cos(bird.heading) * 13 * dt;
    if (Math.hypot(bird.x - plane.x, bird.y - plane.y) > 7000) {
      bird.x = plane.x + (rng() - 0.5) * 5000;
      bird.y = plane.y + (rng() - 0.5) * 5000;
    }
  }
  const t = state.traffic;
  t.heading += dt * 0.11;
  t.x += Math.sin(t.heading) * t.speed * dt;
  t.y += Math.cos(t.heading) * t.speed * dt;
  for (const cloud of state.clouds) {
    cloud.x += dt * (6 + state.storm * 26);
    if (cloud.x - plane.x > 11000) cloud.x -= 22000;
  }
  for (const p of state.particles) {
    p.life -= dt * 0.8;
    p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.alt += (p.vz || 0) * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  if (plane.alt < 60 && plane.speed > 40 && terrainHeight(world, plane.x, plane.y) < 1) {
    spawnBurst(plane.x, plane.y, 3, 'rgba(220,245,255,0.8)', 2); // sea spray
  }

  state.warning = plane.crashed ? 'AIRCRAFT DOWN — R TO REFLY'
    : plane.stalled ? '⚠ STALL — nose down / fold GLIDER'
    : plane.fuel < 14 ? '⚠ LOW FUEL — land on any strip'
    : plane.hull < 30 ? '⚠ HULL CRITICAL'
    : state.storm > 0.6 ? '⚠ SQUALL — DART form recommended' : '';
  if (state.warning && state.time - state.alarmAt > 1.6 && state.started) {
    state.alarmAt = state.time;
    audio.alarm();
  }
  if (state.time > state.messageUntil) state.message = '';
  audio.update(plane);
}

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 1.6);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
}
addEventListener('resize', resize);
resize();

function frame() {
  const W = canvas.width, H = canvas.height;
  ctx.save();
  if (state.zoom !== 1) {
    ctx.translate(W / 2, H * 0.6);
    ctx.scale(state.zoom, state.zoom);
    ctx.translate(-W / 2, -H * 0.6);
  }
  drawScene(ctx, W, H, state);
  ctx.restore();
  drawHud(ctx, W, H, state);
  if (!state.started && !shot) {
    ctx.fillStyle = 'rgba(6,12,22,0.55)';
    ctx.fillRect(0, H * 0.34, W, 118);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold ${Math.round(H * 0.052)}px system-ui, sans-serif`;
    ctx.fillText('MORPHWING', W / 2, H * 0.34 + 52);
    ctx.fillStyle = '#eaf4ff';
    ctx.font = `600 ${Math.round(H * 0.021)}px system-ui, sans-serif`;
    ctx.fillText('One plane, three wings — fold to a DART, spread to a GLIDER, stub to a STOL, mid-flight.',
      W / 2, H * 0.34 + 84);
    ctx.fillStyle = '#9db8cf';
    ctx.font = `600 ${Math.round(H * 0.018)}px system-ui, sans-serif`;
    ctx.fillText('Autopilot is flying the sortie — press an arrow key to take her, 1/2/3 to re-fold the wing.',
      W / 2, H * 0.34 + 110);
  }
  if (state.paused) {
    ctx.fillStyle = 'rgba(6,12,22,0.5)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', W / 2, H / 2);
  }
}

// ---- Screenshot staging: real sim states, posed for the camera. ----
function stageShot(name) {
  state.started = true;
  state.autopilot = false;
  newSortie();
  if (name === 'cover') {
    const leg = {
      kind: MISSION_KINDS[0], index: 0, done: false, failed: false,
      progress: 1, need: 8, timer: 24, limit: 150, note: '',
      rings: world.rings.filter((r) => r.course === 0).slice(0, 8),
      x: 0, y: 0, alt: 300, label: 'Ring Slalom · 8 rings',
    };
    leg.x = leg.rings[1].x; leg.y = leg.rings[1].y; leg.alt = leg.rings[1].alt;
    state.leg = leg; state.sortieIndex = 1;
    const ring = leg.rings[1];
    leg.progress = 1;
    plane.form = 1; plane.morphFrom = 1; plane.morphT = 1;
    plane.heading = ring.heading;
    plane.x = ring.x - Math.sin(ring.heading) * 600;
    plane.y = ring.y - Math.cos(ring.heading) * 600;
    plane.alt = ring.alt + 26;
    plane.speed = 61; plane.throttle = 0.58; plane.roll = -0.26; plane.pitch = 0.05;
    state.dayPhase = 0.3; state.storm = 0; state.stormTarget = 0;
    state.score = 1240;
    say('Ring 2 of 8 — GLIDER wing, slalom over Kestrel Cay', 30);
  } else if (name === 'morph') {
    state.leg = {
      kind: MISSION_KINDS[0], index: 0, done: false, failed: false,
      progress: 0, need: 8, timer: 12, limit: 150, note: '',
      rings: world.rings.filter((r) => r.course === 0).slice(0, 8),
      x: 0, y: 0, alt: 300, label: 'Ring Slalom · 8 rings',
    };
    state.leg.x = state.leg.rings[0].x; state.leg.y = state.leg.rings[0].y;
    state.leg.alt = state.leg.rings[0].alt; state.sortieIndex = 2;
    const isl = world.islands[1];
    plane.x = isl.x - 900; plane.y = isl.y - 2600;
    plane.heading = Math.atan2(isl.x - plane.x, isl.y - plane.y);
    plane.alt = 520; plane.speed = 96; plane.throttle = 0.8;
    plane.roll = 0.42; plane.pitch = 0.08;
    plane.morphFrom = 0; plane.form = 1; plane.morphT = 0.46; // mid-fold
    state.dayPhase = 0.58; state.storm = 0; state.stormTarget = 0;
    state.score = 2310;
    say('Re-folding DART → GLIDER for the slalom ahead', 30);
  } else if (name === 'rescue') {
    const raft = world.rafts[0];
    raft.x = 0; raft.y = -6000; raft.rescued = false;
    const leg = {
      kind: MISSION_KINDS[2], index: 0, done: false, failed: false,
      progress: 0, need: 1, timer: 40, limit: 0, note: '',
      x: raft.x, y: raft.y, alt: 45,
      label: 'Raft Rescue · survivor in the water',
    };
    state.leg = leg; state.sortieIndex = 3;
    plane.form = 2; plane.morphFrom = 2; plane.morphT = 1;
    plane.x = raft.x - 170; plane.y = raft.y - 390;
    plane.heading = 0.09; plane.alt = 58; plane.speed = 31;
    plane.throttle = 0.44; plane.roll = -0.2; plane.pitch = -0.04;
    plane.cargo = 0;
    state.dayPhase = 0.34; state.storm = 0; state.stormTarget = 0;
    state.score = 3120;
    say('STOL wing, 60 kt over the raft — winch ready', 30);
  } else if (name === 'storm') {
    const rw = world.runways[0];
    const leg = {
      kind: MISSION_KINDS[4], index: 0, done: false, failed: false,
      progress: 0, need: 1, timer: 65, limit: 0, note: '',
      x: rw.x, y: rw.y, alt: 60, runway: rw,
      label: 'Storm Delivery · Kestrel Strip',
    };
    state.leg = leg; state.sortieIndex = 4;
    plane.form = 0; plane.morphFrom = 0; plane.morphT = 1;
    plane.x = rw.x - 90; plane.y = rw.y - 1380;
    plane.heading = 0.06; plane.alt = 215; plane.speed = 128;
    plane.throttle = 0.92; plane.roll = 0.3; plane.pitch = -0.03;
    state.dayPhase = 0.7; state.storm = 0.92; state.stormTarget = 0.92;
    state.flash = 0.35;
    state.score = 4080;
    say('DART wing through the squall — strip lights ahead', 30);
  }
  state.hint = legHint(state.leg, plane);
  // Settle ambient life around the pose.
  for (let i = 0; i < 30; i++) {
    for (const bird of state.birds) { bird.x = plane.x + (rng() - 0.5) * 3600; bird.y = plane.y + (rng() - 0.5) * 3600; }
  }
  state.traffic.x = plane.x + 1500; state.traffic.y = plane.y + 2600;
}

if (shot) stageShot(shot); else newSortie();

let last = performance.now();
function loop(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!state.paused && !shot) step(dt);
  if (shot) { state.time += dt; state.flash = Math.max(0, state.flash - dt * 0.4); }
  frame();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Headless playtest hooks: the same sim the browser runs, steppable.
window.__morphwing = {
  state, plane, world,
  stepSeconds(seconds, autopilot = true) {
    state.autopilot = autopilot;
    const steps = Math.floor(seconds * 30);
    for (let i = 0; i < steps; i++) step(1 / 30);
    return {
      score: state.score, leg: state.leg?.label, legIndex: state.sortieIndex,
      form: FORMS[plane.form].name, morphs: plane.morphs,
      speedKt: Math.round(plane.speed * 1.944), altFt: Math.round(plane.alt * 3.281),
      fuel: Math.round(plane.fuel), hull: Math.round(plane.hull),
      crashed: plane.crashed, distanceKm: +(plane.distance / 1000).toFixed(1),
      sortiesDone: state.sortiesDone,
    };
  },
};
