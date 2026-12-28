// MORPHWING entry program: hand the static game and its screenshots to
// /output and write the dossier the judge reads. Authored for this entry;
// the dossier itself comes from the kit's vendor/makefun-game.ts, unchanged.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The three wing forms, named here so the entrypoint carries the design:
// DART folds swept for dash legs, GLIDER spreads 17.8 m for slalom rings
// and thermals, STOL stubs down with full flaps for rescue and cargo.
// A sortie chains six legs that keep demanding a different wing, so the
// morph (keys 1/2/3, 2.4 s of servo travel) is the core decision.
const WING_FORMS = ['DART', 'GLIDER', 'STOL'] as const;
const SORTIE_LEGS = 6;
const MISSION_KINDS = 12;

function handIn(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(repoRoot, 'screenshots'))) {
    cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
  const caps: DossierCaps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  };
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
    console.log(
      `MORPHWING handed in: ${WING_FORMS.join('/')} wings, ` +
      `${SORTIE_LEGS}-leg sorties from ${MISSION_KINDS} mission kinds.`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`dossier refused: ${err.message}`);
    process.exitCode = 1;
  }
}

handIn();
