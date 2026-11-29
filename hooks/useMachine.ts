'use client';

import { useQuery } from '@tanstack/react-query';
import type { Address } from 'viem';
import { type Item, loadItemMeta, loadMachine, loadRoles } from '@/lib/machine';

export function useMachineData(machine: Address) {
  return useQuery({
    queryKey: ['machine', machine],
    queryFn: () => loadMachine(machine),
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export function useRoles(machine: Address, account?: Address) {
  return useQuery({
    queryKey: ['roles', machine, account],
    queryFn: () => loadRoles(machine, account!),
    enabled: !!account,
    staleTime: 60_000,
  });
}

export function useItemMeta(items: Item[] | undefined, enabled: boolean) {
  const keys = (items ?? []).map((i) => i.key).sort().join(',');
  return useQuery({
    queryKey: ['itemMeta', keys],
    queryFn: () => loadItemMeta(items ?? []),
    enabled: enabled && !!items?.length,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}
