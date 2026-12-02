"use client"

import { useState, useRef, useEffect } from "react"
import { Loader2, Gamepad2, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { useGames } from "@/hooks/useGames"
import { useAuth } from "@/contexts/auth-context"
import type { Game } from "helper"
import { UserRole } from "helper"

/** Searchable, infinitely scrolling picker of active games. */
export function AddGameDialog({
  open,
  onClose,
  onAdd,
  existingGameIds,
  title = "Agregar juego",
}: {
  open: boolean
  onClose: () => void
  onAdd: (game: Game) => void
  existingGameIds: Set<string>
  title?: string
}) {
  const [search, setSearch] = useState("")
  const { role } = useAuth()
  const isOwner = role === UserRole.OWNER
  const { games, loading, loadMore, hasMore, loadingMore } = useGames({ activeOnly: true, search })
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting && hasMore && !loadingMore) loadMore() },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, hasMore, loadingMore])

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar juego..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : games.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">Sin resultados</p>
          ) : (
            games.map(game => {
              const already = existingGameIds.has(game.id)
              return (
                <button
                  key={game.id}
                  disabled={already}
                  onClick={() => { onAdd(game); onClose() }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left"
                >
                  <div className="w-8 h-8 rounded overflow-hidden bg-muted flex items-center justify-center shrink-0">
                    {game.defaultLogo ? (
                      <img loading="lazy" decoding="async" src={game.defaultLogo} alt={game.name} className="w-full h-full object-cover" />
                    ) : (
                      <Gamepad2 className="h-3.5 w-3.5 text-muted-foreground/50" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{game.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{game.providerName}{isOwner && game.rtp != null ? ` · RTP ${game.rtp}%` : ''}</p>
                  </div>
                  {already && <Badge variant="secondary" className="text-xs shrink-0">Ya agregado</Badge>}
                </button>
              )
            })
          )}
          <div ref={sentinelRef} />
          {loadingMore && (
            <div className="flex justify-center py-3">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
