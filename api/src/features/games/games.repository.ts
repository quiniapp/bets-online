import { GameModel } from '../../persistence/models';
import { Game, CreateGameDto, UpdateGameDto } from 'helper';
import { Transaction, Op, QueryTypes, literal, Order, fn, col, where as sqlWhere } from 'sequelize';

// Catalog order: provider (admin sort) → game type within provider (per-provider
// rule first, global game_types sort as fallback) → game sort within provider+type
// → name. NULL sort_orders sink via COALESCE(…, max int). "Provider" is the
// effective one: visible_provider_name when set, else provider_name.
const GAME_ORDER: Order = [
  [literal(`COALESCE((SELECT sort_order FROM providers WHERE name = COALESCE("GameModel"."visible_provider_name", "GameModel"."provider_name")), 2147483647)`), 'ASC'],
  [literal(`COALESCE("GameModel"."visible_provider_name", "GameModel"."provider_name", '')`), 'ASC'],
  [literal(`COALESCE((SELECT pgto.sort_order FROM provider_game_type_orders pgto WHERE pgto.provider_name = COALESCE("GameModel"."visible_provider_name", "GameModel"."provider_name") AND pgto.game_type = "GameModel"."game_type"), 2147483647)`), 'ASC'],
  [literal(`COALESCE((SELECT sort_order FROM game_types WHERE name = "GameModel"."game_type"), 2147483647)`), 'ASC'],
  [literal(`COALESCE("GameModel"."game_type", '')`), 'ASC'],
  [literal(`COALESCE("GameModel"."sort_order", 2147483647)`), 'ASC'],
  ['name', 'ASC']
];

// Provider the frontends see and filter by: the visible override, else the real
// provider. Unqualified columns so it also works in UPDATE … WHERE.
const effectiveProvider = () => fn('COALESCE', col('visible_provider_name'), col('provider_name'));

export class GamesRepository {
  async create(gameData: CreateGameDto, transaction?: Transaction): Promise<Game> {
    const game = await GameModel.create(
      {
        ...gameData,
        houseEdge: gameData.houseEdge || 2.5,
      },
      { transaction }
    );
    return this.mapToGame(game);
  }

  async getStats(): Promise<{ total: number; active: number }> {
    const [total, active] = await Promise.all([
      GameModel.count(),
      GameModel.count({ where: { isActive: true } })
    ]);
    return { total, active };
  }

  async getTopPlayed(
    limit = 5,
    sortBy: 'rounds' | 'wagered' = 'rounds'
  ): Promise<Array<{ id: string; name: string; isActive: boolean; betCount: number; totalWagered: number }>> {
    const db = GameModel.sequelize!;
    const orderCol = sortBy === 'wagered' ? '"totalWagered"' : '"betCount"';
    // betCount = rounds: native bets (1 row = 1 round) + integrator rounds
    // (DISTINCT provider_game_round_id). Provider txns link by provider_game_id
    // only — pt.provider_name is the integrator ('21viral'), not g.provider_name.
    //
    // Both sources are aggregated ONCE (one pass over bets, one over
    // provider_transactions) and then joined to the catalog. The previous
    // correlated-subquery form re-scanned provider_transactions for every game
    // row (catalog size × table size), which timed out in production.
    const results = await db.query<{ id: string; name: string; isActive: boolean; betCount: string; totalWagered: string }>(
      `WITH native AS (
        SELECT b.game_id, COUNT(*) AS rounds, SUM(b.amount) AS wagered
        FROM bets b
        WHERE b.status <> 'CANCELLED'
        GROUP BY b.game_id
      ), prov AS (
        SELECT pt.provider_game_id,
               COUNT(DISTINCT pt.provider_game_round_id) AS rounds,
               SUM(pt.amount) AS wagered
        FROM provider_transactions pt
        WHERE pt.transaction_type = 'Debit' AND pt.provider_game_id IS NOT NULL
        GROUP BY pt.provider_game_id
      )
      SELECT g.id, g.name, g.is_active AS "isActive",
        COALESCE(n.rounds, 0) + COALESCE(p.rounds, 0) AS "betCount",
        COALESCE(n.wagered, 0) + COALESCE(p.wagered, 0) AS "totalWagered"
      FROM games g
      LEFT JOIN native n ON n.game_id = g.id
      LEFT JOIN prov p ON p.provider_game_id = g.provider_game_id
      ORDER BY ${orderCol} DESC
      LIMIT :limit`,
      { replacements: { limit }, type: QueryTypes.SELECT }
    );
    return results.map(r => ({
      id: r.id,
      name: r.name,
      isActive: r.isActive,
      betCount: parseInt(String(r.betCount), 10) || 0,
      totalWagered: parseFloat(String(r.totalWagered)) || 0
    }));
  }

  async getTopProviders(
    limit = 5,
    sortBy: 'rounds' | 'wagered' = 'rounds'
  ): Promise<Array<{ providerName: string; betCount: number; totalWagered: number }>> {
    const db = GameModel.sequelize!;
    const orderCol = sortBy === 'wagered' ? '"totalWagered"' : '"betCount"';
    // Same single-pass shape as getTopPlayed, grouped by the effective provider
    // (visible_provider_name, else provider_name). Native games with no
    // provider are not listed.
    const results = await db.query<{ providerName: string; betCount: string; totalWagered: string }>(
      `WITH native AS (
        SELECT COALESCE(g.visible_provider_name, g.provider_name) AS provider_name,
               COUNT(*) AS rounds, SUM(b.amount) AS wagered
        FROM bets b
        JOIN games g ON g.id = b.game_id
        WHERE b.status <> 'CANCELLED' AND g.provider_name IS NOT NULL
        GROUP BY 1
      ), prov AS (
        SELECT COALESCE(g.visible_provider_name, g.provider_name) AS provider_name,
               COUNT(DISTINCT pt.provider_game_round_id) AS rounds,
               SUM(pt.amount) AS wagered
        FROM provider_transactions pt
        JOIN games g ON g.provider_game_id = pt.provider_game_id
        WHERE pt.transaction_type = 'Debit' AND g.provider_name IS NOT NULL
        GROUP BY 1
      )
      SELECT p.provider_name AS "providerName",
        COALESCE(n.rounds, 0) + COALESCE(pv.rounds, 0) AS "betCount",
        COALESCE(n.wagered, 0) + COALESCE(pv.wagered, 0) AS "totalWagered"
      FROM (
        SELECT DISTINCT COALESCE(visible_provider_name, provider_name) AS provider_name
        FROM games WHERE provider_name IS NOT NULL
      ) p
      LEFT JOIN native n ON n.provider_name = p.provider_name
      LEFT JOIN prov pv ON pv.provider_name = p.provider_name
      ORDER BY ${orderCol} DESC
      LIMIT :limit`,
      { replacements: { limit }, type: QueryTypes.SELECT }
    );
    return results.map(r => ({
      providerName: r.providerName,
      betCount: parseInt(String(r.betCount), 10) || 0,
      totalWagered: parseFloat(String(r.totalWagered)) || 0
    }));
  }

  async findAll(activeOnly: boolean = false): Promise<Game[]> {
    const where = activeOnly ? { isActive: true } : {};
    const games = await GameModel.findAll({
      where,
      order: GAME_ORDER
    });
    return games.map(g => this.mapToGame(g));
  }

  async findPaginated(
    page: number,
    limit: number,
    activeOnly: boolean = false,
    providerName?: string,
    search?: string,
    gameType?: string,
    status?: 'active' | 'inactive' | 'all',
    excludeGameTypes?: string[]
  ): Promise<{ games: Game[]; total: number }> {
    const offset = (page - 1) * limit;
    const where: Record<string | symbol, unknown> = {};
    if (status === 'active' || (!status && activeOnly)) where['isActive'] = true;
    else if (status === 'inactive') where['isActive'] = false;
    if (providerName) where[Op.and] = [sqlWhere(effectiveProvider(), providerName)];
    if (gameType) where['gameType'] = gameType;
    else if (excludeGameTypes && excludeGameTypes.length > 0) where['gameType'] = { [Op.notIn]: excludeGameTypes };
    if (search) where['name'] = { [Op.iLike]: `%${search}%` };
    const { rows, count } = await GameModel.findAndCountAll({
      where,
      order: GAME_ORDER,
      limit,
      offset
    });
    return { games: rows.map(g => this.mapToGame(g)), total: count };
  }

  async bulkSetStatus(ids: string[], isActive: boolean): Promise<number> {
    const [affectedCount] = await GameModel.update(
      { isActive },
      { where: { id: { [Op.in]: ids } } }
    );
    return affectedCount;
  }

  async bulkSetStatusByFilter(
    isActive: boolean,
    providerName?: string,
    gameType?: string,
    currentStatus?: 'active' | 'inactive' | 'all'
  ): Promise<number> {
    const where: Record<string | symbol, unknown> = {};
    if (currentStatus === 'active') where['isActive'] = true;
    else if (currentStatus === 'inactive') where['isActive'] = false;
    if (providerName) where[Op.and] = [sqlWhere(effectiveProvider(), providerName)];
    if (gameType) where['gameType'] = gameType;
    const [affectedCount] = await GameModel.update({ isActive }, { where });
    return affectedCount;
  }

  async findDistinctProviders(): Promise<string[]> {
    const rows = await GameModel.findAll({
      attributes: [[fn('DISTINCT', effectiveProvider()), 'providerName']],
      where: { providerName: { [Op.ne]: null } },
      raw: true
    });
    return (rows as unknown as Array<{ providerName: string }>)
      .map(r => r.providerName)
      .filter(Boolean)
      .sort();
  }

  async findDistinctGameTypes(): Promise<string[]> {
    const rows = await GameModel.findAll({
      attributes: [[GameModel.sequelize!.fn('DISTINCT', GameModel.sequelize!.col('game_type')), 'gameType']],
      where: { gameType: { [Op.ne]: null } },
      raw: true
    });
    return (rows as unknown as Array<{ gameType: string }>)
      .map(r => r.gameType)
      .filter(Boolean)
      .sort();
  }

  async findById(gameId: string): Promise<Game | null> {
    const game = await GameModel.findByPk(gameId);
    if (!game) return null;
    return this.mapToGame(game);
  }

  /** Games with these ids, in the order of `ids` (unknown ids are skipped). */
  async findByIds(ids: string[], activeOnly: boolean = false): Promise<Game[]> {
    if (ids.length === 0) return [];
    const where: Record<string, unknown> = { id: { [Op.in]: ids } };
    if (activeOnly) where['isActive'] = true;
    const rows = await GameModel.findAll({ where });
    const byId = new Map(rows.map(g => [g.id, this.mapToGame(g)]));
    return ids.map(id => byId.get(id)).filter((g): g is Game => !!g);
  }

  /** Real provider link of a game (what 21viral expects), not the visible one. */
  async findProviderRefById(
    gameId: string
  ): Promise<{ providerName: string | null; providerGameId: string | null } | null> {
    const game = await GameModel.findByPk(gameId, { attributes: ['providerName', 'providerGameId'] });
    if (!game) return null;
    return { providerName: game.providerName ?? null, providerGameId: game.providerGameId ?? null };
  }

  async findByName(name: string): Promise<Game | null> {
    const game = await GameModel.findOne({
      where: { name }
    });
    if (!game) return null;
    return this.mapToGame(game);
  }

  async update(
    gameId: string,
    updateData: UpdateGameDto,
    transaction?: Transaction
  ): Promise<Game> {
    await GameModel.update(updateData, {
      where: { id: gameId },
      transaction
    });

    const updated = await GameModel.findByPk(gameId, { transaction });
    if (!updated) {
      throw new Error('Game not found after update');
    }

    return this.mapToGame(updated);
  }

  async delete(gameId: string, transaction?: Transaction): Promise<void> {
    await GameModel.destroy({
      where: { id: gameId },
      transaction
    });
  }

  async findByProviderGame(
    providerName: string,
    providerGameId: string
  ): Promise<Game | null> {
    const game = await GameModel.findOne({
      where: { providerName, providerGameId }
    });
    if (!game) return null;
    return this.mapToGame(game);
  }

  async upsertFromProvider(data: {
    providerName: string;
    providerGameId: string;
    name: string;
    gameType: string;
    defaultLogo: string;
    rtp?: number | null;
  }): Promise<Game> {
    const existing = await GameModel.findOne({
      where: { providerName: data.providerName, providerGameId: data.providerGameId }
    });

    if (existing) {
      await existing.update({
        name: data.name,
        gameType: data.gameType,
        defaultLogo: data.defaultLogo,
        rtp: data.rtp ?? null
      });
      return this.mapToGame(existing);
    }

    const created = await GameModel.create({
      name: data.name,
      description: `${data.name} — synced from ${data.providerName}`,
      isActive: true,
      minBet: 1,
      maxBet: 10000,
      houseEdge: 0,
      providerName: data.providerName,
      providerGameId: data.providerGameId,
      defaultLogo: data.defaultLogo,
      gameType: data.gameType,
      rtp: data.rtp ?? null
    });
    return this.mapToGame(created);
  }

  async bulkUpdateSortOrder(items: { id: string; sortOrder: number }[]): Promise<void> {
    if (!items.length) return;
    const db = GameModel.sequelize!;
    const binds: (string | number)[] = [];
    const valuePlaceholders = items.map((item, i) => {
      const base = i * 2;
      binds.push(item.id, item.sortOrder);
      return `($${base + 1}::uuid, $${base + 2}::int)`;
    });
    await db.query(
      `UPDATE games SET sort_order = v.sort_order
       FROM (VALUES ${valuePlaceholders.join(', ')}) AS v(id, sort_order)
       WHERE games.id = v.id`,
      { bind: binds, type: QueryTypes.UPDATE }
    );
  }

  /**
   * Distinct games the user most recently played, most-recent first.
   * Combines native bets (game_id) and integrator rounds (provider_transactions
   * joined to games on provider_game_id), dedupes, and returns full Game objects.
   */
  async findRecentlyPlayedByUser(userId: string, limit: number): Promise<Game[]> {
    const db = GameModel.sequelize!;
    const rows = (await db.query(
      `SELECT game_id, MAX(last_played_at) AS last_played_at
       FROM (
         SELECT b.game_id AS game_id, MAX(b.created_at) AS last_played_at
         FROM bets b
         WHERE b.user_id = :userId AND b.game_id IS NOT NULL
         GROUP BY b.game_id
         UNION ALL
         SELECT g.id AS game_id, MAX(pt.created_at) AS last_played_at
         FROM provider_transactions pt
         JOIN games g ON g.provider_game_id = pt.provider_game_id
         WHERE pt.user_id = :userId AND g.provider_game_id IS NOT NULL
         GROUP BY g.id
       ) sub
       GROUP BY game_id
       ORDER BY last_played_at DESC
       LIMIT :limit`,
      { replacements: { userId, limit }, type: QueryTypes.SELECT }
    )) as Array<{ game_id: string }>;

    if (!rows.length) return [];

    const order = new Map<string, number>();
    rows.forEach((r, i) => order.set(r.game_id, i));

    const games = await GameModel.findAll({
      where: { id: { [Op.in]: rows.map(r => r.game_id) }, isActive: true }
    });

    return games
      .map(g => this.mapToGame(g))
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }

  private mapToGame(model: GameModel): Game {
    const plain = model.get({ plain: true });
    return {
      id: plain.id,
      name: plain.name,
      description: plain.description,
      isActive: plain.isActive,
      minBet: Number(plain.minBet),
      maxBet: Number(plain.maxBet),
      houseEdge: Number(plain.houseEdge),
      providerId: plain.providerId ?? null,
      providerGameId: plain.providerGameId ?? null,
      providerName: plain.visibleProviderName ?? plain.providerName ?? null,
      defaultLogo: plain.defaultLogo ?? null,
      customLogo: plain.customLogo ?? null,
      gameType: plain.gameType ?? null,
      rtp: plain.rtp != null ? Number(plain.rtp) : null,
      sortOrder: plain.sortOrder ?? null,
      createdAt: new Date(plain.createdAt),
      updatedAt: new Date(plain.updatedAt)
    };
  }
}

export const gamesRepository = new GamesRepository();
