import { useCallback, useEffect, useRef, useState } from 'react'
import { apiService } from '@/services/api.service'
import type { UserListItem, UserRole } from 'helper'

const PAGE_SIZE = 25

interface UseUserListOptions {
  role?: UserRole
  search?: string
}

/**
 * Backoffice users list, loaded a page at a time from GET /users/me/list
 * (infinite scroll). Changing role or search restarts from page 1; responses
 * that arrive after a newer request started are dropped.
 */
export function useUserList({ role, search }: UseUserListOptions) {
  const [users, setUsers] = useState<UserListItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const pageRef = useRef(0)
  const requestIdRef = useRef(0)
  const loadingRef = useRef(false)

  const fetchPage = useCallback(async (page: number, reset: boolean) => {
    const requestId = ++requestIdRef.current
    loadingRef.current = true
    setLoading(true)
    setError(null)

    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
    if (role) params.set('role', role)
    if (search) params.set('search', search)

    try {
      const response = await apiService.get<UserListItem[]>(`/users/me/list?${params.toString()}`)
      if (requestId !== requestIdRef.current) return

      if (response.success && response.data) {
        const pageUsers = response.data
        const pageTotal = response.meta?.total ?? 0
        pageRef.current = page
        setUsers(prev => {
          if (reset) return pageUsers
          // Offset pages can repeat a row if users were created meanwhile.
          const seen = new Set(prev.map(u => u.id))
          return [...prev, ...pageUsers.filter(u => !seen.has(u.id))]
        })
        if (pageUsers.length > 0 || reset) setTotal(pageTotal)
        setHasMore(pageUsers.length === PAGE_SIZE && page * PAGE_SIZE < pageTotal)
      } else {
        setError(response.error?.message || 'No se pudieron cargar los usuarios')
        setHasMore(false)
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios')
      setHasMore(false)
    } finally {
      if (requestId === requestIdRef.current) {
        loadingRef.current = false
        setLoading(false)
      }
    }
  }, [role, search])

  const reload = useCallback(() => {
    setHasMore(true)
    return fetchPage(1, true)
  }, [fetchPage])

  useEffect(() => {
    setUsers([])
    setTotal(0)
    reload()
  }, [reload])

  const loadMore = useCallback(() => {
    if (loadingRef.current || !hasMore || error) return
    fetchPage(pageRef.current + 1, false)
  }, [fetchPage, hasMore, error])

  /** Patch one loaded row in place (after block, balance change...) without refetching the list. */
  const patchUser = useCallback((id: string, patch: Partial<UserListItem>) => {
    setUsers(prev => prev.map(u => (u.id === id ? { ...u, ...patch } : u)))
  }, [])

  return { users, total, loading, hasMore, error, loadMore, reload, patchUser }
}
