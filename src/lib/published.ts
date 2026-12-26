import { z } from 'zod';

export const seasonCoverage = z.object({
  season:z.literal('2026-27'), through:z.iso.date(), advancedThrough:z.iso.date(),
  counts:z.object({finals:z.number().int().positive().max(1230)}),
}).refine(s=>s.advancedThrough<=s.through,'Invalid possession coverage');

/** One catalogue per page lifetime. Failed reads are evicted so a retry is useful.
 * Each tab stays on its chosen snapshot until reloaded. A mismatched response is
 * never put in the shared cache, even if a static host has already replaced it. */
export const dataRoot = (import.meta.env?.VITE_GITHUB_DATA_BASE_URL?.trim() ||
  (import.meta.env?.BASE_URL || '/') + 'data').replace(/\/$/, '');
const digests = /^[a-f0-9]{64}$/;
const pending = new Map<string, Promise<unknown>>();
const snapshots = new Map<string, Promise<Record<string, unknown>>>();

export async function readReleaseFile(name: string, digest: string, root = dataRoot) {
  if (!digests.test(digest) || !/^(?:events\/[1-9]\d*|[a-z0-9-]+)$/.test(name)) throw Error('Unlisted data');
  const url = root + '/' + name + '.json?v=' + digest.slice(0, 12);
  const response = await fetch(url, {cache: 'no-cache', signal: AbortSignal.timeout(30000)});
  if (!response.ok) throw Error(name + ' unavailable');
  const bytes = await response.arrayBuffer();
  const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2,'0')).join('');
  if (actual !== digest) throw Error('Mixed release: ' + name);
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
}

export function publishedManifest(root = dataRoot) {
  const existing = snapshots.get(root);
  if (existing) return existing;
  const request = fetch(root + '/manifest.json', {cache:'no-cache', signal:AbortSignal.timeout(20000)})
    .then(async response => {
      if (!response.ok) throw Error('Catalogue unavailable');
      const m = await response.json();
      if (!m || m.provider !== 'github-json' || m.league !== 'NBA' ||
          typeof m.isDemo !== 'boolean' || !['live', 'recently-updated', 'stale', 'demo'].includes(m.status) ||
          m.isDemo !== (m.status === 'demo')) throw Error('Invalid NBA catalogue');
      if (!m.isDemo && (m.seasonPreview !== undefined || m.playerStatsSource === 'NBA verified boxes')) {
        if (!seasonCoverage.safeParse(m.seasonPreview).success || m.playerStatsSource !== 'NBA verified boxes' ||
            m.playerStatsSeason !== m.seasonPreview.season || !m.seasonPreview.files) throw Error('Invalid season catalogue');
        const required = {players:'players',teams:'teams',daily:'daily',matchups:'matchups',
          playerStats:'player-stats',teamStats:'team-stats',playtypes:'playtypes',teamPlaytypes:'team-playtypes'};
        for (const [key, filename] of Object.entries(required)) {
          if (m[key] !== filename+'.json' || !digests.test(m.seasonPreview.files[filename])) throw Error('Missing entry: ' + key);
        }
      }
      return m as Record<string,unknown>;
    }).catch(error => { snapshots.delete(root); throw error; });
  snapshots.set(root, request);
  return request;
}

export async function releaseFile(name: string, root = dataRoot) {
  const manifest = await publishedManifest(root);
  const catalogue = manifest.seasonPreview as {files?:Record<string,string>} | undefined;
  const hash = catalogue?.files?.[name];
  if (manifest.isDemo || !hash || !digests.test(hash)) throw Error('Unlisted data: ' + name);
  const key = root + '/' + name + ':' + hash;
  if (!pending.has(key)) pending.set(key,readReleaseFile(name, hash, root).catch(error => {
    pending.delete(key);
    throw error;
  }));
  return pending.get(key)!;
}
