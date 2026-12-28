// MORPHWING flight model. The hook: one airframe, three wing forms.
// Pressing 1/2/3 re-folds the wing in the air over ~2.4 s; span, sweep,
// stall speed, turn rate, climb, fuel burn and the silhouette all change
// together, so the right form is a decision on every leg of a sortie.

import { terrainHeight, runwayOffset, wrapAngle } from './world.js';

export const FORMS = [
  {
    id: 'dart', name: 'DART', key: '1',
    blurb: 'swept fast wing — dash legs, canyon runs',
    span: 9.4, sweep: 0.92, chord: 1.5,
    cruise: 118, maxSpeed: 168, stall: 52,
    turn: 0.52, climb: 13, sink: 4.6, burn: 2.35,
    accent: '#ff7847', flap: 0,
  },
  {
    id: 'glider', name: 'GLIDER', key: '2',
    blurb: 'long spread wing — slalom rings, thermal soaring',
    span: 17.8, sweep: 0.12, chord: 1.15,
    cruise: 58, maxSpeed: 92, stall: 26,
    turn: 1.05, climb: 7.5, sink: 1.1, burn: 0.55,
    accent: '#39d0c4', flap: 0.15,
  },
  {
    id: 'stol', name: 'STOL', key: '3',
    blurb: 'stub wing + big flaps — rescue, cargo, short strips',
    span: 7.6, sweep: 0.3, chord: 2.3,
    cruise: 44, maxSpeed: 74, stall: 19,
    turn: 0.8, climb: 9.5, sink: 2.2, burn: 1.05,
    accent: '#ffc53d', flap: 1,
  },
];

export function createPlane() {
  return {
    x: 0, y: -1500, alt: 320,
    heading: 0, speed: 62, vspeed: 0,
    throttle: 0.62, pitch: 0, roll: 0,
    form: 1, morphFrom: 1, morphT: 1, // morphT 1 = settled in `form`
    fuel: 100, hull: 100, cargo: 0, passengers: 0,
    grounded: false, stalled: false, crashed: false,
    morphs: 0, distance: 0, airtime: 0,
  };
}

// Interpolated wing geometry + performance while a morph is travelling.
export function wingState(plane) {
  const a = FORMS[plane.morphFrom], b = FORMS[plane.form];
  const t = plane.morphT;
  const e = t * t * (3 - 2 * t); // smoothstep: servos ease at both ends
  const mix = (k) => a[k] + (b[k] - a[k]) * e;
  return {
    span: mix('span'), sweep: mix('sweep'), chord: mix('chord'),
    cruise: mix('cruise'), maxSpeed: mix('maxSpeed'), stall: mix('stall'),
    turn: mix('turn'), climb: mix('climb'), sink: mix('sink'),
    burn: mix('burn'), flap: mix('flap'),
    accent: b.accent, morphing: t < 1, morphT: t,
  };
}

export function startMorph(plane, formIndex) {
  if (formIndex === plane.form || plane.crashed) return false;
  plane.morphFrom = plane.morphT < 1 ? plane.form : plane.form;
  plane.form = formIndex;
  plane.morphT = 0;
  plane.morphs++;
  return true;
}

// input: {turn -1..1, pitch -1..1, throttleDelta, brake}
export function stepPlane(plane, input, dt, world) {
  const events = [];
  if (plane.crashed) return events;
  if (plane.morphT < 1) {
    plane.morphT = Math.min(1, plane.morphT + dt / 2.4);
    if (plane.morphT >= 1) events.push({ type: 'morph-done', form: plane.form });
  }
  const wing = wingState(plane);

  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;

  const targetRoll = (input.turn || 0) * 0.85;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.2);
  const speedFactor = clamp(plane.speed / Math.max(wing.cruise, 1), 0.45, 1.5);
  plane.heading = wrapAngle(
    plane.heading + Math.sin(plane.roll) * wing.turn * dt / Math.max(speedFactor, 0.6));

  const targetPitch = (input.pitch || 0) * 0.42;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.6);

  // Energy: throttle and dive feed speed; climb, drag and morphing bleed it.
  const thrust = plane.throttle * (wing.maxSpeed - wing.stall) + wing.stall * 0.55;
  const drag = plane.speed * plane.speed * 0.0016 * (1.6 - wing.sweep);
  let accel = (thrust - plane.speed) * 0.16 - drag * 0.12
    - Math.sin(plane.pitch) * 9.8 * 0.55
    - (wing.morphing ? 2.6 : 0)
    - (input.brake ? 14 : 0);
  plane.speed = clamp(plane.speed + accel * dt, 0, 190);

  plane.stalled = !plane.grounded && plane.speed < wing.stall;
  let climb = Math.sin(plane.pitch) * plane.speed * 0.62
    + (plane.throttle - 0.45) * wing.climb * 0.55
    - wing.sink * (plane.throttle < 0.12 ? 1 : 0.35);
  if (plane.stalled) climb -= 11;
  // Thermals: a spread wing converts rising air into free altitude.
  for (const th of world.thermals) {
    const d = Math.hypot(plane.x - th.x, plane.y - th.y);
    if (d < th.radius) {
      const grip = plane.form === 1 ? 1 : plane.form === 2 ? 0.45 : 0.12;
      climb += th.lift * grip * (1 - d / th.radius);
      if (plane.form === 1) events.push({ type: 'thermal', lift: th.lift });
    }
  }
  plane.vspeed += (climb - plane.vspeed) * Math.min(1, dt * 1.8);
  plane.alt += plane.vspeed * dt;

  const vx = Math.sin(plane.heading) * plane.speed;
  const vy = Math.cos(plane.heading) * plane.speed;
  plane.x += vx * dt; plane.y += vy * dt;
  plane.distance += plane.speed * dt;
  if (!plane.grounded) plane.airtime += dt;

  plane.fuel = Math.max(0, plane.fuel - wing.burn * (0.25 + plane.throttle) * dt * 0.15);

  // Ground contact: runway, beach, hillside or sea each read differently.
  const ground = Math.max(terrainHeight(world, plane.x, plane.y), 0);
  let onStrip = false;
  for (const rw of world.runways) {
    if (runwayOffset(rw, plane.x, plane.y).onStrip) { onStrip = true; break; }
  }
  const floor = onStrip ? Math.max(ground, 2) : ground;
  if (plane.alt <= floor + 1.2) {
    plane.alt = floor + 1.2;
    const sinkRate = -plane.vspeed;
    if (!plane.grounded && sinkRate > 0) {
      if (onStrip && sinkRate < 6 && plane.speed < 78) {
        events.push({ type: 'landed', quality: sinkRate < 2.2 ? 'greased' : 'firm' });
        plane.fuel = Math.min(100, plane.fuel + 55);
        plane.hull = Math.min(100, plane.hull + 30);
      } else if (ground <= 0.5 && plane.speed < 34 && plane.form === 2) {
        events.push({ type: 'ditched', quality: 'gentle' }); // STOL water landing
        plane.hull = Math.max(1, plane.hull - 6);
      } else if (sinkRate > 9 || plane.speed > 105) {
        plane.crashed = true;
        plane.hull = 0;
        events.push({ type: 'crashed', where: onStrip ? 'strip' : ground <= 0.5 ? 'sea' : 'hillside' });
      } else {
        plane.hull = Math.max(1, plane.hull - sinkRate * 4);
        events.push({ type: 'bounced', damage: Math.round(sinkRate * 4) });
        plane.vspeed = Math.abs(plane.vspeed) * 0.35;
        plane.alt += 6;
      }
    }
    if (plane.vspeed < 0) plane.vspeed = 0;
    plane.grounded = plane.speed < wing.stall * 0.9 || plane.throttle < 0.2;
    if (plane.grounded) plane.speed = Math.max(0, plane.speed - dt * 16);
  } else {
    plane.grounded = false;
  }
  if (plane.alt > 2600) { plane.alt = 2600; plane.vspeed = Math.min(plane.vspeed, 0); }
  return events;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function knots(ms) { return Math.round(ms * 1.944); }
export function feet(m) { return Math.round(m * 3.281); }
