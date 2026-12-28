// MORPHWING sorties: 12 mission kinds, each one asking for a different
// wing. A sortie is a chain of legs; finishing a leg banks points and the
// next leg is dealt from the kinds, so a flight keeps re-folding the wing.

import { FORMS } from './flight.js';

export const MISSION_KINDS = [
  { id: 'slalom',    name: 'Ring Slalom',      form: 1, verb: 'Thread the rings',        points: 300 },
  { id: 'dash',      name: 'Canyon Dash',      form: 0, verb: 'Beat the clock through the gates', points: 340 },
  { id: 'rescue',    name: 'Raft Rescue',      form: 2, verb: 'Slow over the raft, winch them up', points: 380 },
  { id: 'cargo',     name: 'Cargo Drop',       form: 2, verb: 'Drop the crate on the flare', points: 320 },
  { id: 'storm',     name: 'Storm Delivery',   form: 0, verb: 'Punch the squall to the lit strip', points: 420 },
  { id: 'thermal',   name: 'Thermal Climb',    form: 1, verb: 'Soar the thermal, gain 400 m free', points: 300 },
  { id: 'photo',     name: 'Photo Pass',       form: 1, verb: 'Hold the summit in frame, low and slow', points: 280 },
  { id: 'medevac',   name: 'Medevac Run',      form: 0, verb: 'Patient aboard: fast, gentle, land soft', points: 460 },
  { id: 'supply',    name: 'Gravel Supply',    form: 2, verb: 'Land the unlit gravel strip', points: 360 },
  { id: 'race',      name: 'Harbour Race',     form: 0, verb: 'Low gates over the harbour, flat out', points: 340 },
  { id: 'survey',    name: 'Reef Survey',      form: 1, verb: 'Circle the reef at survey height', points: 260 },
  { id: 'nightmail', name: 'Night Mail',       form: 2, verb: 'Touch the lit strip after dark', points: 400 },
];

export function makeSortie(rng, world, count = 6) {
  const legs = [];
  let lastForm = -1;
  for (let i = 0; i < count; i++) {
    // Prefer kinds that force a re-fold from the previous leg's wing.
    let kind = MISSION_KINDS[Math.floor(rng() * MISSION_KINDS.length)];
    for (let tries = 0; tries < 6 && kind.form === lastForm; tries++) {
      kind = MISSION_KINDS[Math.floor(rng() * MISSION_KINDS.length)];
    }
    lastForm = kind.form;
    legs.push(makeLeg(kind, rng, world, i));
  }
  return legs;
}

function makeLeg(kind, rng, world, index) {
  const leg = {
    kind, index, done: false, failed: false, progress: 0,
    need: 1, timer: 0, limit: 0, note: '',
    x: 0, y: 0, alt: 300, label: kind.name,
  };
  if (kind.id === 'slalom' || kind.id === 'dash' || kind.id === 'race') {
    const course = kind.id === 'slalom' ? 0 : kind.id === 'dash' ? 1 : 2;
    leg.rings = world.rings.filter((r) => r.course === course).slice(0, kind.id === 'race' ? 6 : 8);
    leg.need = leg.rings.length;
    leg.limit = kind.id === 'dash' ? 95 : kind.id === 'race' ? 80 : 150;
    const first = leg.rings[0];
    leg.x = first.x; leg.y = first.y; leg.alt = first.alt;
    leg.label = `${kind.name} · ${leg.need} rings`;
  } else if (kind.id === 'rescue' || kind.id === 'medevac') {
    const raft = world.rafts[Math.floor(rng() * world.rafts.length)];
    leg.x = raft.x; leg.y = raft.y; leg.alt = 45;
    leg.need = kind.id === 'rescue' ? 1 : 2; // pickup, then (medevac) land
    leg.label = kind.id === 'rescue' ? 'Raft Rescue · survivor in the water' : 'Medevac · pickup then soft landing';
  } else if (kind.id === 'cargo') {
    const isl = world.islands[2 + Math.floor(rng() * 10)];
    leg.x = isl.x; leg.y = isl.y; leg.alt = 160;
    leg.label = `Cargo Drop · ${isl.name} flare`;
  } else if (kind.id === 'thermal') {
    const th = world.thermals[Math.floor(rng() * world.thermals.length)];
    leg.x = th.x; leg.y = th.y; leg.alt = 700; leg.need = 400;
    leg.label = 'Thermal Climb · gain 400 m engine-idle';
  } else if (kind.id === 'photo' || kind.id === 'survey') {
    const isl = world.islands[1 + Math.floor(rng() * 12)];
    leg.x = isl.x; leg.y = isl.y; leg.alt = isl.peak + 130; leg.need = 6;
    leg.label = `${kind.name} · ${isl.name}`;
  } else { // storm, supply, nightmail: a strip is the goal
    const rw = kind.id === 'supply'
      ? world.runways.find((r) => !r.lit) || world.runways[3]
      : world.runways[1 + Math.floor(rng() * (world.runways.length - 1))];
    leg.x = rw.x; leg.y = rw.y; leg.alt = 60; leg.runway = rw;
    leg.label = `${kind.name} · ${rw.name}`;
  }
  return leg;
}

export function legHint(leg, plane) {
  const form = FORMS[leg.kind.form];
  if (plane.form !== leg.kind.form) {
    return `Fold to ${form.name} [${form.key}] — ${form.blurb}`;
  }
  return leg.kind.verb;
}

export function scoreLeg(leg, secondsUsed) {
  const base = leg.kind.points;
  const timeBonus = leg.limit ? Math.max(0, Math.round((leg.limit - secondsUsed) * 2)) : 60;
  return base + timeBonus;
}
