import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Asked } from './grow';

/** What the practice app uses from outside: one of each kind, so every colour can be seen. */
export const OUTSIDE: Record<string, [before: string]> = {
  'src/web/tiles.ts': ["export const tile = (x: number, y: number) => `https://tile.openstreetmap.org/14/${x}/${y}.png`;\nexport const credit = 'OpenStreetMap';\n"],
  'src/routes/places.ts': ["export const find = (place: string) => fetch(`https://nominatim.openstreetmap.org/search?q=${place}`);\n"],
  'src/races/weather.ts': ["export const wind = (day: string) => fetch(`https://api.open-meteo.com/v1/forecast?day=${day}`);\n"],
  'src/routes/start.ts': ["export const first = ['ardennes.gpx', 'bruges.geojson'];\n"],
  'data/hikes/ardennes.gpx': ['<gpx/>\n'],
  'data/places/bruges.geojson': ['{}\n'],
  '.cairvio/unused-baseline.json': ['{ "note": "Only new unused findings fail.", "unused": ["exports: src/core/geo.ts: km", "exports: src/web/tiles.ts: credit", "dependencies: package.json: left-pad"] }\n'],
  '.cairvio/speed-baseline.json': ['{ "pages": { "index": { "firstMs": 700, "usableMs": 1400, "tapMs": null } } }\n'],
};
/** What the practice project wrote about them itself. */
export const LISTED = `"security": { "egress": ["tile.openstreetmap.org", "nominatim.openstreetmap.org"] },
  "licences": [
    { "name": "Map pictures", "hosts": ["tile.openstreetmap.org"], "licence": "ODbL 1.0", "terms": "https://www.openstreetmap.org/copyright", "commercial": "yes", "credit": "OpenStreetMap" },
    { "name": "Place search", "hosts": ["nominatim.openstreetmap.org"], "licence": "ODbL 1.0, one request a second", "terms": "https://operations.osmfoundation.org/policies/nominatim/", "commercial": "no" },
    { "name": "City places", "files": ["data/places/**"], "licence": "CC0 1.0", "terms": "https://creativecommons.org/publicdomain/zero/1.0/", "commercial": "yes" }
  ]`;
export const ACCEPTED = '"boundaries": ["The screens have no server code: src/web/page.ts imports src/server/app.ts"], "copies": ["src/routes/options.ts:howMany = src/web/list.ts:howMany"]';
/** The practice change asks a new service for the way. */
export const NEW_SERVICE = "export const way = (from: string, to: string) => fetch(`https://api.openrouteservice.org/v2/directions?from=${from}&to=${to}`);\n";

const most = (folder: string): number | undefined => { try { return (JSON.parse(readFileSync(join(folder, 'cairvio.json'), 'utf8')) as { size?: { maxLines?: number } }).size?.maxLines; } catch { return undefined; } };

/** What Cairvio would answer about all this, and what the person types in a terminal there. */
export const practiceAllow = (rest: Asked, pace = 1500): Asked => {
  const said = new Set<string>();
  return async (folder, args, seconds) => {
    const [command, flag] = args;
    if (command === 'practice-yes') { said.add(folder); return ''; }
    if (command === 'gate' && flag === '--ok-loosened') {
      const was = most(folder.replace(/-city-options$/, '')) ?? 400, now = most(folder) ?? 400;
      return now > was && !said.has(folder) ? `This change loosens the code rules:\n  size > maxLines: raised ${was} -> ${now}\nOnly the owner accepts this, typing in their own terminal (no pipe, no agent).\n` : 'nothing loosened that you have not accepted\n';
    }
    if (command === 'speed' && flag === '--update') {
      await new Promise((r) => setTimeout(r, pace));
      writeFileSync(join(folder, '.cairvio/speed-baseline.json'), '{ "pages": { "index": { "firstMs": 612, "usableMs": 1100, "tapMs": null } } }\n');
      return 'speed (index): first screen 612 ms, usable 1.1 s (a slow phone on slow 4G)\n';
    }
    if (command === 'unused') {
      const file = join(folder, '.cairvio/unused-baseline.json');
      const { note, unused } = JSON.parse(existsSync(file) ? readFileSync(file, 'utf8') : '{"unused":[]}') as { note?: string; unused: string[] };
      const left = unused.filter((u) => !u.endsWith('left-pad'));
      if (flag === '--update') { writeFileSync(file, `${JSON.stringify({ note, unused: left })}\n`); return `unused: ${left.length} found and taken as the baseline\n`; }
      return `unused: nothing new (${left.length} known${left.length < unused.length ? '; 1 known one is gone (--update takes them out)' : ''})\n`;
    }
    return rest(folder, args, seconds);
  };
};
