import {
  CompensationType,
  User,
  CreateUserDto,
  UpdateUserDto,
  UserRole,
  UserStatus,
  UserTreeNode,
  UserListItem,
  ErrorCode,
  canManageUser
} from 'helper';
import { usersRepository } from './users.repository';
import { balancesRepository } from '../chips/balances.repository';
import { sessionsRepository } from '../auth/sessions.repository';
import { userCache } from '../../persistence/cache/user.cache';
import { authDomain } from '../auth/auth.domain';
import { ADMIN_LOAD_BLOCKED_MESSAGE, chipsDomain } from '../chips/chips.domain';
import { AppError } from '../../middleware/error.middleware';
import { writeAudit } from '../../utils/audit';
import { cashierAccountsRepository } from '../cashier-accounts/cashier-accounts.repository';

/** Roles que cobran comisión sobre la venta de fichas. */
// Solo el cajero cobra comisión por venta de fichas. El admin no: compra las
// fichas al owner a precio diferencial (admin-chip-purchases) y se las vende a sus cajeros.
const COMMISSION_ROLES: UserRole[] = [UserRole.CASHIER];

/** Roles each requester may list/search below them. */
const LIST_ROLES_BY_REQUESTER: Partial<Record<UserRole, UserRole[]>> = {
  [UserRole.OWNER]: [UserRole.ADMIN, UserRole.CASHIER, UserRole.PLAYER],
  [UserRole.ADMIN]: [UserRole.CASHIER, UserRole.PLAYER],
  [UserRole.CASHIER]: [UserRole.PLAYER],
};

export class UsersDomain {
  async createUser(
    creatorId: string,
    userData: CreateUserDto
  ): Promise<User> {
    // Get creator user
    const creator = await usersRepository.findById(creatorId);
    if (!creator) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Creator not found');
    }

    // Un cajero solo puede crear jugadores — regla de negocio explícita,
    // independiente de la jerarquía genérica de roles.
    if (creator.role === UserRole.CASHIER && userData.role !== UserRole.PLAYER) {
      throw new AppError(
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Los cajeros solo pueden crear jugadores'
      );
    }

    // Solo el owner da de alta administradores.
    if (userData.role === UserRole.ADMIN && creator.role !== UserRole.OWNER) {
      throw new AppError(
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Solo el owner puede crear administradores'
      );
    }

    // Validate that creator can create this type of user
    if (!canManageUser(creator.role, userData.role)) {
      throw new AppError(
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Cannot create user with this role'
      );
    }

    const commission = userData.commissionPercentage;
    if (commission !== undefined && !COMMISSION_ROLES.includes(userData.role)) {
      throw new AppError(
        400,
        ErrorCode.INVALID_INPUT,
        'Solo los cajeros tienen comisión'
      );
    }

    // Al admin no se le cargan fichas sueltas: se le venden con precio y deuda.
    if (userData.role === UserRole.ADMIN && userData.initialBalance && userData.initialBalance > 0) {
      throw new AppError(400, ErrorCode.INVALID_INPUT, ADMIN_LOAD_BLOCKED_MESSAGE);
    }

    // Validate initial balance against creator's available balance before creating user
    if (userData.initialBalance && userData.initialBalance > 0 && creator.role !== UserRole.OWNER) {
      const creatorBalance = await balancesRepository.findByUserId(creatorId);
      if (!creatorBalance || creatorBalance.chipBalance < userData.initialBalance) {
        throw new AppError(400, ErrorCode.INSUFFICIENT_BALANCE, 'Saldo insuficiente para asignar el balance inicial');
      }
    }

    // Set parent as creator
    userData.parentUserId = creatorId;

    // Register user
    const user = await authDomain.register(
      userData.username,
      userData.password,
      userData.role,
      userData.parentUserId,
      userData.email,
      userData.firstName,
      userData.lastName
    );

    if (commission !== undefined) {
      await cashierAccountsRepository.createCompensationMode({
        cashierId: user.id,
        type: CompensationType.PERCENTAGE,
        percentage: Math.round(commission * 100) / 100,
        prizesAffectSubtotal: false,
        activeFrom: new Date()
      });
    }

    if (userData.initialBalance && userData.initialBalance > 0) {
      await chipsDomain.sellChips(creatorId, user.id, userData.initialBalance, 'Balance inicial');
    }

    writeAudit({
      requesterId: creatorId,
      action: 'user.create',
      entityType: 'user',
      entityId: user.id,
      newValues: {
        username: user.username,
        role: user.role,
        initialBalance: userData.initialBalance ?? 0,
        commissionPercentage: commission ?? null
      }
    });
    return user;
  }

  async getUserStats(requesterId: string) {
    const requester = await usersRepository.findById(requesterId);
    if (!requester) throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');
    return usersRepository.getDescendantsStats(requesterId);
  }

  async searchDescendants(
    requesterId: string,
    search: string,
    roles: UserRole[],
    limit = 10
  ): Promise<Pick<User, 'id' | 'role' | 'username'>[]> {
    const requester = await usersRepository.findById(requesterId);
    if (!requester) throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');

    const allowed = LIST_ROLES_BY_REQUESTER[requester.role] ?? [];
    const filteredRoles = roles.length > 0 ? roles.filter(r => allowed.includes(r)) : allowed;
    if (filteredRoles.length === 0) return [];

    return usersRepository.searchDescendants(requesterId, search, filteredRoles, limit);
  }

  /**
   * Paginated users list of the backoffice. Owner filters admins, cashiers and
   * players; admin cashiers and players; cashier only players. A role outside
   * what the requester may see yields an empty page.
   */
  async listDescendants(
    requesterId: string,
    query: { page: number; limit: number; role?: UserRole; search?: string }
  ): Promise<{ users: UserListItem[]; total: number; page: number; limit: number }> {
    const requester = await usersRepository.findById(requesterId);
    if (!requester) throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');

    const allowed = LIST_ROLES_BY_REQUESTER[requester.role] ?? [];
    const roles = query.role ? allowed.filter(r => r === query.role) : allowed;
    const search = query.search && query.search.length >= 2 ? query.search : undefined;

    const { users, total } = await usersRepository.listDescendantsPage(requesterId, {
      roles,
      search,
      page: query.page,
      limit: query.limit,
      wholeTree: requester.role === UserRole.OWNER
    });
    return { users, total, page: query.page, limit: query.limit };
  }

  async getUserById(requesterId: string, userId: string): Promise<User> {
    // Get requester
    const requester = await usersRepository.findById(requesterId);
    if (!requester) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Requester not found');
    }

    // Get target user
    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');
    }

    // Check permissions
    if (requester.role !== UserRole.OWNER) {
      const canView = await this.canViewUser(requesterId, userId);
      if (!canView) {
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Cannot view this user'
        );
      }
    }

    // Remove password hash
     
    const { passwordHash: _passwordHash, ...userWithoutPassword } = user;

    return userWithoutPassword as User;
  }

  async getUserChildren(
    requesterId: string,
    userId?: string,
    options?: {
      page?: number;
      limit?: number;
      search?: string;
    }
  ): Promise<{ users: User[]; total: number; page: number; limit: number; totalPages: number }> {
    const targetId = userId || requesterId;
    const { page = 1, limit = 10, search } = options || {};

    // Get requester
    const requester = await usersRepository.findById(requesterId);
    if (!requester) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Requester not found');
    }

    // Check permissions
    if (requester.role !== UserRole.OWNER && targetId !== requesterId) {
      const canView = await this.canViewUser(requesterId, targetId);
      if (!canView) {
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Cannot view users'
        );
      }
    }

    // Get children with pagination and search
    const result = await usersRepository.findByParentId(targetId, { page, limit, search });

    // Remove password hashes
     
    const users = result.users.map(({ passwordHash: _passwordHash, ...user }) => user as User);

    return {
      users,
      total: result.total,
      page,
      limit,
      totalPages: Math.ceil(result.total / limit)
    };
  }

  async getUserTree(requesterId: string, userId?: string): Promise<UserTreeNode> {
    const targetId = userId || requesterId;

    // Get requester
    const requester = await usersRepository.findById(requesterId);
    if (!requester) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Requester not found');
    }

    // Check permissions
    if (requester.role !== UserRole.OWNER && targetId !== requesterId) {
      const canView = await this.canViewUser(requesterId, targetId);
      if (!canView) {
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Cannot view user tree'
        );
      }
    }

    return this.buildUserTree(targetId);
  }

  async updateUser(
    requesterId: string,
    userId: string,
    updateData: UpdateUserDto
  ): Promise<User> {
    // Get requester
    const requester = await usersRepository.findById(requesterId);
    if (!requester) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Requester not found');
    }

    // Get target user
    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');
    }

    // Check permissions
    if (requester.role !== UserRole.OWNER) {
      // Can only modify users in their subtree
      const canModify = await this.canViewUser(requesterId, userId);
      if (!canModify) {
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Cannot modify this user'
        );
      }

      // Cannot modify users of higher or equal role
      if (!canManageUser(requester.role, user.role)) {
        throw new AppError(
          403,
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Cannot modify user with this role'
        );
      }
    }

    // Update user
    const updatedUser = await usersRepository.update(userId, updateData);

    // Si cambió el status: refrescar caché siempre (authMiddleware la consulta
    // para revocar BLOCKED al instante) y terminar todas las sesiones activas
    if ('status' in updateData) {
      const { passwordHash: _ph, ...cacheable } = updatedUser;
      userCache.set(cacheable as User);
      if (updateData.status === UserStatus.BLOCKED) {
        await sessionsRepository.deleteByUserId(userId);
      }
    }

    writeAudit({
      requesterId,
      action: updateData.status === UserStatus.BLOCKED ? 'user.block'
        : updateData.status === UserStatus.ACTIVE && user.status === UserStatus.BLOCKED ? 'user.unblock'
        : 'user.update',
      entityType: 'user',
      entityId: userId,
      oldValues: { status: user.status, role: user.role },
      newValues: updateData as object
    });

    // Remove password hash

    const { passwordHash: _passwordHash2, ...userWithoutPassword } = updatedUser;

    return userWithoutPassword as User;
  }

  // Promueve un CASHIER a ADMIN. Único camino para cambiar el rol de un
  // usuario: PATCH /users/:id no acepta `role` (updateUserSchema lo excluye).
  async promoteToAdmin(requesterId: string, userId: string): Promise<User> {
    const requester = await usersRepository.findById(requesterId);
    if (!requester) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Requester not found');
    }

    // Promover crea un administrador, y eso solo lo hace el owner.
    if (requester.role !== UserRole.OWNER) {
      throw new AppError(
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Solo el owner puede promover cajeros a administrador'
      );
    }

    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');
    }

    if (user.role !== UserRole.CASHIER) {
      throw new AppError(
        400,
        ErrorCode.VALIDATION_ERROR,
        'Solo se puede promover a un cajero'
      );
    }

    const updatedUser = await usersRepository.updateRole(userId, UserRole.ADMIN);

    // El rol viaja en el JWT: refrescar caché y cerrar sesiones activas para
    // que el promovido re-ingrese con permisos de admin desde el primer request.
    const { passwordHash: _ph, ...cacheable } = updatedUser;
    userCache.set(cacheable as User);
    await sessionsRepository.deleteByUserId(userId);

    writeAudit({
      requesterId,
      action: 'user.promote',
      entityType: 'user',
      entityId: userId,
      oldValues: { role: user.role },
      newValues: { role: UserRole.ADMIN }
    });

    const { passwordHash: _passwordHash4, ...userWithoutPassword } = updatedUser;
    return userWithoutPassword as User;
  }

  async blockUser(requesterId: string, userId: string): Promise<User> {
    return this.updateUser(requesterId, userId, { status: UserStatus.BLOCKED });
  }

  async unblockUser(requesterId: string, userId: string): Promise<User> {
    return this.updateUser(requesterId, userId, { status: UserStatus.ACTIVE });
  }

  async resetUserPassword(
    requesterId: string,
    userId: string,
    newPassword: string
  ): Promise<void> {
    // Get requester
    const requester = await usersRepository.findById(requesterId);
    if (!requester) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'Requester not found');
    }

    // Get target user
    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');
    }

    // Check permissions
    if (requester.role !== UserRole.OWNER) {
      // Can only reset password for users in their subtree
      const canModify = await this.canViewUser(requesterId, userId);
      if (!canModify) {
        throw new AppError(
          403,
          ErrorCode.FORBIDDEN,
          'Cannot reset password for this user'
        );
      }

      // Cannot reset password for users of higher or equal role
      if (!canManageUser(requester.role, user.role)) {
        throw new AppError(
          403,
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Cannot reset password for user with this role'
        );
      }
    }

    // Reset password
    await authDomain.resetPassword(userId, newPassword);

    writeAudit({
      requesterId,
      action: 'user.resetPassword',
      entityType: 'user',
      entityId: userId
    });
  }

  // Whole subtree in 2 queries (recursive CTE + bulk balances) assembled in
  // memory. The previous per-node recursion issued 3 queries per descendant
  // and made /users/me/tree take seconds with a few hundred users.
  private async buildUserTree(userId: string): Promise<UserTreeNode> {
    const rootUser = await usersRepository.findById(userId);
    if (!rootUser) {
      throw new AppError(404, ErrorCode.NOT_FOUND, 'User not found');
    }

    const descendants = await usersRepository.findDescendants(userId);
    const allUsers = [rootUser, ...descendants];
    const balances = await balancesRepository.findByUserIds(allUsers.map(u => u.id));
    const balanceByUserId = new Map(balances.map(b => [b.userId, b]));

    const childrenByParent = new Map<string, User[]>();
    for (const u of descendants) {
      if (!u.parentUserId) continue;
      const siblings = childrenByParent.get(u.parentUserId);
      if (siblings) siblings.push(u);
      else childrenByParent.set(u.parentUserId, [u]);
    }

    const build = (user: User): UserTreeNode => {

      const { passwordHash: _passwordHash3, ...userWithoutPassword } = user;
      const children = (childrenByParent.get(user.id) ?? [])
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return {
        user: userWithoutPassword as User,
        balance: balanceByUserId.get(user.id) ??
          { id: '', userId: user.id, chipBalance: 0, lastUpdatedAt: new Date() },
        children: children.map(build)
      };
    };

    return build(rootUser);
  }

  private async canViewUser(requesterId: string, targetId: string): Promise<boolean> {
    if (requesterId === targetId) {
      return true;
    }

    // Check if target is in requester's subtree
    return usersRepository.isDescendant(requesterId, targetId);
  }
}

export const usersDomain = new UsersDomain();
