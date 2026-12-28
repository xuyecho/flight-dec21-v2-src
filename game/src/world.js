// MORPHWING world: a seeded archipelago of 14 islands, 6 runways,
// 36 course rings and 9 thermals over open sea. Pure data + terrain maths,
// no DOM, so the flight model and the renderer share one truth.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const ISLAND_NAMES = [
  'Kestrel Cay', 'Brineholm', 'Tern Rock', 'Vela Island', 'Cinder Atoll',
  'Gullspire', 'Marrow Bay', 'Saffron Isle', 'Dunmore', 'Petrel Shoal',
  'Amber Reef', 'Heron Holm', 'Saltmarsh', 'Windward Key',
];

const STRIP_NAMES = [
  'Kestrel Strip', 'Brineholm Field', 'Vela Municipal', 'Cinder Gravel',
  'Gullspire Top', 'Windward Strip',
];

export const WORLD = {
  islandCount: 14,
  runwayCount: 6,
  ringCount: 36,
  thermalCount: 9,
  seaLevel: 0,
  size: 24000, // metres across; the sea wraps softly at the edges
};

export function buildWorld(seed = 7) {
  const rnd = makeRng(seed * 2654435761);
  const islands = [];
  for (let i = 0; i < WORLD.islandCount; i++) {
    const ring = i === 0 ? 0 : 2600 + (i % 5) * 1900 + rnd() * 900;
    const ang = (i / WORLD.islandCount) * Math.PI * 2 + rnd() * 0.7;
    islands.push({
      name: ISLAND_NAMES[i],
      x: Math.cos(ang) * ring,
      y: Math.sin(ang) * ring,
      radius: 850 + rnd() * 1250,
      peak: 90 + rnd() * 340,
      hue: rnd(),
      seed: Math.floor(rnd() * 1e9),
    });
  }
  // Home island sits at the origin, gentle and green, with the main strip.
  islands[0].x = 0; islands[0].y = 0;
  islands[0].radius = 2100; islands[0].peak = 150;

  const runways = [];
  for (let i = 0; i < WORLD.runwayCount; i++) {
    const isl = islands[[0, 1, 3, 4, 5, 13][i]];
    const heading = rnd() * Math.PI;
    runways.push({
      name: STRIP_NAMES[i],
      island: isl.name,
      x: isl.x + (rnd() - 0.5) * isl.radius * 0.5,
      y: isl.y + (rnd() - 0.5) * isl.radius * 0.5,
      heading,
      length: 620 + rnd() * 380,
      width: 46,
      lit: i !== 3, // the gravel strip has no lights: a night decision
    });
  }
  runways[0].x = 0; runways[0].y = -300; runways[0].heading = 0;

  // Three ring courses of twelve: slalom, canyon dash, storm gates.
  const rings = [];
  for (let course = 0; course < 3; course++) {
    let x = (course - 1) * 3200, y = 1400 + course * 600, h = course * 0.9;
    for (let i = 0; i < 12; i++) {
      h += (rnd() - 0.5) * 0.85;
      x += Math.sin(h) * 780; y += Math.cos(h) * 780;
      rings.push({
        course, index: i, x, y,
        alt: 170 + rnd() * 330 + (course === 1 ? 60 : 0),
        radius: course === 0 ? 46 : course === 1 ? 34 : 40,
        heading: h,
      });
    }
  }

  const thermals = [];
  for (let i = 0; i < WORLD.thermalCount; i++) {
    const isl = islands[1 + (i % (WORLD.islandCount - 1))];
    thermals.push({
      x: isl.x + (rnd() - 0.5) * 900,
      y: isl.y + (rnd() - 0.5) * 900,
      radius: 260 + rnd() * 220,
      lift: 3.2 + rnd() * 3.4, // m/s, only a spread glider rides it well
    });
  }

  const rafts = [];
  for (let i = 0; i < 5; i++) {
    rafts.push({
      x: (rnd() - 0.5) * 15000, y: (rnd() - 0.5) * 15000,
      phase: rnd() * Math.PI * 2, rescued: false,
    });
  }
  return { seed, islands, runways, rings, thermals, rafts };
}

// Smooth island heightfield: overlapping gaussian cones with a rocky spine.
export function terrainHeight(world, x, y) {
  let h = -26; // seabed
  for (const isl of world.islands) {
    const dx = x - isl.x, dy = y - isl.y;
    const d2 = dx * dx + dy * dy;
    const r = isl.radius;
    if (d2 > r * r * 2.6) continue;
    const t = Math.exp(-d2 / (r * r * 0.62));
    const ridge = 1 + 0.16 * Math.sin(Math.atan2(dy, dx) * 5 + isl.seed % 7);
    h = Math.max(h, isl.peak * t * ridge - 14);
  }
  return h;
}

export function nearestRunway(world, x, y) {
  let best = null, bestD = Infinity;
  for (const rw of world.runways) {
    const d = Math.hypot(x - rw.x, y - rw.y);
    if (d < bestD) { bestD = d; best = rw; }
  }
  return { runway: best, distance: bestD };
}

// Signed distance to a runway centreline segment, for landing judgement.
export function runwayOffset(rw, x, y) {
  const fx = Math.sin(rw.heading), fy = Math.cos(rw.heading);
  const dx = x - rw.x, dy = y - rw.y;
  const along = dx * fx + dy * fy;
  const across = dx * fy - dy * fx;
  return { along, across, onStrip: Math.abs(along) < rw.length / 2 && Math.abs(across) < rw.width / 2 };
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function compassName(headingRad) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const deg = ((headingRad * 180 / Math.PI) % 360 + 360) % 360;
  return names[Math.round(deg / 45) % 8];
}
