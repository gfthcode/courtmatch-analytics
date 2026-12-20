import type { AvatarSize, Player } from '../lib/types';
import { PlayerPhoto } from './PlayerPhoto';

export const playerHeadshotUrl = (player: Player) =>
  player.headshotUrl || `https://cdn.nba.com/headshots/nba/latest/1040x760/${encodeURIComponent(player.id)}.png`;

export function PlayerAvatar({ player, size = 'medium', square = false }: { player: Player; size?: AvatarSize; square?: boolean }) {
  const initials = player.shortName.split(/\s+/).map(part => part[0]).join('').slice(0, 2);
  return <span className={['avatar','avatar-'+size,square?'avatar-square':''].join(' ')} aria-label={player.name}>
    <span aria-hidden="true">{initials}</span>
    <PlayerPhoto nba={Number(player.id)} espn={player.espnId} custom={player.headshotUrl}/>
  </span>;
}
