/**
 * Application Constants
 */

import { ChipMovementType } from '../types/enums.types';

/**
 * Chip Movement Type Labels (Spanish)
 */
export const CHIP_MOVEMENT_TYPE_LABELS: Record<ChipMovementType, string> = {
  SELL_TO_PLAYER: 'Carga',
  WITHDRAWAL: 'Retiro',
  PRIZE: 'Premio',
  LOSS: 'Pérdida',
  DEPOSIT: 'Depósito',
  BUY_FROM_ADMIN: 'Compra',
  RECOVERY: 'Recuperación',
  ADJUSTMENT: 'Ajuste',
  PANEL_ASSIGNMENT: 'Asignación de Panel',
  PANEL_SALE: 'Venta de Panel',
  GAME_BET: 'Apuesta en Juego',
  GAME_WIN: 'Ganancia de Juego',
  GAME_REFUND: 'Reembolso de Juego'
};

/**
 * Default Pagination
 */
export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;

/**
 * Game lists page size — shared by web sections, admin lists and the API
 * cache warmup so page-1 requests always hit the same cache key.
 */
export const GAMES_PAGE_LIMIT = 30;

/**
 * Home lobby sections render at most 16 games (2 full rows at every
 * breakpoint), so they request exactly that. Part of the server cache key
 * (`active:type:provider:limit`) — the warmup must warm this limit too.
 */
export const LOBBY_SECTION_LIMIT = 16;

/**
 * Casino layout constraints
 */
export const MAX_LOBBY_SLOTS = 10;
export const MAX_BOTTOM_NAV_VISIBLE = 6;
export const MAX_CHRISTMAS_PROMO_GAMES = LOBBY_SECTION_LIMIT;
export const DEFAULT_CHRISTMAS_PROMO_TITLE = 'Especial Navidad';

/**
 * CSS custom properties a generated ("custom") theme may override. The names are
 * the CSS variable suffixes: "primary-foreground" maps to --primary-foreground.
 * Kept in sync with the token list in the frontends' styles/globals.css.
 */
export const THEME_TOKEN_NAMES = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'destructive-foreground',
  'border',
  'input',
  'ring',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
  'sidebar',
  'sidebar-foreground',
  'sidebar-primary',
  'sidebar-primary-foreground',
  'sidebar-accent',
  'sidebar-accent-foreground',
  'sidebar-border',
  'sidebar-ring',
] as const;

export type ThemeTokenName = (typeof THEME_TOKEN_NAMES)[number];

/**
 * Token Expiration
 */
export const ACCESS_TOKEN_EXPIRY = '15m';
export const REFRESH_TOKEN_EXPIRY = '7d';

/**
 * Session inactivity window (sliding). A session ends when the user has no
 * activity for this long; any activity inside the window extends it. Shared
 * by the API (sessions.expires_at) and both frontends (idle timers).
 */
export const SESSION_IDLE_MS = 30 * 60 * 1000;

/**
 * Password
 */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 100;
export const BCRYPT_ROUNDS = 12;

/**
 * User Constraints
 */
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 50;

/**
 * Settlement
 */
export const DEFAULT_SETTLEMENT_PERIOD_DAYS = 7;

/**
 * Chip Balance
 */
export const INITIAL_CHIP_BALANCE = 0;
export const MIN_CHIP_BALANCE = 0;

/**
 * Error Messages
 */
export const ERROR_MESSAGES = {
  // Auth
  INVALID_CREDENTIALS: 'Invalid username or password',
  UNAUTHORIZED: 'Unauthorized access',
  TOKEN_EXPIRED: 'Token has expired',
  INVALID_TOKEN: 'Invalid token',

  // User
  USER_NOT_FOUND: 'User not found',
  USER_ALREADY_EXISTS: 'User already exists',
  USER_BLOCKED: 'User is blocked',
  INVALID_ROLE: 'Invalid user role',
  INVALID_HIERARCHY: 'Invalid user hierarchy',

  // Permissions
  INSUFFICIENT_PERMISSIONS: 'Insufficient permissions',
  CANNOT_VIEW_USER: 'Cannot view this user',
  CANNOT_MODIFY_USER: 'Cannot modify this user',

  // Chips
  INSUFFICIENT_BALANCE: 'Insufficient chip balance',
  INVALID_AMOUNT: 'Invalid amount',
  NEGATIVE_BALANCE_NOT_ALLOWED: 'Balance cannot be negative',

  // General
  VALIDATION_ERROR: 'Validation error',
  INTERNAL_ERROR: 'Internal server error',
  NOT_FOUND: 'Resource not found',
  DATABASE_ERROR: 'Database error'
};

/**
 * Success Messages
 */
export const SUCCESS_MESSAGES = {
  USER_CREATED: 'User created successfully',
  USER_UPDATED: 'User updated successfully',
  USER_DELETED: 'User deleted successfully',
  USER_BLOCKED: 'User blocked successfully',
  USER_UNBLOCKED: 'User unblocked successfully',
  PASSWORD_CHANGED: 'Password changed successfully',
  PASSWORD_RESET: 'Password reset successfully',
  CHIPS_SOLD: 'Chips sold successfully',
  PRIZE_PAID: 'Prize paid successfully',
  LOSS_REGISTERED: 'Loss registered successfully',
  WITHDRAWAL_PROCESSED: 'Withdrawal processed successfully',
  BET_PLACED: 'Bet placed successfully',
  GAME_CREATED: 'Game created successfully',
  GAME_UPDATED: 'Game updated successfully',
  PANEL_CREATED: 'Panel created successfully',
  RECOVERY_CREATED: 'Recovery created successfully',
  SETTLEMENT_CREATED: 'Settlement created successfully',
  SETTLEMENT_PAID: 'Settlement paid successfully',
  SETTLEMENT_CANCELED: 'Settlement canceled successfully',
  SETTLEMENT_COLLECTED: 'Collection registered successfully',
  COMPENSATION_UPDATED: 'Compensation updated successfully'
};

/**
 * HTTP Status Codes
 */
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  INTERNAL_SERVER_ERROR: 500
};

/**
 * Role Hierarchy (for permissions)
 */
export const ROLE_HIERARCHY = {
  OWNER: 4,
  ADMIN: 3,
  CASHIER: 2,
  PLAYER: 1
};

/**
 * Precio diferencial por defecto de las fichas que el owner le carga a un
 * admin: a partir de `minChips` fichas por carga, el admin paga `percentage`%
 * del monto. Se puede editar por admin. Las cargas menores al primer tramo
 * llevan un porcentaje cargado a mano.
 */
export const DEFAULT_ADMIN_CHIP_PRICE_TIERS: ReadonlyArray<{ minChips: number; percentage: number }> = [
  { minChips: 100_000, percentage: 20 },
  { minChips: 500_000, percentage: 19 },
  { minChips: 1_000_000, percentage: 18 },
  { minChips: 10_000_000, percentage: 17 },
  { minChips: 20_000_000, percentage: 16 },
  { minChips: 30_000_000, percentage: 15 }
];
