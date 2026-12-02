import { CasinoSettingsModel } from './casino-settings.model';
import type {
  CasinoSettings,
  CasinoThemeConfig,
  CasinoThemeId,
  SavedCustomTheme,
  UpdateCasinoSettingsDto,
  LobbySlot,
  FooterLink,
  ChristmasPromo,
} from 'helper';
import { DEFAULT_CHRISTMAS_PROMO_TITLE } from 'helper';

const DEFAULT_HEADER_CATEGORIES = [
  'videoSlots', 'LiveGames', 'CrashGame', 'Roulette', 'Blackjack',
];

const DEFAULT_LOBBY_SLOTS: LobbySlot[] = [
  { id: '1', kind: 'category', categoryType: 'videoSlots', label: 'Casino' },
  { id: '2', kind: 'category', categoryType: 'LiveGames', label: 'Casino en Vivo' },
  { id: '3', kind: 'category', categoryType: 'CrashGame', label: 'Crash' },
  { id: '4', kind: 'category', categoryType: 'Roulette', label: 'Ruletas' },
  { id: '5', kind: 'category', categoryType: 'Blackjack', label: 'Blackjack' },
];

const DEFAULT_FOOTER_LINKS: FooterLink[] = [
  { id: '1', label: 'Términos y Condiciones', href: '/terminos', visible: true },
  { id: '2', label: 'Política de Privacidad', href: '/privacidad', visible: true },
  { id: '3', label: 'Contacto', href: '/contacto', visible: true },
];

const defaultChristmasPromo = (): ChristmasPromo => ({
  enabled: false,
  title: DEFAULT_CHRISTMAS_PROMO_TITLE,
  gameIds: [],
});

function normalizeChristmasPromo(value: unknown): ChristmasPromo {
  const v = (value ?? {}) as Partial<ChristmasPromo>;
  return {
    enabled: v.enabled === true,
    title: typeof v.title === 'string' && v.title.trim() ? v.title : DEFAULT_CHRISTMAS_PROMO_TITLE,
    gameIds: Array.isArray(v.gameIds) ? v.gameIds.filter(id => typeof id === 'string') : [],
  };
}

const CASINO_THEMES = ['light', 'dark', 'casino', 'custom'] as const;

// Guards against an unexpected value in the DB (or a future column default) so the
// API never returns a theme the frontends cannot apply.
function normalizeTheme(value: unknown): CasinoThemeId {
  return CASINO_THEMES.includes(value as CasinoThemeId) ? (value as CasinoThemeId) : 'dark';
}

function mapToSettings(model: CasinoSettingsModel): CasinoSettings {
  const plain = model.get({ plain: true }) as CasinoSettingsModel;
  return {
    id: plain.id,
    ownerId: plain.ownerId,
    headerCategories: plain.headerCategories,
    lobbySlots: plain.lobbySlots,
    footerLinks: plain.footerLinks,
    bottomNavItems: plain.bottomNavItems ?? [],
    christmasPromo: normalizeChristmasPromo(plain.christmasPromo),
    theme: normalizeTheme(plain.theme),
    themeConfig: (plain.themeConfig as CasinoThemeConfig | null) ?? null,
    savedThemes: (plain.savedThemes as SavedCustomTheme[]) ?? [],
    activeThemeId: (plain.activeThemeId as string | null) ?? null,
    updatedAt: new Date(plain.updatedAt),
  };
}

export class CasinoSettingsRepository {
  async findByOwnerId(ownerId: string): Promise<CasinoSettings> {
    const record = await CasinoSettingsModel.findOne({ where: { ownerId } });
    if (!record) {
      return {
        id: '',
        ownerId,
        headerCategories: DEFAULT_HEADER_CATEGORIES,
        lobbySlots: DEFAULT_LOBBY_SLOTS,
        footerLinks: DEFAULT_FOOTER_LINKS,
        bottomNavItems: [],
        christmasPromo: defaultChristmasPromo(),
        theme: 'dark',
        themeConfig: null,
        savedThemes: [],
        activeThemeId: null,
        updatedAt: new Date(),
      };
    }
    return mapToSettings(record);
  }

  async patch(ownerId: string, patch: UpdateCasinoSettingsDto): Promise<CasinoSettings> {
    const current = await this.findByOwnerId(ownerId);
    const [record] = await CasinoSettingsModel.upsert({
      ownerId,
      headerCategories: patch.headerCategories ?? current.headerCategories,
      lobbySlots: patch.lobbySlots ?? current.lobbySlots,
      footerLinks: patch.footerLinks ?? current.footerLinks,
      bottomNavItems: patch.bottomNavItems ?? current.bottomNavItems,
      christmasPromo: patch.christmasPromo ?? current.christmasPromo,
      theme: normalizeTheme(patch.theme ?? current.theme),
      themeConfig: patch.themeConfig ?? current.themeConfig,
      savedThemes: patch.savedThemes ?? current.savedThemes,
      activeThemeId: patch.activeThemeId !== undefined ? patch.activeThemeId : current.activeThemeId,
    }, { returning: true, conflictFields: ['owner_id'] });
    if (!record) {
      throw new Error('CasinoSettings upsert failed: no record returned');
    }
    return mapToSettings(record);
  }
}

export const casinoSettingsRepository = new CasinoSettingsRepository();
