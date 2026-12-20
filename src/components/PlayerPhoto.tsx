import { useState } from 'react';
import { photoSources } from '../lib/player-photos';

export function PlayerPhoto({ nba, espn, custom }: { nba: number; espn?: number; custom?: string }) {
  const sources = photoSources(nba, espn, custom);
  const [failure, setFailure] = useState<{ id: string; index: number }>();
  const id = sources[0];
  const index = id === failure?.id ? failure?.index ?? 0 : 0;
  const src = sources[index];
  if (!src) return null;
  return <img key={src} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
    crossOrigin={src.startsWith('https://a.espncdn.com/') ? 'anonymous' : undefined}
    onLoad={event => event.currentTarget.classList.add('is-loaded')}
    onError={() => setFailure({id,index:index+1})} />;
}
