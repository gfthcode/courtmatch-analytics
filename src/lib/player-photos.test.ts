import { describe, expect, it } from 'vitest';
import { photoIds, photoSources } from './player-photos';

describe('NBA photo identities', () => {
  it('uses only the mapped remote ID to request the resized image', () => {
    const map = photoIds({matchupPortraitIds:[[201939,3975]],matchupPortraitRecordCount:1});
    const sources = photoSources(201939,map.get(201939));
    expect(sources[0]).toContain('espncdn.com/combiner/i?img=/i/headshots/nba/players/full/3975.png');
    expect(sources[1]).toContain('/260x190/201939.png');
    expect(photoSources(201939,3975,sources[2])).toEqual(sources);
  });
  it('does not guess photo IDs for unmatched or invalid players', () => {
    expect(photoSources(12345).every(u => u.includes('nba.com/'))).toBe(true);
    expect(photoSources(NaN,3975)).toEqual([]);
    expect(photoSources(0,0,'/demo/player.png')).toEqual(['/demo/player.png']);
  });
  it.each([
    [[1,2],[1,3]], [[1,2],[3,2]], [[1,2],[3,0]], [[1,2],[3,1.5]], [[1,2]], [],
  ])('rejects invalid, duplicate or incomplete entries %j', (...rows) => {
    expect(() => photoIds({matchupPortraitIds:rows,matchupPortraitRecordCount:2})).toThrow();
  });
});
