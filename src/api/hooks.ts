import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './index'

export const keys = {
  me: ['me'] as const,
  payout: ['payout'] as const,
  groups: ['groups'] as const,
  group: (id: string) => ['group', id] as const,
  run: (id: string) => ['run', id] as const,
  orders: (id: string) => ['orders', id] as const,
  stats: (id: string) => ['stats', id] as const,
  shopperPayout: (id: string) => ['shopperPayout', id] as const,
}

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: api.getMyProfile })
export const useGroups = () => useQuery({ queryKey: keys.groups, queryFn: api.listGroups })
export const useGroup = (id: string) => useQuery({ queryKey: keys.group(id), queryFn: () => api.getGroup(id) })
export const useRun = (id: string) => useQuery({ queryKey: keys.run(id), queryFn: () => api.getRun(id), refetchInterval: 30_000 })
export const useOrders = (id: string) => useQuery({ queryKey: keys.orders(id), queryFn: () => api.getOrders(id) })
export const useRunStats = (id: string) => useQuery({ queryKey: keys.stats(id), queryFn: () => api.getRunStats(id) })
export const useShopperPayout = (id: string, enabled = true) =>
  useQuery({ queryKey: keys.shopperPayout(id), queryFn: () => api.getShopperPayout(id), enabled })

/** Live-Updates: Runde, Bestellungen und Artikel neu laden, sobald sich etwas ändert. */
export function useRunLive(runId: string) {
  const qc = useQueryClient()
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(t)
      t = setTimeout(() => {
        qc.invalidateQueries({ queryKey: keys.run(runId) })
        qc.invalidateQueries({ queryKey: keys.orders(runId) })
        qc.invalidateQueries({ queryKey: keys.stats(runId) })
      }, 150)
    }
    const off = api.subscribeRun(runId, refresh)
    return () => { clearTimeout(t); off() }
  }, [runId, qc])
}

/** Mutation, die danach alles zur Runde neu lädt. */
export function useRunMutation<T>(runId: string, fn: (arg: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.run(runId) })
      qc.invalidateQueries({ queryKey: keys.orders(runId) })
      qc.invalidateQueries({ queryKey: keys.stats(runId) })
      qc.invalidateQueries({ queryKey: keys.groups })
    },
  })
}
