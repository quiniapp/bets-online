import { Op, QueryTypes } from 'sequelize';
import { UserModel } from '../../persistence/models';
import { User, CreateUserDto, UpdateUserDto, UserStatus, UserRole, UserListItem } from 'helper';
import { sequelize } from '../../config/sequelize';

export class UsersRepository {
  async findById(id: string): Promise<User | null> {
    const user = await UserModel.findByPk(id);
    if (!user) return null;
    return this.mapToUser(user);
  }

  async findByUsername(username: string): Promise<User | null> {
    const user = await UserModel.findOne({ where: { username } });
    if (!user) return null;
    return this.mapToUser(user);
  }

  async findByEmail(email: string): Promise<User | null> {
    const user = await UserModel.findOne({ where: { email } });
    if (!user) return null;
    return this.mapToUser(user);
  }

  async findByUsernameForAuth(username: string): Promise<User | null> {
    const user = await UserModel.findOne({ where: { username } });
    if (!user) return null;
    return this.mapToUserWithPassword(user);
  }

  async findByIdForAuth(id: string): Promise<User | null> {
    const user = await UserModel.findByPk(id);
    if (!user) return null;
    return this.mapToUserWithPassword(user);
  }

  async findOwner(): Promise<User | null> {
    const user = await UserModel.findOne({ where: { role: 'OWNER' } });
    if (!user) return null;
    return this.mapToUser(user);
  }

  async findByParentId(
    parentId: string,
    options?: {
      page?: number;
      limit?: number;
      search?: string;
    }
  ): Promise<{ users: User[]; total: number }> {
    const { page = 1, limit = 10, search } = options || {};
    const offset = (page - 1) * limit;

    // Build where clause
    const whereClause = search && search.length >= 3
      ? {
          parentUserId: parentId,
          [Op.or]: [
            { username: { [Op.iLike]: `%${search}%` } },
            { email: { [Op.iLike]: `%${search}%` } },
            { firstName: { [Op.iLike]: `%${search}%` } },
            { lastName: { [Op.iLike]: `%${search}%` } }
          ]
        }
      : { parentUserId: parentId };

    const { count, rows } = await UserModel.findAndCountAll({
      where: whereClause,
      limit,
      offset,
      order: [['createdAt', 'DESC']]
    });

    return {
      users: rows.map(this.mapToUser),
      total: count
    };
  }

  async create(userData: CreateUserDto & { passwordHash: string }): Promise<User> {
    const transaction = await sequelize.transaction();

    try {
       
      const { password: _password, ...rest } = userData as CreateUserDto & { passwordHash: string };

      const user = await UserModel.create(
        {
          parentUserId: rest.parentUserId || null,
          role: rest.role,
          username: rest.username,
          email: rest.email || null,
          firstName: rest.firstName || null,
          lastName: rest.lastName || null,
          passwordHash: rest.passwordHash,
          status: 'ACTIVE'
        },
        { transaction }
      );

      // Create initial balance using raw query to avoid circular import
      await sequelize.query(
        'INSERT INTO balances (id, user_id, chip_balance, last_updated_at) VALUES (gen_random_uuid(), :userId, 0, NOW())',
        {
          replacements: { userId: user.id },
          transaction
        }
      );

      await transaction.commit();
      return this.mapToUser(user);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async update(id: string, updateData: UpdateUserDto): Promise<User> {
    const user = await UserModel.findByPk(id);
    if (!user) {
      throw new Error('User not found');
    }

    const updateFields: Partial<UpdateUserDto> = {};
    if (updateData.username) updateFields.username = updateData.username;
    if (updateData.email !== undefined) updateFields.email = updateData.email || undefined;
    if (updateData.firstName !== undefined) updateFields.firstName = updateData.firstName || undefined;
    if (updateData.lastName !== undefined) updateFields.lastName = updateData.lastName || undefined;
    if (updateData.status) updateFields.status = updateData.status;

    await user.update(updateFields);
    return this.mapToUser(user);
  }

  // Only used by the promotion flow (usersDomain.promoteToAdmin); role is
  // deliberately not part of UpdateUserDto so PATCH /users/:id can never touch it.
  async updateRole(id: string, role: UserRole): Promise<User> {
    const user = await UserModel.findByPk(id);
    if (!user) {
      throw new Error('User not found');
    }
    await user.update({ role });
    return this.mapToUser(user);
  }

  async updateLastConnection(id: string): Promise<void> {
    const user = await UserModel.findByPk(id);
    if (!user) {
      throw new Error('User not found');
    }
    await user.update({ lastConnection: new Date() });
  }

  async updateLastActivity(id: string): Promise<void> {
    await UserModel.update(
      { lastActivity: new Date() },
      { where: { id } }
    );
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    const user = await UserModel.findByPk(id);
    if (!user) {
      throw new Error('User not found');
    }
    await user.update({ passwordHash });
  }

  async updateStatus(id: string, status: UserStatus): Promise<User> {
    const user = await UserModel.findByPk(id);
    if (!user) {
      throw new Error('User not found');
    }
    await user.update({ status });
    return this.mapToUser(user);
  }

  async delete(id: string): Promise<void> {
    const user = await UserModel.findByPk(id);
    if (!user) {
      throw new Error('User not found');
    }
    await user.destroy();
  }

  async getDescendantsStats(userId: string): Promise<{
    total: number; active: number; blocked: number;
    admins: number; cashiers: number; players: number;
  }> {
    const query = `
      WITH RECURSIVE descendants AS (
        SELECT id, role, status, last_activity FROM users WHERE id = :userId
        UNION ALL
        SELECT u.id, u.role, u.status, u.last_activity FROM users u
        INNER JOIN descendants d ON u.parent_user_id = d.id
      )
      SELECT
        COUNT(*) - 1 AS total,
        SUM(CASE WHEN last_activity >= NOW() - INTERVAL '7 days' AND id != :userId THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status != 'ACTIVE' AND id != :userId THEN 1 ELSE 0 END) AS blocked,
        SUM(CASE WHEN role = 'ADMIN' AND id != :userId THEN 1 ELSE 0 END) AS admins,
        SUM(CASE WHEN role = 'CASHIER' AND id != :userId THEN 1 ELSE 0 END) AS cashiers,
        SUM(CASE WHEN role = 'PLAYER' AND id != :userId THEN 1 ELSE 0 END) AS players
      FROM descendants
    `;
    const rows = await sequelize.query<Record<string, string>>(query, {
      replacements: { userId },
      type: QueryTypes.SELECT
    });
    const r = rows[0] ?? {};
    return {
      total: parseInt(r['total'], 10) || 0,
      active: parseInt(r['active'], 10) || 0,
      blocked: parseInt(r['blocked'], 10) || 0,
      admins: parseInt(r['admins'], 10) || 0,
      cashiers: parseInt(r['cashiers'], 10) || 0,
      players: parseInt(r['players'], 10) || 0,
    };
  }

  async searchDescendants(
    userId: string,
    search: string,
    roles: string[],
    limit = 10
  ): Promise<Pick<User, 'id' | 'role' | 'username'>[]> {
    if (typeof search !== 'string' || search.length < 2) return [];

    const allowedRoles = new Set(Object.values({ ADMIN: 'ADMIN', CASHIER: 'CASHIER', PLAYER: 'PLAYER', OWNER: 'OWNER' }));
    const safeRoles = roles.filter(r => allowedRoles.has(r));
    if (safeRoles.length === 0) return [];

    const query = `
      WITH RECURSIVE descendants AS (
        SELECT id, parent_user_id, role, username FROM users WHERE id = :userId
        UNION ALL
        SELECT u.id, u.parent_user_id, u.role, u.username FROM users u
        INNER JOIN descendants d ON u.parent_user_id = d.id
      )
      SELECT id, role, username FROM descendants
      WHERE id != :userId
      AND LOWER(username) LIKE LOWER('%' || :search || '%')
      ORDER BY username ASC
      LIMIT :fetchLimit
    `;
    const fetchLimit = Math.min(200, limit * 10);
    const results = await sequelize.query<{ id: string; role: string; username: string }>(query, {
      replacements: { userId, search, fetchLimit },
      type: QueryTypes.SELECT
    });

    return results
      .filter(r => safeRoles.includes(r.role))
      .slice(0, limit)
      .map(r => ({ id: r.id, role: r.role as User['role'], username: r.username }));
  }

  /**
   * One page of the backoffice users list: the requester's subtree (whole
   * table for the owner, who sits at the root) with balance and parent name,
   * newest first. Total comes from a window count in the same query.
   */
  async listDescendantsPage(
    userId: string,
    options: { roles: string[]; search?: string; page: number; limit: number; wholeTree: boolean }
  ): Promise<{ users: UserListItem[]; total: number }> {
    const { roles, search, page, limit, wholeTree } = options;
    if (roles.length === 0) return { users: [], total: 0 };

    const scope = wholeTree
      ? 'SELECT id FROM users WHERE id != :userId'
      : `WITH RECURSIVE descendants AS (
           SELECT id FROM users WHERE parent_user_id = :userId
           UNION ALL
           SELECT u.id FROM users u INNER JOIN descendants d ON u.parent_user_id = d.id
         )
         SELECT id FROM descendants`;
    const searchClause = search
      ? `AND (u.username ILIKE :pattern OR u.email ILIKE :pattern
              OR u.first_name ILIKE :pattern OR u.last_name ILIKE :pattern
              OR CONCAT_WS(' ', u.first_name, u.last_name) ILIKE :pattern)`
      : '';

    const rows = await sequelize.query<Record<string, unknown>>(
      `SELECT u.id, u.parent_user_id, u.role, u.username, u.email, u.first_name, u.last_name,
              u.status, u.last_connection, u.last_activity, u.created_at, u.updated_at,
              COALESCE(b.chip_balance, 0) AS chip_balance,
              p.username AS parent_username,
              COUNT(*) OVER() AS total_count
       FROM users u
       LEFT JOIN balances b ON b.user_id = u.id
       LEFT JOIN users p ON p.id = u.parent_user_id
       WHERE u.id IN (${scope})
         AND u.role IN (:roles)
         ${searchClause}
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT :limit OFFSET :offset`,
      {
        replacements: {
          userId,
          roles,
          limit,
          offset: (page - 1) * limit,
          pattern: search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : null
        },
        type: QueryTypes.SELECT
      }
    );

    return {
      users: rows.map(r => ({
        ...this.mapToUser(r),
        chipBalance: Number(r.chip_balance) || 0,
        parentUsername: (r.parent_username as string | null) ?? null
      })),
      total: rows.length > 0 ? Number(rows[0].total_count) : 0
    };
  }

  /** True if targetId is anywhere in ancestorId's subtree (single EXISTS query). */
  async isDescendant(ancestorId: string, targetId: string): Promise<boolean> {
    const query = `
      WITH RECURSIVE descendants AS (
        SELECT id FROM users WHERE id = :ancestorId
        UNION ALL
        SELECT u.id FROM users u
        INNER JOIN descendants d ON u.parent_user_id = d.id
      )
      SELECT 1 AS found FROM descendants WHERE id = :targetId AND id != :ancestorId LIMIT 1
    `;
    const rows = await sequelize.query<{ found: number }>(query, {
      replacements: { ancestorId, targetId },
      type: QueryTypes.SELECT
    });
    return rows.length > 0;
  }

  async findDescendants(userId: string): Promise<User[]> {
    const query = `
      WITH RECURSIVE descendants AS (
        SELECT id, parent_user_id, role, username, email, first_name, last_name,
               status, last_connection, last_activity, created_at, updated_at
        FROM users WHERE id = :userId
        UNION ALL
        SELECT u.id, u.parent_user_id, u.role, u.username, u.email, u.first_name, u.last_name,
               u.status, u.last_connection, u.last_activity, u.created_at, u.updated_at
        FROM users u
        INNER JOIN descendants d ON u.parent_user_id = d.id
      )
      SELECT * FROM descendants WHERE id != :userId
    `;

    const results = await sequelize.query(query, {
      replacements: { userId },
      type: 'SELECT'
    });

    return (results as Record<string, unknown>[]).map(r => this.mapToUser(r));
  }

  // Fallback method for getting descendants without recursive CTE
  // Keeping this for reference in case recursive CTE doesn't work in some databases
  /*
  private async getDescendantsManually(userId: string): Promise<User[]> {
    const descendants: User[] = [];
    const children = await this.findByParentId(userId);

    for (const child of children) {
      descendants.push(child);
      const grandChildren = await this.getDescendantsManually(child.id);
      descendants.push(...grandChildren);
    }

    return descendants;
  }
  */

  private mapToUser(data: UserModel | Record<string, unknown>): User {
    const plain = data instanceof UserModel ? data.get({ plain: true }) : data;
    const lastConn = plain.lastConnection || plain.last_connection;
    const lastActivity = plain.lastActivity || plain.last_activity;
    return {
      id: plain.id as string,
      parentUserId: (plain.parentUserId || plain.parent_user_id) as string | null,
      role: plain.role as User['role'],
      username: plain.username as string,
      email: (plain.email as string) || null,
      firstName: (plain.firstName || plain.first_name) as string | null,
      lastName: (plain.lastName || plain.last_name) as string | null,
      status: plain.status as UserStatus,
      lastConnection: lastConn ? new Date(lastConn as string | Date) : null,
      lastActivity: lastActivity ? new Date(lastActivity as string | Date) : null,
      createdAt: new Date(plain.createdAt || plain.created_at),
      updatedAt: new Date(plain.updatedAt || plain.updated_at)
    };
  }

  private mapToUserWithPassword(data: UserModel | Record<string, unknown>): User {
    const plain = data instanceof UserModel ? data.get({ plain: true }) : data;
    return {
      ...this.mapToUser(data),
      passwordHash: (plain.passwordHash || plain.password_hash) as string
    };
  }
}

export const usersRepository = new UsersRepository();
