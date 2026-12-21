import { useMemo, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { useTrackingData } from '../lib/use-tracking';
import { rankingSeasons, seasonRankings } from '../lib/season-rankings';
import { DataGate, SnapshotProvider, useSettings } from '../state';

export function RankingSnapshot({children,home=false}:{children:ReactNode;home?:boolean}) {
  const {forceDemo,simulateError}=useSettings();
  if (forceDemo || simulateError || import.meta.env.VITE_DATA_MODE?.trim()==='demo')
    return <DataGate>{children}</DataGate>;
  return <VerifiedRankings home={home}>{children}</VerifiedRankings>;
}

function VerifiedRankings({children,home}:{children:ReactNode;home:boolean}) {
  const [params]=useSearchParams();
  const en=useLanguage().language==='en';
  const season=home ? rankingSeasons[0] : params.get('season') || rankingSeasons[0];
  const type=!home && params.get('type')==='playoffs'?'playoffs':'regular';
  const index=rankingSeasons.indexOf(season);
  const supported=index>=0 && !(index===0 && type==='playoffs');
  const prior=rankingSeasons[index+1];
  const now=useTrackingData(season,type,supported);
  const before=useTrackingData(prior,type,supported && !!prior);
  const file=now.files?.[0], previous=before.files?.[0], directory=now.directory;
  const value=useMemo(()=>file && directory && (!prior || previous)
    ? seasonRankings(file,previous,directory):undefined,[file,previous,directory,prior]);
  if (!supported || now.failed || (prior && before.failed)) return <section className="empty" role="alert">
    <p>{!supported ? (en?'No rankings for this season and stage.':'该赛季和阶段尚无榜单。')
      : (en?'Could not verify ranking data.':'榜单数据未通过加载校验。')}</p>
    <Link to="/rankings">{en?'Current regular season':'本赛季常规赛'}</Link>
    <button onClick={()=>window.location.reload()}>{en?'Retry':'重试'}</button>
  </section>;
  if (!value) return <p role="status">{season} · {en?'Loading rankings…':'正在加载排行榜…'}</p>;
  return <SnapshotProvider value={value}>{children}</SnapshotProvider>;
}
