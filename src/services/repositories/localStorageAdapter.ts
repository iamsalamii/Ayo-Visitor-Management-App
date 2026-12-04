import { DomainState, Language, ThemeMode } from '../../core/domain/types';
import { createSeedData, SCHEMA_VERSION } from '../../data/seed/seedData';

const DOMAIN_STORAGE_KEY = 'vespera_gate_domain_v1';
const PREFS_STORAGE_KEY = 'vespera_gate_prefs_v1';

export interface UserPreferences {
  theme: ThemeMode;
  language: Language;
  sidebarCollapsed: boolean;
  activeSiteId: string | 'all';
  activeUserId: string | null;
  kioskSiteId: string;
  showDashboardOrganizer: boolean;
}

export interface DataRepository {
  loadDomain(): { state: DomainState; error?: string };
  saveDomain(state: DomainState): { ok: boolean; error?: string };
  resetDomain(): DomainState;
  loadPreferences(): UserPreferences;
  savePreferences(prefs: UserPreferences): void;
}

const DEFAULT_PREFS: UserPreferences = {
  theme: 'light',
  language: 'fr',
  sidebarCollapsed: false,
  activeSiteId: 'all',
  activeUserId: null,
  kioskSiteId: 'site-paris',
  showDashboardOrganizer: false,
};

export const localStorageRepository: DataRepository = {
  loadDomain() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return { state: createSeedData() };
      }
      const raw = window.localStorage.getItem(DOMAIN_STORAGE_KEY);
      if (!raw) {
        const seed = createSeedData();
        window.localStorage.setItem(DOMAIN_STORAGE_KEY, JSON.stringify(seed));
        return { state: seed };
      }
      const parsed = JSON.parse(raw) as DomainState;
      if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || !Array.isArray(parsed.visits)) {
        const seed = createSeedData();
        window.localStorage.setItem(DOMAIN_STORAGE_KEY, JSON.stringify(seed));
        return { state: seed };
      }
      return { state: parsed };
    } catch (err) {
      return {
        state: createSeedData(),
        error: err instanceof Error ? err.message : 'Erreur de lecture du stockage local.',
      };
    }
  },

  saveDomain(state: DomainState) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(DOMAIN_STORAGE_KEY, JSON.stringify(state));
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Impossible de sauvegarder localement.',
      };
    }
  },

  resetDomain() {
    const seed = createSeedData();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(DOMAIN_STORAGE_KEY, JSON.stringify(seed));
      }
    } catch {
      // ignore storage quota errors on reset
    }
    return seed;
  },

  loadPreferences() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_PREFS;
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return DEFAULT_PREFS;
      return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch {
      return DEFAULT_PREFS;
    }
  },

  savePreferences(prefs: UserPreferences) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
      }
    } catch {
      // ignore
    }
  },
};
