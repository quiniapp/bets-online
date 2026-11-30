"use client"

import { useState, useEffect, useCallback, useRef, Suspense } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog"
import { DashboardLayout } from "@/components/dashboard-layout"
import { UserTreeView } from "@/components/admin/user-tree"
import { useUsers } from "@/hooks/useUsers"
import { useUserList } from "@/hooks/useUserList"
import { useDebounce } from "@/hooks/useDebounce"
import {
  Search, Edit, TreePine, Table, Loader2,
  Lock, Unlock, DollarSign, Key, UserPlus, History, UserCog
} from "lucide-react"
import { useRouter, useSearchParams } from "next/navigation"
import { UserStatus, UserRole } from "helper"
import type { Balance, UserListItem, UserTreeNode } from "helper"
import ROUTER from "@/routes"
import { formatChips } from "@/lib/utils"
import { apiService } from "@/services/api.service"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { ResetPasswordDialog } from "@/components/admin/reset-password-dialog"
import { UserDetailDialog } from "@/components/admin/user-detail-dialog"
import { ChipLoadDialog } from "@/components/admin/chip-load-dialog"
import { MovementsHistoryDialog } from "@/components/admin/movements-history-dialog"

type ViewMode = 'table' | 'tree'

// Filtros de rol según quién mira: el owner ve admins, cajeros y jugadores; el admin cajeros y jugadores.
const ROLE_FILTERS_BY_VIEWER: Record<string, UserRole[]> = {
  [UserRole.OWNER]: [UserRole.ADMIN, UserRole.CASHIER, UserRole.PLAYER],
  [UserRole.ADMIN]: [UserRole.CASHIER, UserRole.PLAYER],
  [UserRole.CASHIER]: [UserRole.PLAYER],
}
const ROLE_FILTER_LABELS: Record<string, string> = { ADMIN: 'Admins', CASHIER: 'Cajeros', PLAYER: 'Jugadores' }

const ROLE_LABELS: Record<string, string> = { OWNER: 'Propietario', ADMIN: 'Admin', CASHIER: 'Cajero', PLAYER: 'Jugador' }
const STATUS_LABELS: Record<string, string> = { ACTIVE: 'Activo', BLOCKED: 'Bloqueado' }
const roleLabel = (r: string) => ROLE_LABELS[r] ?? r
const statusLabel = (s: string) => STATUS_LABELS[s] ?? s

function formatDate(date: Date | string | null | undefined, withTime = false) {
  if (!date) return '-'
  const d = new Date(date)
  const dateStr = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })
  if (!withTime) return dateStr
  const timeStr = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  return `${dateStr} ${timeStr}`
}

interface ActionButtonsProps {
  user: UserListItem
  canPromote?: boolean
  onEdit: (id: string) => void
  onWallet: (user: UserListItem) => void
  onMovements: (user: UserListItem) => void
  onPromote?: (user: UserListItem) => void
  onResetPassword: (user: UserListItem) => void
  onToggleBlock: (user: UserListItem) => void
}

function ActionButtons({ user, canPromote, onEdit, onWallet, onMovements, onPromote, onResetPassword, onToggleBlock }: ActionButtonsProps) {
  const isBlocked = user.status === UserStatus.BLOCKED
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <Button
        variant="outline" size="sm"
        onClick={() => onWallet(user)}
        title="Gestionar saldo"
        className="text-yellow-600 border-yellow-300 hover:bg-yellow-50 hover:text-yellow-700"
      >
        <DollarSign className="h-3.5 w-3.5" />
      </Button>
      <Button variant="outline" size="sm" onClick={() => onMovements(user)} title="Ver movimientos">
        <History className="h-3.5 w-3.5" />
      </Button>
      {canPromote && user.role === UserRole.CASHIER && onPromote && (
        <Button
          variant="outline" size="sm"
          onClick={() => onPromote(user)}
          title="Promover a Admin"
          className="text-blue-600 border-blue-300 hover:bg-blue-50 hover:text-blue-700"
        >
          <UserCog className="h-3.5 w-3.5" />
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={() => onResetPassword(user)} title="Cambiar contraseña">
        <Key className="h-3.5 w-3.5" />
      </Button>
      <Button variant="outline" size="sm" onClick={() => onEdit(user.id)} title="Editar usuario">
        <Edit className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="outline" size="sm"
        onClick={() => onToggleBlock(user)}
        title={isBlocked ? "Desbloquear usuario" : "Bloquear usuario"}
        className={isBlocked ? "text-green-600 border-green-300 hover:bg-green-50" : "text-red-600 border-red-300 hover:bg-red-50"}
      >
        {isBlocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
      </Button>
    </div>
  )
}

function UsersPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { role } = useAuth()
  const { toast } = useToast()
  const [searchTerm, setSearchTerm] = useState("")
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL')
  const [viewMode, setViewMode] = useState<ViewMode>('table')
  const [selectedUser, setSelectedUser] = useState<UserListItem | null>(null)
  const [dialogType, setDialogType] = useState<'wallet' | 'movements' | 'reset-password' | 'detail' | null>(null)
  const [blockConfirmUser, setBlockConfirmUser] = useState<UserListItem | null>(null)
  const [blockLoading, setBlockLoading] = useState(false)
  const [promoteConfirmUser, setPromoteConfirmUser] = useState<UserListItem | null>(null)
  const [promoteLoading, setPromoteLoading] = useState(false)

  // Promover crea un administrador: solo el owner.
  const canPromote = role === UserRole.OWNER
  const roleFilters = ROLE_FILTERS_BY_VIEWER[role ?? ''] ?? []

  const debouncedSearch = useDebounce(searchTerm.trim(), 300)
  const searchQuery = debouncedSearch.length >= 2 ? debouncedSearch : ""

  const { users, total, loading, hasMore, error, loadMore, reload, patchUser } = useUserList({
    role: roleFilter === 'ALL' ? undefined : roleFilter,
    search: searchQuery || undefined,
  })

  // El árbol trae todo el subárbol: solo se pide al abrir esa vista.
  const { getUserTree } = useUsers({ autoLoad: false })
  const [userTree, setUserTree] = useState<UserTreeNode | null>(null)
  const [loadingTree, setLoadingTree] = useState(false)
  const loadTree = useCallback(async () => {
    setLoadingTree(true)
    try {
      const response = await getUserTree()
      if (response.success && response.data) setUserTree(response.data as unknown as UserTreeNode)
    } catch (error) {
      console.error('Error loading user tree:', error)
    } finally {
      setLoadingTree(false)
    }
  }, [getUserTree])

  useEffect(() => {
    if (viewMode === 'tree') loadTree()
    else setUserTree(null)
  }, [viewMode, loadTree])

  useEffect(() => {
    if (searchParams.get('refresh') === 'true') {
      reload()
      router.replace('/admin/users')
    }
  }, [searchParams, reload, router])

  // Scroll infinito: al ver el final de la lista se pide la página siguiente.
  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || viewMode !== 'table') return
    const observer = new IntersectionObserver(
      entries => { if (entries[0]?.isIntersecting) loadMore() },
      { rootMargin: '400px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, viewMode, users.length])

  // Tras operar con fichas solo se refresca el saldo de ese usuario.
  const refreshBalance = useCallback(async (userId: string) => {
    try {
      const res = await apiService.get<{ balance: Balance }>(`/chips/balance/${userId}`)
      if (res.success && res.data?.balance) patchUser(userId, { chipBalance: res.data.balance.chipBalance ?? 0 })
    } catch {
      // El saldo se corrige en la próxima carga.
    }
  }, [patchUser])

  const handleConfirmBlock = async () => {
    if (!blockConfirmUser) return
    const isBlocked = blockConfirmUser.status === UserStatus.BLOCKED
    setBlockLoading(true)
    try {
      const endpoint = isBlocked ? `/users/${blockConfirmUser.id}/unblock` : `/users/${blockConfirmUser.id}/block`
      const response = await apiService.post(endpoint, {})
      if (response.success) {
        toast({ title: isBlocked ? "Usuario desbloqueado" : "Usuario bloqueado", description: `${blockConfirmUser.username} fue ${isBlocked ? 'desbloqueado' : 'bloqueado'} correctamente` })
        patchUser(blockConfirmUser.id, { status: isBlocked ? UserStatus.ACTIVE : UserStatus.BLOCKED })
      } else {
        toast({ variant: "destructive", title: "Error", description: response.error?.message || "No se pudo cambiar el estado" })
      }
    } catch {
      toast({ variant: "destructive", title: "Error", description: "Error inesperado" })
    } finally {
      setBlockLoading(false)
      setBlockConfirmUser(null)
    }
  }

  const handleConfirmPromote = async () => {
    if (!promoteConfirmUser) return
    setPromoteLoading(true)
    try {
      const response = await apiService.post(`/users/${promoteConfirmUser.id}/promote`, {})
      if (response.success) {
        toast({ title: "Usuario promovido", description: `${promoteConfirmUser.username} ahora es administrador. Deberá iniciar sesión nuevamente.` })
        reload()
      } else {
        toast({ variant: "destructive", title: "Error", description: response.error?.message || "No se pudo promover el usuario" })
      }
    } catch {
      toast({ variant: "destructive", title: "Error", description: "Error inesperado" })
    } finally {
      setPromoteLoading(false)
      setPromoteConfirmUser(null)
    }
  }

  const getCreateUserHref = () => {
    if (role === UserRole.CASHIER) return ROUTER.CASHIER_CREATE_USER
    return ROUTER.CREATE_USER
  }

  const handleEditUser = (userId: string) => router.push(`${ROUTER.EDIT_USER}?id=${userId}`)
  const handleWallet = (user: UserListItem) => { setSelectedUser(user); setDialogType('wallet') }
  const handleMovements = (user: UserListItem) => { setSelectedUser(user); setDialogType('movements') }
  const handleResetPassword = (user: UserListItem) => { setSelectedUser(user); setDialogType('reset-password') }
  const handleViewDetail = (user: UserListItem) => { setSelectedUser(user); setDialogType('detail') }
  const handleCloseDialog = () => { setSelectedUser(null); setDialogType(null) }
  const handleToggleBlock = (user: UserListItem) => setBlockConfirmUser(user)

  return (
    <DashboardLayout title="Lista de Usuarios">
      {/* Controls */}
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input
              placeholder="Buscar por usuario, nombre o email (min. 2 caracteres)..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
              disabled={viewMode === 'tree'}
            />
          </div>

          <div className="flex items-center gap-1 border rounded-md p-1">
            <Button variant={viewMode === 'table' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('table')}>
              <Table className="h-4 w-4 mr-1.5" />Tabla
            </Button>
            <Button variant={viewMode === 'tree' ? 'default' : 'ghost'} size="sm" onClick={() => setViewMode('tree')}>
              <TreePine className="h-4 w-4 mr-1.5" />Árbol
            </Button>
          </div>

          <Button size="sm" onClick={() => router.push(getCreateUserHref())} className="ml-auto sm:h-9 sm:px-4">
            <UserPlus className="h-4 w-4 mr-1.5 sm:mr-2" />
            <span className="hidden sm:inline">Nuevo Usuario</span>
            <span className="sm:hidden">Nuevo</span>
          </Button>
        </div>

        {viewMode === 'table' && roleFilters.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', ...roleFilters] as const).map(r => (
              <Button
                key={r}
                variant={roleFilter === r ? 'default' : 'outline'}
                size="sm"
                className="h-8 rounded-full"
                onClick={() => setRoleFilter(r)}
              >
                {r === 'ALL' ? 'Todos' : ROLE_FILTER_LABELS[r]}
              </Button>
            ))}
          </div>
        )}
      </div>

      {viewMode === 'table' ? (
        <>
          <Card className="overflow-hidden">
            {/* Mobile: single-column list — info arriba, acciones en su propia fila */}
            <div className="md:hidden divide-y">
              {users.map(user => (
                <div key={user.id} className="px-3 py-3 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <button className="text-left min-w-0" onClick={() => handleViewDetail(user)}>
                      <div className="font-semibold text-blue-500 text-sm truncate">{user.username}</div>
                      {(user.firstName || user.lastName) && (
                        <div className="text-xs text-muted-foreground truncate">
                          {[user.firstName, user.lastName].filter(Boolean).join(' ')}
                        </div>
                      )}
                      <div className="flex gap-1 flex-wrap mt-1">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">{roleLabel(user.role)}</Badge>
                        <Badge variant={user.status === UserStatus.ACTIVE ? "default" : "secondary"} className="text-[10px] px-1.5 py-0 h-4">
                          {statusLabel(user.status)}
                        </Badge>
                      </div>
                      {user.parentUsername && (
                        <div className="text-[10px] text-muted-foreground mt-1">De: {user.parentUsername}</div>
                      )}
                    </button>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-green-600 tabular-nums">${formatChips(user.chipBalance)}</div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Reg: {formatDate(user.createdAt)}</div>
                    </div>
                  </div>
                  <ActionButtons
                    user={user}
                    canPromote={canPromote}
                    onEdit={handleEditUser}
                    onWallet={handleWallet}
                    onMovements={handleMovements}
                    onPromote={setPromoteConfirmUser}
                    onResetPassword={handleResetPassword}
                    onToggleBlock={handleToggleBlock}
                  />
                </div>
              ))}
            </div>

            {/* Desktop header */}
            <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-3 border-b bg-muted/30 text-sm font-medium text-muted-foreground">
              <div className="col-span-2">Usuario</div>
              <div className="col-span-1">Rol</div>
              <div className="col-span-1">Estado</div>
              <div className="col-span-1">Saldo</div>
              <div className="col-span-1">Depende de</div>
              <div className="col-span-1">Registro</div>
              <div className="col-span-2">Última Conexión</div>
              <div className="col-span-3">Acciones</div>
            </div>

            <div className="hidden md:block">
              {users.map(user => (
                <div key={user.id} className="grid grid-cols-12 gap-3 px-4 py-3 items-center transition-colors hover:bg-muted/40 border-b last:border-b-0">
                  <button onClick={() => handleViewDetail(user)} className="col-span-2 text-left min-w-0">
                    <div className="font-semibold text-blue-500 text-sm truncate">{user.username}</div>
                    {(user.firstName || user.lastName) && (
                      <div className="text-xs text-muted-foreground truncate">
                        {[user.firstName, user.lastName].filter(Boolean).join(' ')}
                      </div>
                    )}
                  </button>
                  <div className="col-span-1">
                    <Badge variant="outline" className="text-xs whitespace-nowrap">{roleLabel(user.role)}</Badge>
                  </div>
                  <div className="col-span-1">
                    <Badge variant={user.status === UserStatus.ACTIVE ? "default" : "secondary"} className="text-xs">
                      {statusLabel(user.status)}
                    </Badge>
                  </div>
                  <div className="col-span-1 text-sm font-semibold text-green-600 tabular-nums truncate" title={`$${formatChips(user.chipBalance)}`}>
                    ${formatChips(user.chipBalance)}
                  </div>
                  <div className="col-span-1 text-sm text-muted-foreground truncate" title={user.parentUsername ?? undefined}>
                    {user.parentUsername ?? '-'}
                  </div>
                  <div className="col-span-1 text-sm text-muted-foreground">{formatDate(user.createdAt)}</div>
                  <div className="col-span-2 text-sm text-muted-foreground">{formatDate(user.lastConnection, true)}</div>
                  <div className="col-span-3">
                    <ActionButtons
                      user={user}
                      canPromote={canPromote}
                      onEdit={handleEditUser}
                      onWallet={handleWallet}
                      onMovements={handleMovements}
                      onPromote={setPromoteConfirmUser}
                      onResetPassword={handleResetPassword}
                      onToggleBlock={handleToggleBlock}
                    />
                  </div>
                </div>
              ))}
            </div>

            {users.length === 0 && !loading && !error && (
              <div className="p-8 text-center text-muted-foreground">
                No se encontraron usuarios{searchQuery || roleFilter !== 'ALL' ? " con estos filtros" : ""}.
              </div>
            )}
          </Card>

          <div ref={sentinelRef} className="h-px" />
          <div className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground">
            {loading && (
              <div className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Cargando usuarios...</div>
            )}
            {error && (
              <div className="flex items-center gap-2">
                <span className="text-destructive">{error}</span>
                <Button variant="outline" size="sm" onClick={() => reload()}>Reintentar</Button>
              </div>
            )}
            {!loading && !error && users.length > 0 && (
              <span>
                {users.length} de {total} usuarios
                {hasMore && (
                  <Button variant="link" size="sm" className="ml-1 h-auto p-0" onClick={loadMore}>Cargar más</Button>
                )}
              </span>
            )}
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="p-4">
            {loadingTree || !userTree ? (
              <div className="text-center py-8 text-muted-foreground">Cargando árbol de usuarios...</div>
            ) : (
              <UserTreeView tree={userTree} onEditUser={handleEditUser} onViewProfile={(id) => router.push(`${ROUTER.ADMIN_USERS}/${id}`)} />
            )}
          </CardContent>
        </Card>
      )}

      {selectedUser && dialogType === 'wallet' && (
        <ChipLoadDialog preselectedUser={selectedUser} open={true}
          onOpenChange={open => { if (!open) handleCloseDialog() }} onSuccess={() => refreshBalance(selectedUser.id)} />
      )}
      {selectedUser && dialogType === 'movements' && (
        <MovementsHistoryDialog user={selectedUser} open={true}
          onOpenChange={open => { if (!open) handleCloseDialog() }} />
      )}
      {selectedUser && dialogType === 'reset-password' && (
        <ResetPasswordDialog user={selectedUser} open={true}
          onOpenChange={open => { if (!open) handleCloseDialog() }} />
      )}
      {selectedUser && dialogType === 'detail' && (
        <UserDetailDialog user={selectedUser} open={true}
          onOpenChange={open => { if (!open) handleCloseDialog() }} onOperationSuccess={() => refreshBalance(selectedUser.id)} />
      )}

      <AlertDialog open={!!promoteConfirmUser} onOpenChange={open => { if (!open) setPromoteConfirmUser(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Promover a Administrador?</AlertDialogTitle>
            <AlertDialogDescription>
              {`"${promoteConfirmUser?.username}" pasará de Cajero a Administrador. Sus sesiones activas se cerrarán y deberá iniciar sesión nuevamente. Esta acción no se puede deshacer desde el panel.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={promoteLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmPromote}
              disabled={promoteLoading}
              className="bg-blue-600 hover:bg-blue-700"
            >
              {promoteLoading ? "Procesando..." : "Promover"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!blockConfirmUser} onOpenChange={open => { if (!open) setBlockConfirmUser(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {blockConfirmUser?.status === UserStatus.BLOCKED ? "¿Desbloquear usuario?" : "¿Bloquear usuario?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {blockConfirmUser?.status === UserStatus.BLOCKED
                ? `"${blockConfirmUser?.username}" podrá volver a iniciar sesión.`
                : `"${blockConfirmUser?.username}" no podrá iniciar sesión hasta ser desbloqueado.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={blockLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmBlock}
              disabled={blockLoading}
              className={blockConfirmUser?.status === UserStatus.BLOCKED ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}
            >
              {blockLoading ? "Procesando..." : blockConfirmUser?.status === UserStatus.BLOCKED ? "Desbloquear" : "Bloquear"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  )
}

export default function AdminUsers() {
  return (
    <Suspense fallback={
      <DashboardLayout title="Lista de Usuarios">
        <div className="text-center py-8 text-muted-foreground">Cargando usuarios...</div>
      </DashboardLayout>
    }>
      <UsersPageContent />
    </Suspense>
  )
}
