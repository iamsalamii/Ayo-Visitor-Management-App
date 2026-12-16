import { create } from 'zustand';
import {
  AccessRestriction,
  ActivityLog,
  Approval,
  Badge,
  BadgeStatus,
  BadgeTemplate,
  Building,
  CompanySettings,
  Department,
  DomainState,
  Employee,
  Floor,
  Incident,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  Invitation,
  Language,
  NotificationCategory,
  NotificationItem,
  NotificationPreferences,
  PrivacySettings,
  ReceptionDesk,
  RoleId,
  Site,
  ThemeMode,
  User,
  Visit,
  VisitPurpose,
  Visitor,
  VisitorType,
  WorkflowConfig,
  Zone,
} from '../domain/types';
import {
  calculateVisitDurationMinutes,
  canTransitionBadge,
  canTransitionIncident,
  canTransitionInvitation,
  canTransitionVisit,
  combineDateAndTimeIso,
  getCurrentTimeHm,
  isVisitorRestrictedForSite,
} from '../domain/stateMachines';
import { getAccessibleSiteIds, getRoleName } from '../permissions/permissions';
import { localStorageRepository } from '../../services/repositories/localStorageAdapter';
import { ayoApi, getAccessToken, setAccessToken } from '../../services/api/apiClient';
import { fetchDomainFromBackend } from '../../services/api/syncBridge';
import { DEMO_NOW_ISO, DEMO_TODAY } from '../../data/seed/seedData';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

interface AppStore {
  domain: DomainState;
  storageError?: string;
  activeUserId: string | null;
  activeSiteId: string | 'all';
  theme: ThemeMode;
  language: Language;
  sidebarCollapsed: boolean;
  kioskSiteId: string;
  showDashboardOrganizer: boolean;
  toasts: ToastMessage[];
  simulatedNowIso: string;

  // Auth & Preferences
  loginAsUser: (userId: string) => void;
  loginByEmail: (email: string) => ActionResult<User>;
  loginWithBackend: (email: string, password: string, totpCode?: string, recoveryCode?: string) => Promise<ActionResult<User>>;
  applyBackendSession: (session: any) => Promise<User>;
  syncFromBackend: () => Promise<void>;
  switchRoleDemo: (roleId: RoleId) => void;
  logout: () => void;
  setActiveSiteId: (siteId: string | 'all') => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLanguage: (lang: Language) => void;
  toggleSidebar: () => void;
  setKioskSiteId: (siteId: string) => void;
  toggleDashboardOrganizer: () => void;
  resetDemoData: () => void;

  // Toasts
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Visitors
  createVisitor: (
    payload: Omit<Visitor, 'id' | 'createdAt' | 'updatedAt' | 'notes'> & { initialNote?: string }
  ) => ActionResult<Visitor>;
  createVisitorAsync: (
    payload: Omit<Visitor, 'id' | 'createdAt' | 'updatedAt' | 'notes'> & { initialNote?: string }
  ) => Promise<ActionResult<Visitor>>;
  updateVisitor: (id: string, patch: Partial<Visitor>) => ActionResult;
  archiveVisitor: (id: string) => ActionResult;
  addVisitorNote: (visitorId: string, content: string) => ActionResult;

  // Invitations & Visits
  createInvitationAndVisit: (input: {
    visitorId: string;
    hostEmployeeId: string;
    siteId: string;
    buildingId: string;
    allowedZoneIds: string[];
    purposeId: string;
    scheduledDate: string;
    scheduledTime: string;
    durationMinutes: number;
    instructions: string;
    requireCompliance: boolean;
    requireSafetyBriefing: boolean;
    templateName?: string;
    saveAsDraft?: boolean;
  }) => ActionResult<{ invitation: Invitation; visit: Visit }>;
  confirmInvitationByVisitor: (code: string) => ActionResult<Invitation>;
  cancelInvitation: (invitationId: string) => ActionResult;
  duplicateInvitation: (invitationId: string) => ActionResult<Invitation>;

  // Approvals
  decideApproval: (approvalId: string, decision: 'Approved' | 'Rejected', reason?: string) => ActionResult;

  // Reception: Check-in, Check-out, Live
  performCheckIn: (input: {
    visitId: string;
    badgeId?: string;
    checkInTime?: string;
    overrideSiteMismatch?: boolean;
    allowWithoutBadge?: boolean;
    complianceAccepted?: boolean;
    safetyAccepted?: boolean;
  }) => ActionResult<Visit>;
  createWalkInVisit: (input: {
    visitorId: string;
    hostEmployeeId: string;
    siteId: string;
    buildingId: string;
    zoneId?: string;
    purposeId: string;
    durationMinutes: number;
    checkInTime?: string;
    checkOutTime?: string;
    badgeId?: string;
    complianceAccepted: boolean;
    safetyAccepted: boolean;
    immediateCheckIn: boolean;
    notes?: string;
  }) => ActionResult<Visit>;
  createWalkInVisitAsync: (input: {
    visitorId: string;
    hostEmployeeId: string;
    siteId: string;
    buildingId: string;
    zoneId?: string;
    purposeId: string;
    durationMinutes: number;
    checkInTime?: string;
    checkOutTime?: string;
    badgeId?: string;
    complianceAccepted: boolean;
    safetyAccepted: boolean;
    immediateCheckIn: boolean;
    notes?: string;
  }) => Promise<ActionResult<Visit>>;
  performCheckOut: (input: {
    visitId: string;
    badgeReturned: boolean;
    badgeCondition?: 'Available' | 'Lost' | 'Damaged';
    checkOutTime?: string;
    notes?: string;
  }) => ActionResult<Visit>;
  correctCheckOutError: (visitId: string, reason: string) => ActionResult;
  extendVisitDuration: (visitId: string, extraMinutes: number) => ActionResult;
  cancelVisit: (visitId: string, reason?: string) => ActionResult;
  notifyHostSimulated: (visitId: string) => ActionResult;

  // Kiosk
  submitKioskRegistration: (input: {
    siteId: string;
    firstName: string;
    lastName: string;
    email: string;
    phoneCountryCode: string;
    phone: string;
    organization: string;
    hostEmployeeId: string;
    purposeId: string;
    complianceAccepted: boolean;
  }) => ActionResult<Visit>;

  // Badges
  createBadge: (input: { badgeNumber: string; templateId: string; siteId: string }) => ActionResult<Badge>;
  updateBadgeStatus: (badgeId: string, nextStatus: BadgeStatus, notes?: string) => ActionResult;
  updateBadgeTemplate: (id: string, patch: Partial<BadgeTemplate>) => ActionResult;

  // Employees & Departments
  createEmployee: (input: Omit<Employee, 'id'>) => ActionResult<Employee>;
  updateEmployee: (id: string, patch: Partial<Employee>) => ActionResult;

  // Locations (Referential Integrity Enforced)
  createSite: (input: Omit<Site, 'id'>) => ActionResult<Site>;
  updateSite: (id: string, patch: Partial<Site>) => ActionResult;
  deleteSite: (id: string) => ActionResult;
  createBuilding: (input: Omit<Building, 'id'>) => ActionResult<Building>;
  deleteBuilding: (id: string) => ActionResult;
  createFloor: (input: Omit<Floor, 'id'>) => ActionResult<Floor>;
  createZone: (input: Omit<Zone, 'id'>) => ActionResult<Zone>;
  createReceptionDesk: (input: Omit<ReceptionDesk, 'id'>) => ActionResult<ReceptionDesk>;

  // Security & Incidents
  createRestriction: (input: {
    visitorId: string;
    reason: string;
    startDate: string;
    endDate?: string;
    scope: 'All Sites' | 'Site Specific';
    siteId?: string;
  }) => ActionResult<AccessRestriction>;
  toggleRestriction: (id: string) => ActionResult;
  createIncident: (input: {
    category: IncidentCategory;
    severity: IncidentSeverity;
    siteId: string;
    zoneId?: string;
    visitorId?: string;
    visitId?: string;
    description: string;
    assigneeName: string;
  }) => ActionResult<Incident>;
  transitionIncidentStatus: (id: string, nextStatus: IncidentStatus, note?: string) => ActionResult;

  // Notifications
  markNotificationRead: (id: string, read: boolean) => void;
  markAllNotificationsRead: () => void;

  // Administration
  updateCompanySettings: (patch: Partial<CompanySettings>) => void;
  updatePrivacySettings: (patch: Partial<PrivacySettings>) => void;
  updateNotificationPreferences: (patch: Partial<NotificationPreferences>) => void;
  createVisitorType: (input: Omit<VisitorType, 'id'>) => ActionResult<VisitorType>;
  updateVisitorType: (id: string, patch: Partial<VisitorType>) => void;
  createVisitPurpose: (input: Omit<VisitPurpose, 'id'>) => ActionResult<VisitPurpose>;
  updateVisitPurpose: (id: string, patch: Partial<VisitPurpose>) => void;
  updateWorkflow: (id: string, patch: Partial<WorkflowConfig>) => void;
  createUser: (input: Omit<User, 'id' | 'organizationId'>) => ActionResult<User>;
  createUserAsync: (input: Omit<User, 'id' | 'organizationId'> & { password?: string }) => Promise<ActionResult<User>>;
  updateUser: (id: string, patch: Partial<User>) => void;
  toggleRolePermission: (roleId: RoleId, permission: User['roleId'] extends never ? never : any) => void;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document !== 'undefined') {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }
}

const initialLoad = localStorageRepository.loadDomain();
const initialPrefs = localStorageRepository.loadPreferences();
applyThemeToDom(initialPrefs.theme);

export const useAppStore = create<AppStore>((set, get) => {
  const persistDomain = (nextDomain: DomainState) => {
    const res = localStorageRepository.saveDomain(nextDomain);
    if (!res.ok) {
      set({ storageError: res.error });
    }
  };

  const persistPrefs = () => {
    const s = get();
    localStorageRepository.savePreferences({
      theme: s.theme,
      language: s.language,
      sidebarCollapsed: s.sidebarCollapsed,
      activeSiteId: s.activeSiteId,
      activeUserId: s.activeUserId,
      kioskSiteId: s.kioskSiteId,
      showDashboardOrganizer: s.showDashboardOrganizer,
    });
  };

  const syncWithApi = (fn: () => Promise<unknown>, errorTitle: string) => {
    if (!getAccessToken()) return;
    fn()
      .then(() => get().syncFromBackend())
      .catch((err) => {
        get().pushToast({
          type: 'error',
          title: errorTitle,
          description: err instanceof Error ? err.message : 'Erreur de synchronisation serveur.',
        });
        get().syncFromBackend();
      });
  };

  const currentActor = () => {
    const s = get();
    const user = s.domain.users.find((u) => u.id === s.activeUserId);
    if (!user) return { name: 'Système Démo', role: 'Guest' };
    return {
      name: `${user.firstName} ${user.lastName}`,
      role: getRoleName(user.roleId, s.domain.roles, 'en'),
    };
  };

  const appendLog = (
    logs: ActivityLog[],
    action: string,
    entityType: string,
    entityId: string,
    details: string,
    siteId?: string
  ): ActivityLog[] => {
    const actor = currentActor();
    const entry: ActivityLog = {
      id: uid('log'),
      timestamp: new Date().toISOString(),
      actorName: actor.name,
      actorRole: actor.role,
      siteId,
      action,
      entityType,
      entityId,
      details,
    };
    return [entry, ...logs].slice(0, 200);
  };

  const appendNotification = (
    notifications: NotificationItem[],
    category: NotificationCategory,
    title: string,
    message: string,
    siteId?: string,
    entityType?: NotificationItem['entityType'],
    entityId?: string,
    targetRoute?: string
  ): NotificationItem[] => {
    const item: NotificationItem = {
      id: uid('notif'),
      category,
      title,
      message,
      siteId,
      entityType,
      entityId,
      targetRoute,
      read: false,
      createdAt: new Date().toISOString(),
    };
    return [item, ...notifications].slice(0, 100);
  };

  return {
    domain: initialLoad.state,
    storageError: initialLoad.error,
    activeUserId: initialPrefs.activeUserId,
    activeSiteId: initialPrefs.activeSiteId,
    theme: initialPrefs.theme,
    language: initialPrefs.language,
    sidebarCollapsed: initialPrefs.sidebarCollapsed,
    kioskSiteId: initialPrefs.kioskSiteId,
    showDashboardOrganizer: initialPrefs.showDashboardOrganizer,
    toasts: [],
    simulatedNowIso: DEMO_NOW_ISO,

    pushToast: (toast) => {
      const id = uid('tst');
      set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
      setTimeout(() => {
        get().dismissToast(id);
      }, 4500);
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    loginAsUser: (userId) => {
      const user = get().domain.users.find((u) => u.id === userId && u.active);
      if (!user) return;
      const accessible = getAccessibleSiteIds(
        user,
        get().domain.sites.map((s) => s.id)
      );
      const nextSiteId =
        user.allSitesAccess ? 'all' : accessible[0] || 'all';
      set({ activeUserId: user.id, activeSiteId: nextSiteId });
      persistPrefs();
    },

    loginByEmail: (email) => {
      const normalized = email.trim().toLowerCase();
      const user = get().domain.users.find((u) => u.email.toLowerCase() === normalized && u.active);
      if (!user) {
        return {
          ok: false,
          error:
            get().language === 'fr'
              ? 'Aucun compte de démonstration actif ne correspond à cet e-mail.'
              : 'No active demo account matches this email.',
        };
      }
      get().loginAsUser(user.id);
      return { ok: true, data: user };
    },

    applyBackendSession: async (session) => {
      setAccessToken(session.accessToken);
      const u = session.user;
      const mappedUser: User = {
        id: u.id,
        organizationId: u.organizationId,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        roleId: u.roleId,
        allowedSiteIds: u.allowedSiteIds || [],
        allSitesAccess: !!u.allSitesAccess,
        departmentId: u.departmentId || '',
        active: true,
        avatarInitials: u.avatarInitials || 'U',
        title: u.title || '',
      };
      const nextSiteId = mappedUser.allSitesAccess ? 'all' : mappedUser.allowedSiteIds[0] || 'all';
      set((s) => {
        const exists = s.domain.users.some((x) => x.id === mappedUser.id);
        const users = exists
          ? s.domain.users.map((x) => (x.id === mappedUser.id ? mappedUser : x))
          : [mappedUser, ...s.domain.users];
        return {
          activeUserId: mappedUser.id,
          activeSiteId: nextSiteId,
          domain: { ...s.domain, organization: session.organization, users },
        };
      });
      persistPrefs();
      await get().syncFromBackend();
      return mappedUser;
    },

    loginWithBackend: async (email, password, totpCode, recoveryCode) => {
      try {
        const session = await ayoApi.login(email, password, totpCode, recoveryCode);
        const mappedUser = await get().applyBackendSession(session);
        return { ok: true, data: mappedUser };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Échec de connexion au serveur.',
        };
      }
    },

    syncFromBackend: async () => {
      try {
        const hydrated = await fetchDomainFromBackend(get().domain);
        set((s) => ({ domain: { ...s.domain, ...hydrated } }));
      } catch {
        // Ignore if backend is offline
      }
    },

    switchRoleDemo: (roleId) => {
      const userWithRole = get().domain.users.find((u) => u.roleId === roleId && u.active);
      if (userWithRole) {
        get().loginAsUser(userWithRole.id);
      } else {
        // Fallback: temporarily assign role to active user in demo
        const activeId = get().activeUserId || 'usr-1';
        set((s) => {
          const nextUsers = s.domain.users.map((u) =>
            u.id === activeId ? { ...u, roleId } : u
          );
          const nextDomain = { ...s.domain, users: nextUsers };
          persistDomain(nextDomain);
          return { domain: nextDomain, activeUserId: activeId };
        });
        persistPrefs();
      }
    },

    logout: () => {
      setAccessToken(null);
      ayoApi.logout().catch(() => {});
      set({ activeUserId: null });
      persistPrefs();
    },

    setActiveSiteId: (siteId) => {
      set({ activeSiteId: siteId });
      persistPrefs();
    },

    setTheme: (theme) => {
      applyThemeToDom(theme);
      set({ theme });
      persistPrefs();
    },

    toggleTheme: () => {
      const next = get().theme === 'light' ? 'dark' : 'light';
      get().setTheme(next);
    },

    setLanguage: (language) => {
      set({ language });
      persistPrefs();
    },

    toggleSidebar: () => {
      set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }));
      persistPrefs();
    },

    setKioskSiteId: (kioskSiteId) => {
      set({ kioskSiteId });
      persistPrefs();
    },

    toggleDashboardOrganizer: () => {
      set((s) => ({ showDashboardOrganizer: !s.showDashboardOrganizer }));
      persistPrefs();
    },

    resetDemoData: () => {
      const fresh = localStorageRepository.resetDomain();
      set({ domain: fresh, storageError: undefined });
      get().pushToast({
        type: 'info',
        title: get().language === 'fr' ? 'Environnement réinitialisé' : 'Demo environment reset',
        description:
          get().language === 'fr'
            ? 'Les données locales de démonstration ont été restaurées.'
            : 'Local demo dataset has been restored.',
      });
    },

    createVisitor: (payload) => {
      const now = new Date().toISOString();
      const newVisitor: Visitor = {
        ...payload,
        id: uid('vis'),
        notes: payload.initialNote
          ? [{ id: uid('note'), authorName: currentActor().name, createdAt: now, content: payload.initialNote }]
          : [],
        createdAt: now,
        updatedAt: now,
      };
      set((s) => {
        const nextDomain: DomainState = {
          ...s.domain,
          visitors: [newVisitor, ...s.domain.visitors],
          activityLogs: appendLog(
            s.domain.activityLogs,
            'VISITOR_CREATED',
            'Visitor',
            newVisitor.id,
            `Profil visiteur créé pour ${newVisitor.firstName} ${newVisitor.lastName}${
              newVisitor.organization ? ` (${newVisitor.organization})` : ''
            }.`
          ),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createVisitor(payload), 'Erreur création visiteur');
      return { ok: true, data: newVisitor };
    },

    createVisitorAsync: async (payload) => {
      if (!getAccessToken()) {
        return get().createVisitor(payload);
      }
      try {
        const created = await ayoApi.createVisitor(payload);
        await get().syncFromBackend();
        return { ok: true, data: created as Visitor };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Erreur lors de la création du visiteur.',
        };
      }
    },

    updateVisitor: (id, patch) => {
      const exists = get().domain.visitors.some((v) => v.id === id);
      if (!exists) return { ok: false, error: 'Visiteur introuvable.' };
      set((s) => {
        const nextVisitors = s.domain.visitors.map((v) =>
          v.id === id ? { ...v, ...patch, updatedAt: new Date().toISOString() } : v
        );
        const target = nextVisitors.find((v) => v.id === id)!;
        const nextDomain: DomainState = {
          ...s.domain,
          visitors: nextVisitors,
          activityLogs: appendLog(
            s.domain.activityLogs,
            'VISITOR_UPDATED',
            'Visitor',
            id,
            `Mise à jour du profil ${target.firstName} ${target.lastName}.`
          ),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateVisitor(id, patch), 'Erreur mise à jour visiteur');
      return { ok: true };
    },

    archiveVisitor: (id) => {
      const hasActiveVisit = get().domain.visits.some(
        (v) => v.visitorId === id && v.status === 'Checked-in'
      );
      if (hasActiveVisit) {
        return {
          ok: false,
          error: 'Impossible d’archiver un visiteur actuellement présent sur site.',
        };
      }
      if (getAccessToken()) {
        syncWithApi(() => ayoApi.archiveVisitor(id), 'Erreur archivage visiteur');
        set((s) => ({
          domain: {
            ...s.domain,
            visitors: s.domain.visitors.map((v) => (v.id === id ? { ...v, status: 'Archived' } : v)),
          },
        }));
        return { ok: true };
      }
      return get().updateVisitor(id, { status: 'Archived' });
    },

    addVisitorNote: (visitorId, content) => {
      if (!content.trim()) return { ok: false, error: 'Note vide.' };
      set((s) => {
        const nextVisitors = s.domain.visitors.map((v) =>
          v.id === visitorId
            ? {
                ...v,
                notes: [
                  {
                    id: uid('note'),
                    authorName: currentActor().name,
                    createdAt: new Date().toISOString(),
                    content: content.trim(),
                  },
                  ...v.notes,
                ],
                updatedAt: new Date().toISOString(),
              }
            : v
        );
        const nextDomain = { ...s.domain, visitors: nextVisitors };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.addVisitorNote(visitorId, content.trim()), 'Erreur ajout note');
      return { ok: true };
    },

    createInvitationAndVisit: (input) => {
      const s = get();
      const visitor = s.domain.visitors.find((v) => v.id === input.visitorId);
      const host = s.domain.employees.find((e) => e.id === input.hostEmployeeId);
      const site = s.domain.sites.find((st) => st.id === input.siteId);
      if (!visitor || !host || !site) {
        return { ok: false, error: 'Visiteur, hôte ou site invalide.' };
      }

      const restriction = isVisitorRestrictedForSite(
        visitor.id,
        site.id,
        s.domain.restrictions,
        input.scheduledDate
      );
      if (restriction) {
        return {
          ok: false,
          error: `Création bloquée : ce visiteur fait l’objet d’une restriction active (${restriction.reason}).`,
        };
      }

      const visitorType = s.domain.visitorTypes.find((vt) => vt.id === visitor.visitorTypeId);
      const workflow =
        s.domain.workflows.find((w) => w.siteId === site.id) ||
        s.domain.workflows.find((w) => w.siteId === 'default');

      const hasRestrictedZone = input.allowedZoneIds.some((zId) => {
        const z = s.domain.zones.find((zn) => zn.id === zId);
        return z && (z.accessLevel === 'Restricted' || z.accessLevel === 'High Security');
      });

      const needsApproval =
        !input.saveAsDraft &&
        Boolean(
          visitorType?.requiresApprovalByDefault ||
            (hasRestrictedZone && workflow?.requireManagerApprovalForRestrictedZones)
        );

      const now = new Date().toISOString();
      const invCode = `INV-2026-${Math.floor(1000 + Math.random() * 8999)}`;
      const vstCode = `VST-2026-${Math.floor(1000 + Math.random() * 8999)}`;

      const invitation: Invitation = {
        id: uid('inv'),
        code: invCode,
        qrToken: `VESPERA-DEMO-${invCode}`,
        visitorId: visitor.id,
        hostEmployeeId: host.id,
        siteId: site.id,
        buildingId: input.buildingId,
        allowedZoneIds: input.allowedZoneIds,
        purposeId: input.purposeId,
        scheduledDate: input.scheduledDate,
        scheduledTime: input.scheduledTime,
        durationMinutes: input.durationMinutes,
        instructions: input.instructions,
        requireCompliance: input.requireCompliance,
        requireSafetyBriefing: input.requireSafetyBriefing,
        status: input.saveAsDraft ? 'Draft' : needsApproval ? 'Pending Approval' : 'Prepared',
        templateName: input.templateName,
        createdByUserId: s.activeUserId || 'usr-1',
        createdAt: now,
        updatedAt: now,
      };

      const visit: Visit = {
        id: uid('vst'),
        code: vstCode,
        visitorId: visitor.id,
        hostEmployeeId: host.id,
        siteId: site.id,
        buildingId: input.buildingId,
        zoneId: input.allowedZoneIds[0],
        purposeId: input.purposeId,
        visitorTypeId: visitor.visitorTypeId,
        invitationId: invitation.id,
        scheduledDate: input.scheduledDate,
        scheduledTime: input.scheduledTime,
        expectedDurationMinutes: input.durationMinutes,
        status: needsApproval ? 'Pending Approval' : 'Scheduled',
        complianceAccepted: !input.requireCompliance,
        safetyAccepted: !input.requireSafetyBriefing,
        source: 'Invitation',
        notes: input.instructions,
        createdAt: now,
        updatedAt: now,
      };

      let nextApprovals = s.domain.approvals;
      let nextNotifs = s.domain.notifications;

      if (needsApproval) {
        const approval: Approval = {
          id: uid('app'),
          visitId: visit.id,
          invitationId: invitation.id,
          visitorId: visitor.id,
          siteId: site.id,
          requestedByName: currentActor().name,
          approverEmployeeId: host.id,
          status: 'Pending',
          createdAt: now,
        };
        nextApprovals = [approval, ...nextApprovals];
        nextNotifs = appendNotification(
          nextNotifs,
          'Approvals',
          `Approbation requise — ${visitor.firstName} ${visitor.lastName}`,
          `Invitation ${invCode} sur ${site.name} en attente de validation.`,
          site.id,
          'approval',
          approval.id,
          '/app/approvals'
        );
      } else {
        nextNotifs = appendNotification(
          nextNotifs,
          'Invitations',
          `Invitation préparée — ${visitor.firstName} ${visitor.lastName}`,
          `Code ${invCode} généré localement pour le ${input.scheduledDate} à ${input.scheduledTime}.`,
          site.id,
          'invitation',
          invitation.id,
          `/app/invitations/${invitation.id}`
        );
      }

      const nextDomain: DomainState = {
        ...s.domain,
        invitations: [invitation, ...s.domain.invitations],
        visits: input.saveAsDraft ? s.domain.visits : [visit, ...s.domain.visits],
        approvals: nextApprovals,
        notifications: nextNotifs,
        activityLogs: appendLog(
          s.domain.activityLogs,
          'INVITATION_CREATED',
          'Invitation',
          invCode,
          `Invitation préparée pour ${visitor.firstName} ${visitor.lastName} chez ${host.firstName} ${host.lastName}.`,
          site.id
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.createInvitation(input), 'Erreur création invitation');
      return { ok: true, data: { invitation, visit } };
    },

    confirmInvitationByVisitor: (code) => {
      const s = get();
      const inv = s.domain.invitations.find((i) => i.code.toLowerCase() === code.toLowerCase());
      if (!inv) return { ok: false, error: 'Code invitation introuvable.' };
      if (inv.status === 'Cancelled' || inv.status === 'Rejected' || inv.status === 'Expired') {
        return { ok: false, error: `Cette invitation est dans l’état "${inv.status}".` };
      }
      const now = new Date().toISOString();
      const nextStatus = inv.status === 'Approved' || inv.status === 'Draft' ? 'Prepared' : inv.status;
      const nextInvitations = s.domain.invitations.map((i) =>
        i.id === inv.id
          ? { ...i, status: nextStatus, confirmedByVisitorAt: now, updatedAt: now }
          : i
      );
      const nextVisits = s.domain.visits.map((v) =>
        v.invitationId === inv.id
          ? { ...v, complianceAccepted: true, safetyAccepted: true, updatedAt: now }
          : v
      );
      const updated = nextInvitations.find((i) => i.id === inv.id)!;
      const nextDomain: DomainState = {
        ...s.domain,
        invitations: nextInvitations,
        visits: nextVisits,
        activityLogs: appendLog(
          s.domain.activityLogs,
          'INVITATION_CONFIRMED_VISITOR',
          'Invitation',
          inv.code,
          `Pré-enregistrement confirmé par le visiteur via lien de confirmation.`,
          inv.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      return { ok: true, data: updated };
    },

    cancelInvitation: (invitationId) => {
      const s = get();
      const inv = s.domain.invitations.find((i) => i.id === invitationId);
      if (!inv) return { ok: false, error: 'Invitation introuvable.' };
      const check = canTransitionInvitation(inv.status, 'Cancelled');
      if (!check.ok) return check;
      const now = new Date().toISOString();
      const nextDomain: DomainState = {
        ...s.domain,
        invitations: s.domain.invitations.map((i) =>
          i.id === invitationId ? { ...i, status: 'Cancelled', updatedAt: now } : i
        ),
        visits: s.domain.visits.map((v) =>
          v.invitationId === invitationId && v.status !== 'Checked-in' && v.status !== 'Checked-out'
            ? { ...v, status: 'Cancelled', updatedAt: now }
            : v
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'INVITATION_CANCELLED',
          'Invitation',
          inv.code,
          `Invitation ${inv.code} annulée.`,
          inv.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.cancelInvitation(invitationId), 'Erreur annulation invitation');
      return { ok: true };
    },

    duplicateInvitation: (invitationId) => {
      const s = get();
      const inv = s.domain.invitations.find((i) => i.id === invitationId);
      if (!inv) return { ok: false, error: 'Invitation introuvable.' };
      const res = get().createInvitationAndVisit({
        visitorId: inv.visitorId,
        hostEmployeeId: inv.hostEmployeeId,
        siteId: inv.siteId,
        buildingId: inv.buildingId,
        allowedZoneIds: inv.allowedZoneIds,
        purposeId: inv.purposeId,
        scheduledDate: DEMO_TODAY,
        scheduledTime: inv.scheduledTime,
        durationMinutes: inv.durationMinutes,
        instructions: inv.instructions,
        requireCompliance: inv.requireCompliance,
        requireSafetyBriefing: inv.requireSafetyBriefing,
        templateName: inv.templateName,
      });
      if (!res.ok || !res.data) return { ok: false, error: res.error };
      syncWithApi(() => ayoApi.duplicateInvitation(invitationId), 'Erreur duplication invitation');
      return { ok: true, data: res.data.invitation };
    },

    decideApproval: (approvalId, decision, reason) => {
      const s = get();
      const approval = s.domain.approvals.find((a) => a.id === approvalId);
      if (!approval) return { ok: false, error: 'Demande introuvable.' };
      if (approval.status !== 'Pending') {
        return { ok: false, error: 'Cette demande a déjà été traitée et ne peut pas être revalidée.' };
      }

      const now = new Date().toISOString();
      const nextVisitStatus = decision === 'Approved' ? 'Approved' : 'Rejected';
      const nextInvStatus = decision === 'Approved' ? 'Prepared' : 'Rejected';

      if (approval.visitId) {
        const visit = s.domain.visits.find((v) => v.id === approval.visitId);
        if (visit) {
          const check = canTransitionVisit(visit.status, nextVisitStatus);
          if (!check.ok) return check;
        }
      }

      const visitor = s.domain.visitors.find((v) => v.id === approval.visitorId);
      const visitorName = visitor ? `${visitor.firstName} ${visitor.lastName}` : approval.visitorId;

      const nextDomain: DomainState = {
        ...s.domain,
        approvals: s.domain.approvals.map((a) =>
          a.id === approvalId
            ? { ...a, status: decision, decisionReason: reason?.trim() || undefined, decidedAt: now }
            : a
        ),
        visits: s.domain.visits.map((v) =>
          v.id === approval.visitId
            ? {
                ...v,
                status: nextVisitStatus,
                rejectionReason: decision === 'Rejected' ? reason : undefined,
                updatedAt: now,
              }
            : v
        ),
        invitations: s.domain.invitations.map((i) =>
          i.id === approval.invitationId ? { ...i, status: nextInvStatus, updatedAt: now } : i
        ),
        notifications: appendNotification(
          s.domain.notifications,
          'Approvals',
          decision === 'Approved'
            ? `Visite approuvée — ${visitorName}`
            : `Visite refusée — ${visitorName}`,
          decision === 'Approved'
            ? `La demande a été validée par ${currentActor().name}.`
            : `Motif : ${reason || 'Non précisé'}.`,
          approval.siteId,
          'visit',
          approval.visitId,
          approval.visitId ? `/app/visits/${approval.visitId}` : '/app/approvals'
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          decision === 'Approved' ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED',
          'Approval',
          approval.id,
          `${decision} pour ${visitorName}${reason ? ` (${reason})` : ''}.`,
          approval.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.decideApproval(approvalId, decision, reason), 'Erreur décision approbation');
      return { ok: true };
    },

    performCheckIn: ({
      visitId,
      badgeId,
      checkInTime,
      overrideSiteMismatch,
      allowWithoutBadge,
      complianceAccepted,
      safetyAccepted,
    }) => {
      const s = get();
      const visit = s.domain.visits.find((v) => v.id === visitId);
      if (!visit) return { ok: false, error: 'Visite introuvable.' };

      const visitor = s.domain.visitors.find((v) => v.id === visit.visitorId);
      if (!visitor) return { ok: false, error: 'Visiteur introuvable.' };

      if (visit.status === 'Checked-in') {
        return { ok: false, error: 'Ce visiteur est déjà enregistré comme présent sur site.' };
      }

      const restriction = isVisitorRestrictedForSite(
        visitor.id,
        visit.siteId,
        s.domain.restrictions,
        DEMO_TODAY
      );
      if (restriction) {
        return {
          ok: false,
          error: `Accès refusé : restriction de sécurité active (${restriction.reason}).`,
        };
      }

      if (visit.status === 'Pending Approval') {
        return {
          ok: false,
          error: 'Check-in impossible : une approbation est toujours en attente.',
        };
      }

      if (s.activeSiteId !== 'all' && s.activeSiteId !== visit.siteId && !overrideSiteMismatch) {
        return {
          ok: false,
          error: 'SITE_MISMATCH: Cette visite est prévue sur un autre site.',
        };
      }

      const check = canTransitionVisit(visit.status, 'Checked-in');
      if (!check.ok) return check;

      const workflow =
        s.domain.workflows.find((w) => w.siteId === visit.siteId) ||
        s.domain.workflows.find((w) => w.siteId === 'default');

      if (!allowWithoutBadge && workflow?.requireBadgeForCheckIn && !badgeId) {
        return { ok: false, error: 'Veuillez attribuer un badge disponible pour finaliser le check-in.' };
      }

      let nextBadges = s.domain.badges;
      if (badgeId) {
        const badge = s.domain.badges.find((b) => b.id === badgeId);
        if (!badge) return { ok: false, error: 'Badge sélectionné introuvable.' };
        const badgeCheck = canTransitionBadge(badge.status, 'Assigned');
        if (!badgeCheck.ok) {
          return { ok: false, error: `Badge ${badge.badgeNumber} indisponible (${badge.status}).` };
        }
        nextBadges = s.domain.badges.map((b) =>
          b.id === badgeId
            ? {
                ...b,
                status: 'Assigned',
                assignedVisitorId: visitor.id,
                assignedVisitId: visit.id,
                assignedAt: new Date().toISOString(),
                returnedAt: undefined,
              }
            : b
        );
      }

      const now = new Date().toISOString();
      const arrivalIso = combineDateAndTimeIso(visit.scheduledDate || DEMO_TODAY, checkInTime);
      const arrivalHm = arrivalIso.slice(11, 16);
      const updatedVisit: Visit = {
        ...visit,
        status: 'Checked-in',
        actualCheckInAt: arrivalIso,
        badgeId: badgeId || visit.badgeId,
        complianceAccepted: complianceAccepted ?? visit.complianceAccepted,
        safetyAccepted: safetyAccepted ?? visit.safetyAccepted,
        updatedAt: now,
      };

      const nextInvitations = visit.invitationId
        ? s.domain.invitations.map((i) =>
            i.id === visit.invitationId ? { ...i, status: 'Used' as const, updatedAt: now } : i
          )
        : s.domain.invitations;

      const host = s.domain.employees.find((e) => e.id === visit.hostEmployeeId);
      const badgeObj = badgeId ? s.domain.badges.find((b) => b.id === badgeId) : undefined;

      const nextDomain: DomainState = {
        ...s.domain,
        visits: s.domain.visits.map((v) => (v.id === visit.id ? updatedVisit : v)),
        invitations: nextInvitations,
        badges: nextBadges,
        notifications: appendNotification(
          s.domain.notifications,
          'Arrivals',
          `Visiteur arrivé — ${visitor.firstName} ${visitor.lastName}`,
          `${host ? `Hôte notifié (simulation) : ${host.firstName} ${host.lastName}. ` : ''}${
            badgeObj ? `Badge ${badgeObj.badgeNumber} attribué.` : ''
          }`,
          visit.siteId,
          'visit',
          visit.id,
          '/app/reception/live-visitors'
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'VISIT_CHECKIN',
          'Visit',
          visit.code,
          `Check-in de ${visitor.firstName} ${visitor.lastName} à ${arrivalHm}${badgeObj ? ` avec badge ${badgeObj.badgeNumber}` : ''}.`,
          visit.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.checkIn(visitId, {
        badgeId,
        overrideSiteMismatch: !!overrideSiteMismatch,
        allowWithoutBadge: !!allowWithoutBadge,
        complianceAccepted: !!complianceAccepted,
        safetyAccepted: !!safetyAccepted,
      }), 'Erreur check-in');
      return { ok: true, data: updatedVisit };
    },

    createWalkInVisit: (input) => {
      const s = get();
      const visitor = s.domain.visitors.find((v) => v.id === input.visitorId);
      const host = s.domain.employees.find((e) => e.id === input.hostEmployeeId);
      if (!visitor || !host) return { ok: false, error: 'Visiteur ou hôte invalide.' };

      const restriction = isVisitorRestrictedForSite(
        visitor.id,
        input.siteId,
        s.domain.restrictions,
        DEMO_TODAY
      );
      if (restriction) {
        return {
          ok: false,
          error: `Visiteur restreint : ${restriction.reason}`,
        };
      }

      const workflow =
        s.domain.workflows.find((w) => w.siteId === input.siteId) ||
        s.domain.workflows.find((w) => w.siteId === 'default');
      const needsApproval = Boolean(workflow?.requireApprovalForWalkIn);

      const now = new Date().toISOString();
      const walkInHm =
        input.checkInTime && /^\d{2}:\d{2}$/.test(input.checkInTime)
          ? input.checkInTime
          : getCurrentTimeHm();
      const trimmedOut = input.checkOutTime?.trim();
      if (trimmedOut) {
        const inIso = combineDateAndTimeIso(DEMO_TODAY, walkInHm);
        const outIso = combineDateAndTimeIso(DEMO_TODAY, trimmedOut);
        if (new Date(outIso).getTime() < new Date(inIso).getTime()) {
          return {
            ok: false,
            error: 'L’heure de sortie ne peut pas être antérieure à l’heure d’arrivée.',
          };
        }
      }
      const vstCode = `VST-2026-${Math.floor(1000 + Math.random() * 8999)}`;
      const visit: Visit = {
        id: uid('vst'),
        code: vstCode,
        visitorId: visitor.id,
        hostEmployeeId: host.id,
        siteId: input.siteId,
        buildingId: input.buildingId,
        zoneId: input.zoneId,
        purposeId: input.purposeId,
        visitorTypeId: visitor.visitorTypeId,
        scheduledDate: DEMO_TODAY,
        scheduledTime: walkInHm,
        expectedDurationMinutes: input.durationMinutes,
        status: needsApproval ? 'Pending Approval' : 'Scheduled',
        complianceAccepted: input.complianceAccepted,
        safetyAccepted: input.safetyAccepted,
        source: 'WalkIn',
        notes: input.notes,
        createdAt: now,
        updatedAt: now,
      };

      let nextApprovals = s.domain.approvals;
      if (needsApproval) {
        nextApprovals = [
          {
            id: uid('app'),
            visitId: visit.id,
            visitorId: visitor.id,
            siteId: input.siteId,
            requestedByName: currentActor().name,
            approverEmployeeId: host.id,
            status: 'Pending',
            createdAt: now,
          },
          ...nextApprovals,
        ];
      }

      const nextDomain: DomainState = {
        ...s.domain,
        visits: [visit, ...s.domain.visits],
        approvals: nextApprovals,
        activityLogs: appendLog(
          s.domain.activityLogs,
          'WALKIN_CREATED',
          'Visit',
          visit.code,
          `Visite spontanée créée pour ${visitor.firstName} ${visitor.lastName}.`,
          input.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });

      if (getAccessToken()) {
        syncWithApi(() => ayoApi.createWalkIn(input), 'Erreur création visite spontanée');
        return { ok: true, data: visit };
      }

      if (input.immediateCheckIn && !needsApproval) {
        const ciRes = get().performCheckIn({
          visitId: visit.id,
          badgeId: input.badgeId,
          checkInTime: walkInHm,
          overrideSiteMismatch: true,
          allowWithoutBadge: true,
          complianceAccepted: input.complianceAccepted,
          safetyAccepted: input.safetyAccepted,
        });
        if (ciRes.ok && trimmedOut) {
          return get().performCheckOut({
            visitId: visit.id,
            badgeReturned: true,
            badgeCondition: 'Available',
            checkOutTime: trimmedOut,
            notes: input.notes,
          });
        }
        return ciRes;
      }

      return { ok: true, data: visit };
    },

    createWalkInVisitAsync: async (input) => {
      if (!getAccessToken()) {
        return get().createWalkInVisit(input);
      }
      try {
        const created = await ayoApi.createWalkIn(input);
        await get().syncFromBackend();
        return { ok: true, data: created as Visit };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Erreur lors de la création du passage.',
        };
      }
    },

    performCheckOut: ({ visitId, badgeReturned, badgeCondition = 'Available', checkOutTime, notes }) => {
      const s = get();
      const visit = s.domain.visits.find((v) => v.id === visitId);
      if (!visit) return { ok: false, error: 'Visite introuvable.' };
      if (!visit.actualCheckInAt) {
        return { ok: false, error: 'Une visite ne peut pas être clôturée avant son check-in.' };
      }
      const check = canTransitionVisit(visit.status, 'Checked-out');
      if (!check.ok) return check;

      const now = new Date().toISOString();
      const checkInDateYmd = visit.actualCheckInAt.slice(0, 10) || DEMO_TODAY;
      const departureIso = combineDateAndTimeIso(checkInDateYmd, checkOutTime);
      if (new Date(departureIso).getTime() < new Date(visit.actualCheckInAt).getTime()) {
        return {
          ok: false,
          error: 'L’heure de sortie ne peut pas être antérieure à l’heure d’arrivée.',
        };
      }
      const departureHm = departureIso.slice(11, 16);
      const duration = calculateVisitDurationMinutes(visit.actualCheckInAt, departureIso);

      let nextBadges = s.domain.badges;
      let nextIncidents = s.domain.incidents;
      const visitor = s.domain.visitors.find((v) => v.id === visit.visitorId);
      const visitorName = visitor ? `${visitor.firstName} ${visitor.lastName}` : visit.visitorId;

      if (visit.badgeId) {
        if (badgeReturned) {
          nextBadges = s.domain.badges.map((b) =>
            b.id === visit.badgeId
              ? {
                  ...b,
                  status: badgeCondition,
                  assignedVisitorId: undefined,
                  assignedVisitId: undefined,
                  returnedAt: now,
                }
              : b
          );
        } else {
          // Badge NOT returned -> remains Assigned or Lost, and generate security incident
          const targetBadgeStatus: BadgeStatus = badgeCondition === 'Lost' ? 'Lost' : 'Assigned';
          nextBadges = s.domain.badges.map((b) =>
            b.id === visit.badgeId ? { ...b, status: targetBadgeStatus } : b
          );
          const badgeObj = s.domain.badges.find((b) => b.id === visit.badgeId);
          const inc: Incident = {
            id: uid('inc'),
            code: `INC-2026-${Math.floor(100 + Math.random() * 899)}`,
            category: badgeCondition === 'Lost' ? 'Badge Lost' : 'Badge Not Returned',
            severity: 'Medium',
            siteId: visit.siteId,
            zoneId: visit.zoneId,
            visitorId: visit.visitorId,
            visitId: visit.id,
            description: `Check-out effectué sans restitution du badge ${badgeObj?.badgeNumber || visit.badgeId}.`,
            reportedAt: now,
            reporterName: currentActor().name,
            assigneeName: 'Nadia Benali',
            status: 'Open',
            history: [
              { timestamp: now, actor: currentActor().name, note: 'Signalement automatique au check-out.' },
            ],
          };
          nextIncidents = [inc, ...nextIncidents];
        }
      }

      const updatedVisit: Visit = {
        ...visit,
        status: 'Checked-out',
        actualCheckOutAt: departureIso,
        actualDurationMinutes: duration,
        notes: notes ? `${visit.notes ? visit.notes + ' | ' : ''}${notes}` : visit.notes,
        updatedAt: now,
      };

      const nextDomain: DomainState = {
        ...s.domain,
        visits: s.domain.visits.map((v) => (v.id === visitId ? updatedVisit : v)),
        badges: nextBadges,
        incidents: nextIncidents,
        notifications: appendNotification(
          s.domain.notifications,
          'Departures',
          `Check-out enregistré — ${visitorName}`,
          `Sortie à ${departureHm} · Durée réelle : ${duration} min.${
            visit.badgeId && !badgeReturned ? ' Attention : badge non restitué.' : ''
          }`,
          visit.siteId,
          'visit',
          visit.id,
          `/app/visits/${visit.id}`
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'VISIT_CHECKOUT',
          'Visit',
          visit.code,
          `Départ de ${visitorName} à ${departureHm} après ${duration} min (badge ${
            visit.badgeId ? (badgeReturned ? 'restitué' : 'NON restitué') : 'sans badge'
          }).`,
          visit.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.checkOut(visitId, {
        badgeReturned,
        badgeCondition,
        notes,
      }), 'Erreur check-out');
      return { ok: true, data: updatedVisit };
    },

    correctCheckOutError: (visitId, reason) => {
      const s = get();
      const visit = s.domain.visits.find((v) => v.id === visitId);
      if (!visit) return { ok: false, error: 'Visite introuvable.' };
      const check = canTransitionVisit(visit.status, 'Checked-in', { allowCorrection: true });
      if (!check.ok) return check;
      if (!reason.trim()) return { ok: false, error: 'Un motif de correction est obligatoire.' };

      const now = new Date().toISOString();
      const nextBadges = visit.badgeId
        ? s.domain.badges.map((b) =>
            b.id === visit.badgeId
              ? {
                  ...b,
                  status: 'Assigned' as const,
                  assignedVisitorId: visit.visitorId,
                  assignedVisitId: visit.id,
                  returnedAt: undefined,
                }
              : b
          )
        : s.domain.badges;

      const nextDomain: DomainState = {
        ...s.domain,
        visits: s.domain.visits.map((v) =>
          v.id === visitId
            ? {
                ...v,
                status: 'Checked-in',
                actualCheckOutAt: undefined,
                actualDurationMinutes: undefined,
                notes: `${v.notes ? v.notes + ' | ' : ''}Correction départ : ${reason.trim()}`,
                updatedAt: now,
              }
            : v
        ),
        badges: nextBadges,
        activityLogs: appendLog(
          s.domain.activityLogs,
          'VISIT_CHECKOUT_CORRECTED',
          'Visit',
          visit.code,
          `Correction explicite du check-out : ${reason.trim()}`,
          visit.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.correctCheckOut(visitId, reason.trim()), 'Erreur correction check-out');
      return { ok: true };
    },

    extendVisitDuration: (visitId, extraMinutes) => {
      const s = get();
      const visit = s.domain.visits.find((v) => v.id === visitId);
      if (!visit || visit.status !== 'Checked-in') {
        return { ok: false, error: 'Seule une visite active peut être prolongée.' };
      }
      const now = new Date().toISOString();
      const nextDomain: DomainState = {
        ...s.domain,
        visits: s.domain.visits.map((v) =>
          v.id === visitId
            ? { ...v, expectedDurationMinutes: v.expectedDurationMinutes + extraMinutes, updatedAt: now }
            : v
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'VISIT_EXTENDED',
          'Visit',
          visit.code,
          `Prolongation de ${extraMinutes} minutes accordée.`,
          visit.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.extendVisit(visitId, extraMinutes), 'Erreur prolongation visite');
      return { ok: true };
    },

    cancelVisit: (visitId, reason) => {
      const s = get();
      const visit = s.domain.visits.find((v) => v.id === visitId);
      if (!visit) return { ok: false, error: 'Visite introuvable.' };
      const check = canTransitionVisit(visit.status, 'Cancelled');
      if (!check.ok) return check;
      const now = new Date().toISOString();
      const nextDomain: DomainState = {
        ...s.domain,
        visits: s.domain.visits.map((v) =>
          v.id === visitId
            ? { ...v, status: 'Cancelled', notes: reason || v.notes, updatedAt: now }
            : v
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'VISIT_CANCELLED',
          'Visit',
          visit.code,
          `Visite annulée${reason ? ` : ${reason}` : ''}.`,
          visit.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.cancelVisit(visitId, reason), 'Erreur annulation visite');
      return { ok: true };
    },

    notifyHostSimulated: (visitId) => {
      const s = get();
      const visit = s.domain.visits.find((v) => v.id === visitId);
      if (!visit) return { ok: false, error: 'Visite introuvable.' };
      const host = s.domain.employees.find((e) => e.id === visit.hostEmployeeId);
      const visitor = s.domain.visitors.find((v) => v.id === visit.visitorId);
      const nextDomain: DomainState = {
        ...s.domain,
        notifications: appendNotification(
          s.domain.notifications,
          'Arrivals',
          `Relance hôte simulée — ${host ? `${host.firstName} ${host.lastName}` : 'Hôte'}`,
          `Notification de présence envoyée (simulation locale) pour ${visitor ? `${visitor.firstName} ${visitor.lastName}` : 'le visiteur'}.`,
          visit.siteId,
          'visit',
          visit.id,
          '/app/reception/live-visitors'
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'HOST_NOTIFIED_SIM',
          'Visit',
          visit.code,
          `Relance simulée envoyée à l’hôte ${host?.firstName} ${host?.lastName}.`,
          visit.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      return { ok: true };
    },

    submitKioskRegistration: (input) => {
      const s = get();
      const trimmedEmail = input.email.trim().toLowerCase();
      const trimmedPhone = input.phone.trim();
      const existing = s.domain.visitors.find((v) => {
        if (trimmedEmail && v.email.trim().toLowerCase() === trimmedEmail) {
          return true;
        }
        return (
          v.firstName.trim().toLowerCase() === input.firstName.trim().toLowerCase() &&
          v.lastName.trim().toLowerCase() === input.lastName.trim().toLowerCase() &&
          Boolean(trimmedPhone) &&
          v.phone.trim() === trimmedPhone
        );
      });
      let visitorId = existing?.id;

      if (!visitorId) {
        const res = get().createVisitor({
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          email: input.email.trim(),
          phoneCountryCode: input.phoneCountryCode,
          phone: input.phone.trim(),
          organization: input.organization.trim(),
          jobTitle: '',
          visitorTypeId: 'vt-client',
          documentType: 'NONE',
          status: 'Active',
          preferredLanguage: s.language,
        });
        if (!res.ok || !res.data) return { ok: false, error: res.error };
        visitorId = res.data.id;
      }

      const restriction = isVisitorRestrictedForSite(
        visitorId,
        input.siteId,
        get().domain.restrictions,
        DEMO_TODAY
      );
      if (restriction) {
        return {
          ok: false,
          error: 'KIOSK_ASSISTANCE_REQUIRED: Veuillez contacter l’accueil pour finaliser votre enregistrement.',
        };
      }

      const bld = get().domain.buildings.find((b) => b.siteId === input.siteId);
      const now = new Date().toISOString();
      const vstCode = `VST-2026-${Math.floor(1000 + Math.random() * 8999)}`;
      const purpose = get().domain.visitPurposes.find((p) => p.id === input.purposeId);
      const host = get().domain.employees.find((e) => e.id === input.hostEmployeeId);

      const visit: Visit = {
        id: uid('vst'),
        code: vstCode,
        visitorId,
        hostEmployeeId: input.hostEmployeeId,
        siteId: input.siteId,
        buildingId: bld?.id || '',
        purposeId: input.purposeId,
        visitorTypeId: existing?.visitorTypeId || 'vt-client',
        scheduledDate: DEMO_TODAY,
        scheduledTime: new Date().toISOString().slice(11, 16),
        expectedDurationMinutes: purpose?.defaultDurationMinutes || 60,
        status: 'Pending Approval',
        complianceAccepted: input.complianceAccepted,
        safetyAccepted: input.complianceAccepted,
        source: 'Kiosk',
        notes: 'Enregistrement autonome via Borne Kiosk — en attente de validation réception/hôte.',
        createdAt: now,
        updatedAt: now,
      };

      const approval: Approval = {
        id: uid('app'),
        visitId: visit.id,
        visitorId,
        siteId: input.siteId,
        requestedByName: 'Borne Visitor Kiosk',
        approverEmployeeId: input.hostEmployeeId,
        status: 'Pending',
        createdAt: now,
      };

      const nextDomain: DomainState = {
        ...get().domain,
        visits: [visit, ...get().domain.visits],
        approvals: [approval, ...get().domain.approvals],
        notifications: appendNotification(
          get().domain.notifications,
          'Arrivals',
          `Enregistrement Kiosk — ${input.firstName} ${input.lastName}`,
          `Demande pour ${host ? `${host.firstName} ${host.lastName}` : 'hôte'} en attente à la réception.`,
          input.siteId,
          'visit',
          visit.id,
          '/app/reception/queue'
        ),
        activityLogs: appendLog(
          get().domain.activityLogs,
          'KIOSK_REGISTRATION',
          'Visit',
          visit.code,
          `Demande Kiosk soumise par ${input.firstName} ${input.lastName} (${input.organization}).`,
          input.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      return { ok: true, data: visit };
    },

    createBadge: (input) => {
      const exists = get().domain.badges.some(
        (b) => b.badgeNumber.toLowerCase() === input.badgeNumber.trim().toLowerCase()
      );
      if (exists) return { ok: false, error: 'Ce numéro de badge existe déjà.' };
      const badge: Badge = {
        id: uid('bdg'),
        badgeNumber: input.badgeNumber.trim().toUpperCase(),
        templateId: input.templateId,
        siteId: input.siteId,
        status: 'Available',
      };
      set((s) => {
        const nextDomain = {
          ...s.domain,
          badges: [badge, ...s.domain.badges],
          activityLogs: appendLog(
            s.domain.activityLogs,
            'BADGE_CREATED',
            'Badge',
            badge.badgeNumber,
            `Badge ${badge.badgeNumber} ajouté à l’inventaire.`,
            badge.siteId
          ),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createBadge(input), 'Erreur création badge');
      return { ok: true, data: badge };
    },

    updateBadgeStatus: (badgeId, nextStatus, notes) => {
      const s = get();
      const badge = s.domain.badges.find((b) => b.id === badgeId);
      if (!badge) return { ok: false, error: 'Badge introuvable.' };
      const check = canTransitionBadge(badge.status, nextStatus);
      if (!check.ok) return check;
      const now = new Date().toISOString();
      const clearAssignment = nextStatus === 'Available' || nextStatus === 'Disabled';
      const nextDomain: DomainState = {
        ...s.domain,
        badges: s.domain.badges.map((b) =>
          b.id === badgeId
            ? {
                ...b,
                status: nextStatus,
                notes: notes ?? b.notes,
                assignedVisitorId: clearAssignment ? undefined : b.assignedVisitorId,
                assignedVisitId: clearAssignment ? undefined : b.assignedVisitId,
                returnedAt: nextStatus === 'Available' ? now : b.returnedAt,
              }
            : b
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'BADGE_STATUS_CHANGED',
          'Badge',
          badge.badgeNumber,
          `Badge ${badge.badgeNumber} passé à ${nextStatus}.`,
          badge.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.updateBadgeStatus(badgeId, nextStatus, notes), 'Erreur statut badge');
      return { ok: true };
    },

    updateBadgeTemplate: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          badgeTemplates: s.domain.badgeTemplates.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateBadgeTemplate(id, get().domain.badgeTemplates.find((t) => t.id === id) ?? patch), 'Erreur modèle badge');
      return { ok: true };
    },

    createEmployee: (input) => {
      const emp: Employee = { ...input, id: uid('emp') };
      set((s) => {
        const nextDomain = {
          ...s.domain,
          employees: [emp, ...s.domain.employees],
          activityLogs: appendLog(
            s.domain.activityLogs,
            'EMPLOYEE_CREATED',
            'Employee',
            emp.id,
            `Collaborateur ${emp.firstName} ${emp.lastName} ajouté.`,
            emp.siteId
          ),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createEmployee(input), 'Erreur création collaborateur');
      return { ok: true, data: emp };
    },

    updateEmployee: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          employees: s.domain.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateEmployee(id, get().domain.employees.find((e) => e.id === id) ?? patch), 'Erreur mise à jour collaborateur');
      return { ok: true };
    },

    createSite: (input) => {
      const site: Site = { ...input, id: uid('site') };
      set((s) => {
        const nextDomain = {
          ...s.domain,
          sites: [...s.domain.sites, site],
          activityLogs: appendLog(s.domain.activityLogs, 'SITE_CREATED', 'Site', site.code, `Site ${site.name} créé.`, site.id),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createSite(input), 'Erreur création site');
      return { ok: true, data: site };
    },

    updateSite: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          sites: s.domain.sites.map((st) => (st.id === id ? { ...st, ...patch } : st)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateSite(id, get().domain.sites.find((st) => st.id === id) ?? patch), 'Erreur mise à jour site');
      return { ok: true };
    },

    deleteSite: (id) => {
      const s = get();
      if (s.domain.buildings.some((b) => b.siteId === id)) {
        return { ok: false, error: 'Suppression refusée : ce site contient des bâtiments actifs.' };
      }
      if (s.domain.visits.some((v) => v.siteId === id)) {
        return { ok: false, error: 'Suppression refusée : des visites historiques référencent ce site.' };
      }
      set((st) => {
        const nextDomain = { ...st.domain, sites: st.domain.sites.filter((x) => x.id !== id) };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.deleteSite(id), 'Erreur suppression site');
      return { ok: true };
    },

    createBuilding: (input) => {
      const s = get();
      if (!s.domain.sites.some((st) => st.id === input.siteId)) {
        return { ok: false, error: 'Site parent introuvable.' };
      }
      const bld: Building = { ...input, id: uid('bld') };
      const nextDomain = { ...s.domain, buildings: [...s.domain.buildings, bld] };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.createBuilding(input), 'Erreur création bâtiment');
      return { ok: true, data: bld };
    },

    deleteBuilding: (id) => {
      const s = get();
      if (s.domain.floors.some((f) => f.buildingId === id)) {
        return { ok: false, error: 'Suppression refusée : ce bâtiment contient des étages.' };
      }
      if (s.domain.visits.some((v) => v.buildingId === id)) {
        return { ok: false, error: 'Suppression refusée : des visites référencent ce bâtiment.' };
      }
      const nextDomain = { ...s.domain, buildings: s.domain.buildings.filter((b) => b.id !== id) };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.deleteBuilding(id), 'Erreur suppression bâtiment');
      return { ok: true };
    },

    createFloor: (input) => {
      const s = get();
      if (!s.domain.buildings.some((b) => b.id === input.buildingId)) {
        return { ok: false, error: 'Bâtiment parent introuvable.' };
      }
      const floor: Floor = { ...input, id: uid('flr') };
      const nextDomain = { ...s.domain, floors: [...s.domain.floors, floor] };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.createFloor(input), 'Erreur création étage');
      return { ok: true, data: floor };
    },

    createZone: (input) => {
      const s = get();
      if (!s.domain.floors.some((f) => f.id === input.floorId)) {
        return { ok: false, error: 'Étage parent introuvable.' };
      }
      const zone: Zone = { ...input, id: uid('zn') };
      const nextDomain = { ...s.domain, zones: [...s.domain.zones, zone] };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.createZone(input), 'Erreur création zone');
      return { ok: true, data: zone };
    },

    createReceptionDesk: (input) => {
      const desk: ReceptionDesk = { ...input, id: uid('desk') };
      set((s) => {
        const nextDomain = { ...s.domain, receptionDesks: [...s.domain.receptionDesks, desk] };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createDesk(input), 'Erreur création comptoir');
      return { ok: true, data: desk };
    },

    createRestriction: (input) => {
      const s = get();
      const visitor = s.domain.visitors.find((v) => v.id === input.visitorId);
      if (!visitor) return { ok: false, error: 'Visiteur introuvable.' };
      const now = new Date().toISOString();
      const rst: AccessRestriction = {
        id: uid('rst'),
        visitorId: visitor.id,
        visitorName: `${visitor.firstName} ${visitor.lastName}`,
        reason: input.reason.trim(),
        startDate: input.startDate,
        endDate: input.endDate,
        scope: input.scope,
        siteId: input.scope === 'Site Specific' ? input.siteId : undefined,
        active: true,
        createdBy: currentActor().name,
        createdAt: now,
      };
      const nextDomain: DomainState = {
        ...s.domain,
        restrictions: [rst, ...s.domain.restrictions],
        visitors: s.domain.visitors.map((v) =>
          v.id === visitor.id ? { ...v, status: 'Restricted', updatedAt: now } : v
        ),
        notifications: appendNotification(
          s.domain.notifications,
          'Security',
          `Restriction créée — ${rst.visitorName}`,
          rst.reason,
          rst.siteId,
          'visitor',
          visitor.id,
          '/app/security/restrictions'
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'RESTRICTION_CREATED',
          'AccessRestriction',
          rst.id,
          `Restriction d’accès activée pour ${rst.visitorName} : ${rst.reason}`,
          rst.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.createRestriction(input), 'Erreur création restriction');
      return { ok: true, data: rst };
    },

    toggleRestriction: (id) => {
      const s = get();
      const rst = s.domain.restrictions.find((r) => r.id === id);
      if (!rst) return { ok: false, error: 'Restriction introuvable.' };
      const nextActive = !rst.active;
      const nextDomain: DomainState = {
        ...s.domain,
        restrictions: s.domain.restrictions.map((r) => (r.id === id ? { ...r, active: nextActive } : r)),
        visitors: s.domain.visitors.map((v) =>
          v.id === rst.visitorId ? { ...v, status: nextActive ? 'Restricted' : 'Active' } : v
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          nextActive ? 'RESTRICTION_ENABLED' : 'RESTRICTION_DISABLED',
          'AccessRestriction',
          id,
          `Restriction ${nextActive ? 'réactivée' : 'levée'} pour ${rst.visitorName}.`,
          rst.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.toggleRestriction(id), 'Erreur bascule restriction');
      return { ok: true };
    },

    createIncident: (input) => {
      const s = get();
      const now = new Date().toISOString();
      const actor = currentActor();
      const inc: Incident = {
        id: uid('inc'),
        code: `INC-2026-${Math.floor(100 + Math.random() * 899)}`,
        category: input.category,
        severity: input.severity,
        siteId: input.siteId,
        zoneId: input.zoneId,
        visitorId: input.visitorId,
        visitId: input.visitId,
        description: input.description.trim(),
        reportedAt: now,
        reporterName: actor.name,
        assigneeName: input.assigneeName || 'Nadia Benali',
        status: 'Open',
        history: [{ timestamp: now, actor: actor.name, note: 'Incident déclaré.' }],
      };
      const nextDomain: DomainState = {
        ...s.domain,
        incidents: [inc, ...s.domain.incidents],
        notifications: appendNotification(
          s.domain.notifications,
          'Security',
          `Nouvel incident ${inc.code} (${inc.severity})`,
          inc.description,
          inc.siteId,
          'incident',
          inc.id,
          '/app/security/incidents'
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'INCIDENT_CREATED',
          'Incident',
          inc.code,
          `[${inc.severity}] ${inc.category} : ${inc.description}`,
          inc.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.createIncident(input), 'Erreur création incident');
      return { ok: true, data: inc };
    },

    transitionIncidentStatus: (id, nextStatus, note) => {
      const s = get();
      const inc = s.domain.incidents.find((i) => i.id === id);
      if (!inc) return { ok: false, error: 'Incident introuvable.' };
      const check = canTransitionIncident(inc.status, nextStatus);
      if (!check.ok) return check;
      const now = new Date().toISOString();
      const actor = currentActor();
      const nextDomain: DomainState = {
        ...s.domain,
        incidents: s.domain.incidents.map((i) =>
          i.id === id
            ? {
                ...i,
                status: nextStatus,
                history: [
                  ...i.history,
                  { timestamp: now, actor: actor.name, note: note || `Statut passé à ${nextStatus}.` },
                ],
              }
            : i
        ),
        activityLogs: appendLog(
          s.domain.activityLogs,
          'INCIDENT_UPDATED',
          'Incident',
          inc.code,
          `Incident ${inc.code} -> ${nextStatus}.`,
          inc.siteId
        ),
      };
      persistDomain(nextDomain);
      set({ domain: nextDomain });
      syncWithApi(() => ayoApi.transitionIncident(id, nextStatus, note), 'Erreur transition incident');
      return { ok: true };
    },

    markNotificationRead: (id, read) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          notifications: s.domain.notifications.map((n) => (n.id === id ? { ...n, read } : n)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.markNotificationRead(id, read), 'Erreur notification');
    },

    markAllNotificationsRead: () => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          notifications: s.domain.notifications.map((n) => ({ ...n, read: true })),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.markAllNotificationsRead(), 'Erreur notifications');
    },

    updateCompanySettings: (patch) => {
      set((s) => {
        const nextDomain = { ...s.domain, companySettings: { ...s.domain.companySettings, ...patch } };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateCompanySettings(get().domain.companySettings), 'Erreur paramètres société');
    },

    updatePrivacySettings: (patch) => {
      set((s) => {
        const nextDomain = { ...s.domain, privacySettings: { ...s.domain.privacySettings, ...patch } };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updatePrivacySettings(get().domain.privacySettings), 'Erreur paramètres confidentialité');
    },

    updateNotificationPreferences: (patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          notificationPreferences: { ...s.domain.notificationPreferences, ...patch },
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateNotificationPreferences(get().domain.notificationPreferences), 'Erreur préférences notifications');
    },

    createVisitorType: (input) => {
      const vt: VisitorType = { ...input, id: uid('vt') };
      set((s) => {
        const nextDomain = { ...s.domain, visitorTypes: [...s.domain.visitorTypes, vt] };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createVisitorType(input), 'Erreur création type visiteur');
      return { ok: true, data: vt };
    },

    updateVisitorType: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          visitorTypes: s.domain.visitorTypes.map((vt) => (vt.id === id ? { ...vt, ...patch } : vt)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateVisitorType(id, get().domain.visitorTypes.find((t) => t.id === id) ?? patch), 'Erreur mise à jour type visiteur');
    },

    createVisitPurpose: (input) => {
      const pur: VisitPurpose = { ...input, id: uid('pur') };
      set((s) => {
        const nextDomain = { ...s.domain, visitPurposes: [...s.domain.visitPurposes, pur] };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createVisitPurpose(input), 'Erreur création motif');
      return { ok: true, data: pur };
    },

    updateVisitPurpose: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          visitPurposes: s.domain.visitPurposes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateVisitPurpose(id, get().domain.visitPurposes.find((p) => p.id === id) ?? patch), 'Erreur mise à jour motif');
    },

    updateWorkflow: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          workflows: s.domain.workflows.map((w) => (w.id === id ? { ...w, ...patch } : w)),
          activityLogs: appendLog(
            s.domain.activityLogs,
            'WORKFLOW_UPDATED',
            'Workflow',
            id,
            `Règles de workflow mises à jour.`
          ),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.updateWorkflow(id, get().domain.workflows.find((w) => w.id === id) ?? patch), 'Erreur workflow');
    },

    createUser: (input) => {
      const u: User = { ...input, id: uid('usr'), organizationId: get().domain.organization.id };
      set((s) => {
        const nextDomain = { ...s.domain, users: [u, ...s.domain.users] };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.createUser({ ...input, password: 'TempChangeMe!2026' }), 'Erreur création utilisateur');
      return { ok: true, data: u };
    },

    createUserAsync: async (input) => {
      if (!getAccessToken()) {
        const { password: _password, ...offlineInput } = input;
        return get().createUser(offlineInput);
      }
      try {
        const { password, ...rest } = input;
        const created = await ayoApi.createUser({
          ...rest,
          password: password?.trim() || 'TempChangeMe!2026',
        });
        await get().syncFromBackend();
        return { ok: true, data: created as User };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Erreur lors de la création de l’utilisateur.',
        };
      }
    },

    updateUser: (id, patch) => {
      set((s) => {
        const nextDomain = {
          ...s.domain,
          users: s.domain.users.map((u) => (u.id === id ? { ...u, ...patch } : u)),
        };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      const updatedUser = get().domain.users.find((u) => u.id === id);
      if (updatedUser) syncWithApi(() => ayoApi.updateUser(id, updatedUser), 'Erreur mise à jour utilisateur');
    },

    toggleRolePermission: (roleId, permission) => {
      set((s) => {
        const nextRoles = s.domain.roles.map((r) => {
          if (r.id !== roleId) return r;
          const exists = r.permissions.includes(permission);
          return {
            ...r,
            permissions: exists
              ? r.permissions.filter((p) => p !== permission)
              : [...r.permissions, permission],
          };
        });
        const nextDomain = { ...s.domain, roles: nextRoles };
        persistDomain(nextDomain);
        return { domain: nextDomain };
      });
      syncWithApi(() => ayoApi.toggleRolePermission(roleId, permission), 'Erreur permission rôle');
    },
  };
});
