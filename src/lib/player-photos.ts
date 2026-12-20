import { z } from 'zod';

const id = z.number().int().positive();
export const photoFields = {
  matchupPortraitIds: z.array(z.tuple([id, id])).min(1),
  matchupPortraitRecordCount: id,
};

export function photoIds(raw: unknown) {
  const data = z.object(photoFields).parse(raw);
  const ids = new Map(data.matchupPortraitIds);
  if (ids.size !== data.matchupPortraitRecordCount || ids.size !== data.matchupPortraitIds.length ||
      new Set(ids.values()).size !== ids.size) throw new Error('Invalid player photo mapping');
  return ids;
}

// Team, name and jersey number never determine the URL. Only use the
// crosswalk for an ESPN image. NBA photo endpoints always take NBA IDs.
export function photoSources(nba: number, espn?: number, custom?: string) {
  const sources: string[] = [];
  if (Number.isSafeInteger(nba) && nba > 0) {
    if (espn && Number.isSafeInteger(espn) && espn > 0) {
      sources.push('https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/'+espn+'.png&w=150&h=110');
    }
    sources.push('https://ak-static.cms.nba.com/wp-content/uploads/headshots/nba/latest/260x190/'+nba+'.png',
      'https://cdn.nba.com/headshots/nba/latest/1040x760/'+nba+'.png');
  }
  if (custom && !sources.includes(custom)) sources.unshift(custom);
  return sources;
}
