"use client"

import { useEffect, useState } from "react"
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Gamepad2, GripVertical, Loader2, Plus, TreePine, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import { AddGameDialog } from "@/components/admin/add-game-dialog"
import { apiService } from "@/services/api.service"
import { MAX_CHRISTMAS_PROMO_GAMES } from "helper"
import type { ChristmasPromo, Game } from "helper"

function GameRow({ game, onRemove }: { game: Game; onRemove: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: game.id })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="flex items-center gap-3 bg-card border border-border rounded-lg px-3 py-2.5 touch-manipulation"
    >
      <button
        {...attributes}
        {...listeners}
        className="touch-none p-1 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground shrink-0"
        aria-label="Reordenar"
      >
        <GripVertical className="h-5 w-5" />
      </button>
      <div className="w-9 h-9 rounded overflow-hidden bg-muted flex items-center justify-center shrink-0">
        {game.defaultLogo ? (
          <img loading="lazy" decoding="async" src={game.defaultLogo} alt={game.name} className="w-full h-full object-cover" />
        ) : (
          <Gamepad2 className="h-4 w-4 text-muted-foreground/50" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{game.name}</p>
        <p className="text-xs text-muted-foreground truncate">{game.providerName ?? ""}</p>
      </div>
      {!game.isActive && (
        <Badge variant="secondary" className="text-xs shrink-0" title="Los jugadores no lo ven mientras esté inactivo">
          Inactivo
        </Badge>
      )}
      <button
        onClick={() => onRemove(game.id)}
        className="p-1.5 text-muted-foreground hover:text-destructive transition-colors shrink-0"
        aria-label="Quitar"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

interface ChristmasPromoEditorProps {
  promo: ChristmasPromo
  saving: boolean
  onSave: (promo: ChristmasPromo) => Promise<boolean>
}

/** Toggle, title and ordered game list of the players' home Christmas section. */
export function ChristmasPromoEditor({ promo, saving, onSave }: ChristmasPromoEditorProps) {
  const [enabled, setEnabled] = useState(promo.enabled)
  const [title, setTitle] = useState(promo.title)
  const [games, setGames] = useState<Game[]>([])
  const [loadingGames, setLoadingGames] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    let active = true
    apiService.get<Game[]>("/settings/casino/christmas-games")
      .then(res => { if (active && res.success && res.data) setGames(res.data) })
      .finally(() => { if (active) setLoadingGames(false) })
    return () => { active = false }
  }, [])

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setGames(prev => arrayMove(prev, prev.findIndex(g => g.id === active.id), prev.findIndex(g => g.id === over.id)))
    setDirty(true)
  }

  const handleAdd = (game: Game) => {
    setGames(prev => (prev.some(g => g.id === game.id) ? prev : [...prev, game]))
    setDirty(true)
  }

  const handleRemove = (id: string) => {
    setGames(prev => prev.filter(g => g.id !== id))
    setDirty(true)
  }

  const handleSave = async () => {
    const ok = await onSave({ enabled, title: title.trim(), gameIds: games.map(g => g.id) })
    if (ok) setDirty(false)
  }

  const full = games.length >= MAX_CHRISTMAS_PROMO_GAMES
  const titleInvalid = title.trim().length === 0

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 rounded-lg border bg-card px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-500/10 text-red-500">
            <TreePine className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-medium">Mostrar sección navideña</p>
            <p className="text-xs text-muted-foreground">
              Aparece en el home entre los proveedores y &quot;Últimos juegos&quot;.
            </p>
          </div>
        </div>
        <Switch checked={enabled} onCheckedChange={v => { setEnabled(v); setDirty(true) }} />
      </div>

      <div className="space-y-2">
        <Label htmlFor="christmas-title">Título</Label>
        <Input
          id="christmas-title"
          value={title}
          maxLength={60}
          onChange={e => { setTitle(e.target.value); setDirty(true) }}
          placeholder="Especial Navidad"
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Juegos ({games.length}/{MAX_CHRISTMAS_PROMO_GAMES})</p>
            <p className="text-xs text-muted-foreground">Arrastrá para reordenar.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)} disabled={full}>
            <Plus className="h-4 w-4 mr-1.5" />
            Agregar
          </Button>
        </div>

        {loadingGames ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
          </div>
        ) : games.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground border border-dashed rounded-lg">
            Todavía no hay juegos. Sin juegos la sección no se muestra.
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={games.map(g => g.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {games.map(game => <GameRow key={game.id} game={game} onRemove={handleRemove} />)}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <Button onClick={handleSave} disabled={saving || !dirty || titleInvalid || loadingGames}>
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {saving ? "Guardando..." : "Guardar"}
      </Button>

      <AddGameDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={handleAdd}
        existingGameIds={new Set(games.map(g => g.id))}
        title="Agregar juego a Navidad"
      />
    </div>
  )
}
