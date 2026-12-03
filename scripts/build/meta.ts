/**
 * data/meta.json: which source files (URL, licence, size, sha256, download
 * date) the generated data was built from. The download date is the GeoNames
 * snapshot date, since GeoNames keeps no old dumps.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';

import { compareStrings, readJson, writeJson } from '../lib/io.js';
import { cachePath, dataPath } from '../lib/paths.js';

interface ManifestEntry {
  file: string;
  url: string;
  provider: string;
  licence: string;
  bytes: number;
  sha256: string;
  downloadedAt: string;
}

export async function writeMeta(): Promise<void> {
  const manifestPath = cachePath('download-manifest.json');
  if (!existsSync(manifestPath)) throw new Error('Run `npm run download` first');
  const manifest = readJson<Record<string, ManifestEntry>>(manifestPath);
  const sources = Object.values(manifest).sort((a, b) => compareStrings(a.file, b.file));
  const wikidata = ['countryFacts', 'countryLanguages', 'euMembership', 'subdivisionLanguages', 'subdivisions'].map((name) => {
    const snapshot = readJson<{ retrieved: string; rows: unknown[] }>(`${dataPath('..', 'overlays', 'wikidata', `${name}.json`)}`);
    return { query: name, retrieved: snapshot.retrieved, rows: snapshot.rows.length };
  });
  // Committed source files (not downloaded): listed apart, so they do not move DATA_DATE.
  const sheetsPath = dataPath('sources', 'address-rules.json');
  const committed = existsSync(sheetsPath) ? [{
    file: 'data/sources/address-rules.json',
    url: 'https://www.upu.int/en/postal-solutions/programmes-services/addressing-solutions',
    provider: 'Universal Postal Union (UPU), Postal addressing systems sheets',
    licence: 'see NOTICE',
    bytes: statSync(sheetsPath).size,
    sha256: createHash('sha256').update(readFileSync(sheetsPath)).digest('hex'),
    entries: Object.keys(readJson<Record<string, unknown>>(sheetsPath)).length,
  }] : [];
  const geonamesDate = sources.find((source) => source.file === 'countryInfo.txt')?.downloadedAt ?? null;
  // The date users see as DATA_DATE: the day the newest source file was downloaded.
  const dataDate = sources.map((source) => source.downloadedAt).sort().at(-1) ?? null;
  writeJson(dataPath('meta.json'), { dataDate, geonamesSnapshot: geonamesDate, sources, committed, wikidata }, 'lines');
}
