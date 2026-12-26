import type { QueryClient } from '@tanstack/react-query';
import type { Dataset } from './types';
import { requestedPeriod } from './scout-agent';
import { loadDataset } from './provider';
import { archiveLogs, combineSeason, results, season } from './season';
import { fetchDirectory, fetchTracking, SEASONS } from './tracking';

/** Use the same cache and digest keys as the visible pages. Never mutate page
 * filters or answer a question about a different season using the current file. */
export async function scoutDataset(client: QueryClient, data: Dataset, query: string, watchlist: boolean) {
  if (data.mode === 'demo' || data.manifest.playerStatsSource !== 'NBA verified boxes') return data;
  const {season: requested, seasonType: stage} = requestedPeriod(data, query);
  if (!SEASONS.slice(0, 4).includes(requested)) return data;
  const same = requested === data.manifest.selectedSeason && stage === data.manifest.selectedType;
  const needsArchive = requested === '2025-26' && (watchlist || /近|last\b|recent/i.test(query));
  if (same && !needsArchive) return data;
  const archive = needsArchive ? await client.fetchQuery({
    queryKey: ['daily-archive'], queryFn: archiveLogs, staleTime: Infinity, retry: 1
  }) : [];
  if (same) return {...data, daily:[...(data.daily??[]).filter(x=>x.season!==requested),...archive]};
  const [base,games,directory] = await Promise.all([
    client.fetchQuery({queryKey:['dataset',false,false,true],queryFn:()=>loadDataset(true),staleTime:300000,retry:1}),
    client.fetchQuery({queryKey:['season-results'],queryFn:results,staleTime:Infinity,retry:1}),
    client.fetchQuery({queryKey:['tracking-catalogue'],queryFn:({signal})=>fetchDirectory(signal),staleTime:300000,retry:1}),
  ]);
  const ref=directory.refs.find(r=>r.season===requested&&r.type===stage);
  if (base.status.isDemo || (!ref && !(requested===season && stage==='playoffs'))) throw Error('Season snapshot unavailable');
  const file=ref ? await client.fetchQuery({
    queryKey:['tracking',ref.file,ref.sha256],
    queryFn:({signal})=>fetchTracking(ref,signal,directory.codes),
    staleTime:Infinity,gcTime:180000,retry:1,
  }) : undefined;
  return combineSeason({...base,dataset:{...base.dataset,daily:archive}},file,directory,games,requested,stage).dataset;
}
