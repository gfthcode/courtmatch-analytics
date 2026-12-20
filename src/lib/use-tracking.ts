import { useQueries, useQuery } from '@tanstack/react-query';
import { fetchDirectory, fetchTracking, ROLLUP, SEASONS, type TrackingFile } from './tracking';

type Part = { data?: TrackingFile; isPending: boolean; isError: boolean };
function combine(parts: Part[]) {
  return {
    files: parts.flatMap(part => part.data ? [part.data] : []),
    failed: parts.some(part => part.isError),
    pending: parts.some(part => part.isPending),
  };
}

export function useTrackingDirectory(enabled: boolean) {
  return useQuery({queryKey:['tracking-catalogue'],queryFn:({signal}) => fetchDirectory(signal),
    staleTime:300000,retry:1,enabled});
}

// Home, deep links and comparisons share one verified file per season.
// Keep the query key tied to the full digest, even if a source file is replaced in place.
export function useTrackingData(season: string, type: string, enabled = true) {
  const directory = useTrackingDirectory(enabled);
  const refs = enabled ? directory.data?.refs.filter(r => r.type===type &&
    (season===ROLLUP ? SEASONS.slice(1,4).includes(r.season) : r.season===season)) ?? [] : [];
  const snapshots = useQueries({queries:refs.map(ref => ({
    queryKey:['tracking',ref.file,ref.sha256], queryFn:({signal}:{signal:AbortSignal}) => fetchTracking(ref,signal,directory.data!.codes),
    staleTime:Infinity, gcTime:180000, retry:1,
  })),combine});
  const unavailable = refs.length !== (season===ROLLUP ? 3 : 1);
  const failed = directory.isError || snapshots.failed;
  const pending = directory.isPending || snapshots.pending;
  const ready = enabled && !unavailable && !pending && !failed && !!directory.data && refs.length===snapshots.files.length;
  return { directory: directory.data, ready, unavailable, pending, failed, files: ready ? snapshots.files : undefined };
}
