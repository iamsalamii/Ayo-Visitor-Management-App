import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MonitorSmartphone,
  Moon,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Permission, RoleId } from '../../core/domain/types';
import { t } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { BrandLogo } from '../../shared/components/BrandLogo';
import { Button, ConfirmDialog, Select } from '../../shared/components/UI';

interface NavItem {
  labelKey: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
  badgeCount?: number;
}

interface NavGroup {
  groupKey: string;
  items: NavItem[];
}

export function BackOfficeLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { activeUser, activeRoleName, accessibleSites, can } = usePermissions();

  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const setActiveSiteId = useAppStore((s) => s.setActiveSiteId);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const switchRoleDemo = useAppStore((s) => s.switchRoleDemo);
  const logout = useAppStore((s) => s.logout);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [showAdvancedNav, setShowAdvancedNav] = useState(false);

  const unreadCount = useMemo(
    () => domain.notifications.filter((n) => !n.read).length,
    [domain.notifications]
  );

  const pendingApprovalsCount = useMemo(
    () => domain.approvals.filter((a) => a.status === 'Pending').length,
    [domain.approvals]
  );

  const liveVisitorsCount = useMemo(
    () => domain.visits.filter((v) => v.status === 'Checked-in').length,
    [domain.visits]
  );

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        groupKey: 'nav.overview',
        items: [
          { labelKey: 'nav.dashboard', to: '/app/dashboard', icon: LayoutDashboard },
          { labelKey: 'nav.activity', to: '/app/activity', icon: Activity },
        ],
      },
      {
        groupKey: 'nav.visitors',
        items: [
          { labelKey: 'nav.allVisitors', to: '/app/visitors', icon: Users, permission: 'visitors.view' },
          { labelKey: 'nav.registerVisitor', to: '/app/visitors/new', icon: UserPlus, permission: 'visitors.create' },
          { labelKey: 'nav.visitorCategories', to: '/app/visitors/categories', icon: FileText, permission: 'visitors.view' },
          { labelKey: 'nav.blacklist', to: '/app/visitors/blacklist', icon: ShieldAlert, permission: 'security.view' },
        ],
      },
      {
        groupKey: 'nav.visits',
        items: [
          { labelKey: 'nav.allVisits', to: '/app/visits', icon: CalendarClock, permission: 'visits.view' },
          { labelKey: 'nav.upcomingVisits', to: '/app/visits/upcoming', icon: Clock, permission: 'visits.view' },
          {
            labelKey: 'nav.pendingApprovals',
            to: '/app/approvals',
            icon: CheckSquare,
            permission: 'visits.approve',
            badgeCount: pendingApprovalsCount,
          },
          { labelKey: 'nav.activeVisits', to: '/app/visits/active', icon: UserCheck, permission: 'visits.view' },
          { labelKey: 'nav.completedVisits', to: '/app/visits/completed', icon: ClipboardCheck, permission: 'visits.view' },
        ],
      },
      {
        groupKey: 'nav.invitations',
        items: [
          { labelKey: 'nav.allInvitations', to: '/app/invitations', icon: Mail, permission: 'visits.view' },
          { labelKey: 'nav.createInvitation', to: '/app/invitations/new', icon: UserPlus, permission: 'invitations.create' },
          { labelKey: 'nav.invitationTemplates', to: '/app/invitations/templates', icon: FileText, permission: 'invitations.create' },
        ],
      },
      {
        groupKey: 'nav.reception',
        items: [
          { labelKey: 'nav.checkin', to: '/app/reception/check-in', icon: UserCheck, permission: 'visits.checkin' },
          { labelKey: 'nav.checkout', to: '/app/reception/check-out', icon: LogOut, permission: 'visits.checkout' },
          {
            labelKey: 'nav.liveVisitors',
            to: '/app/reception/live-visitors',
            icon: Users,
            permission: 'visits.view',
            badgeCount: liveVisitorsCount,
          },
          { labelKey: 'nav.receptionQueue', to: '/app/reception/queue', icon: Clock, permission: 'visits.view' },
        ],
      },
      {
        groupKey: 'nav.people',
        items: [
          { labelKey: 'nav.employees', to: '/app/people/employees', icon: Users, permission: 'visits.view' },
          { labelKey: 'nav.hosts', to: '/app/people/hosts', icon: UserCheck, permission: 'visits.view' },
          { labelKey: 'nav.departments', to: '/app/people/departments', icon: Building2, permission: 'sites.view' },
          { labelKey: 'nav.contractors', to: '/app/people/contractors', icon: Users, permission: 'visitors.view' },
        ],
      },
      {
        groupKey: 'nav.badges',
        items: [
          { labelKey: 'nav.badgeInventory', to: '/app/badges/inventory', icon: Award, permission: 'badges.assign' },
          { labelKey: 'nav.badgeAssignment', to: '/app/badges/assignment', icon: UserCheck, permission: 'badges.assign' },
          { labelKey: 'nav.badgeTemplates', to: '/app/badges/templates', icon: FileText, permission: 'badges.manage' },
          { labelKey: 'nav.lostBadges', to: '/app/badges/lost', icon: ShieldAlert, permission: 'badges.assign' },
        ],
      },
      {
        groupKey: 'nav.locations',
        items: [
          { labelKey: 'nav.sites', to: '/app/locations/sites', icon: MapPin, permission: 'sites.view' },
          { labelKey: 'nav.buildings', to: '/app/locations/buildings', icon: Building2, permission: 'sites.view' },
          { labelKey: 'nav.floors', to: '/app/locations/floors', icon: Building2, permission: 'sites.view' },
          { labelKey: 'nav.zones', to: '/app/locations/zones', icon: Shield, permission: 'sites.view' },
          { labelKey: 'nav.desks', to: '/app/locations/desks', icon: MonitorSmartphone, permission: 'sites.view' },
        ],
      },
      {
        groupKey: 'nav.security',
        items: [
          { labelKey: 'nav.securityOverview', to: '/app/security/overview', icon: Shield, permission: 'security.view' },
          { labelKey: 'nav.restrictions', to: '/app/security/restrictions', icon: ShieldAlert, permission: 'security.view' },
          { labelKey: 'nav.incidents', to: '/app/security/incidents', icon: ShieldAlert, permission: 'security.view' },
          { labelKey: 'nav.activityLogs', to: '/app/security/logs', icon: Activity, permission: 'security.view' },
          { labelKey: 'nav.rollCall', to: '/app/security/roll-call', icon: ClipboardCheck, permission: 'security.view' },
        ],
      },
      {
        groupKey: 'nav.analytics',
        items: [
          { labelKey: 'nav.analyticsOverview', to: '/app/analytics', icon: BarChart3, permission: 'reports.view' },
          { labelKey: 'nav.analyticsVisitors', to: '/app/analytics/visitors', icon: Users, permission: 'reports.view' },
          { labelKey: 'nav.analyticsSites', to: '/app/analytics/sites', icon: MapPin, permission: 'reports.view' },
          { labelKey: 'nav.analyticsHosts', to: '/app/analytics/hosts', icon: UserCheck, permission: 'reports.view' },
          { labelKey: 'nav.analyticsDuration', to: '/app/analytics/duration', icon: Clock, permission: 'reports.view' },
          { labelKey: 'nav.analyticsSecurity', to: '/app/analytics/security', icon: Shield, permission: 'reports.view' },
        ],
      },
      {
        groupKey: 'nav.notifications',
        items: [
          {
            labelKey: 'nav.notificationCenter',
            to: '/app/notifications',
            icon: Bell,
            badgeCount: unreadCount,
          },
          { labelKey: 'nav.notificationPrefs', to: '/app/notifications/preferences', icon: Settings },
        ],
      },
      {
        groupKey: 'nav.iam',
        items: [
          { labelKey: 'nav.iamDirectory', to: '/app/iam/directory', icon: UserCheck, permission: 'iam.identities.view' },
          { labelKey: 'nav.iamAuthorization', to: '/app/iam/authorization', icon: Shield, permission: 'iam.authorization.view' },
          { labelKey: 'nav.iamAuth', to: '/app/iam/auth', icon: MonitorSmartphone, permission: 'iam.auth.manage' },
          { labelKey: 'nav.iamGovernance', to: '/app/iam/governance', icon: CheckSquare, permission: 'iam.governance.view' },
          { labelKey: 'nav.iamProvisioningPhysical', to: '/app/iam/provisioning-physical', icon: Settings, permission: 'iam.provisioning.manage' },
        ],
      },
      {
        groupKey: 'nav.administration',
        items: [
          { labelKey: 'nav.companySettings', to: '/app/settings/company', icon: Building2, permission: 'settings.manage' },
          { labelKey: 'nav.users', to: '/app/settings/users', icon: Users, permission: 'users.manage' },
          { labelKey: 'nav.roles', to: '/app/settings/roles', icon: Shield, permission: 'roles.manage' },
          { labelKey: 'nav.visitorConfig', to: '/app/settings/visitor-types', icon: Settings, permission: 'settings.manage' },
          { labelKey: 'nav.workflowConfig', to: '/app/settings/workflows', icon: Settings, permission: 'settings.manage' },
          { labelKey: 'nav.localization', to: '/app/settings/localization', icon: Globe, permission: 'settings.manage' },
          { labelKey: 'nav.privacy', to: '/app/settings/privacy', icon: Shield, permission: 'settings.manage' },
          { labelKey: 'nav.systemPrefs', to: '/app/settings/preferences', icon: Settings },
        ],
      },
    ],
    [pendingApprovalsCount, liveVisitorsCount, unreadCount]
  );

  const visibleNavGroups = useMemo(
    () =>
      navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => !item.permission || can(item.permission)),
        }))
        .filter((group) => group.items.length > 0),
    [navGroups, can]
  );

  const essentialNavItems: NavItem[] = useMemo(
    () =>
      [
        { labelKey: 'nav.dashboard', to: '/app/dashboard', icon: LayoutDashboard },
        { labelKey: 'nav.registerVisitor', to: '/app/visitors/new', icon: UserPlus, permission: 'visitors.create' as Permission },
        { labelKey: 'nav.allVisitors', to: '/app/visitors', icon: Users, permission: 'visitors.view' as Permission },
        { labelKey: 'nav.checkin', to: '/app/reception/check-in', icon: UserCheck, permission: 'visits.checkin' as Permission },
        { labelKey: 'nav.checkout', to: '/app/reception/check-out', icon: LogOut, permission: 'visits.checkout' as Permission },
        {
          labelKey: 'nav.liveVisitors',
          to: '/app/reception/live-visitors',
          icon: Users,
          permission: 'visits.view' as Permission,
          badgeCount: liveVisitorsCount,
        },
        { labelKey: 'nav.analyticsOverview', to: '/app/analytics', icon: BarChart3, permission: 'reports.view' as Permission },
        { labelKey: 'nav.systemPrefs', to: '/app/settings/preferences', icon: Settings },
      ].filter((item) => !item.permission || can(item.permission)),
    [can, liveVisitorsCount]
  );

  const isOnAdvancedRoute = useMemo(() => {
    const essentialPaths = new Set(essentialNavItems.map((i) => i.to));
    return !essentialPaths.has(location.pathname);
  }, [essentialNavItems, location.pathname]);

  const advancedExpanded = showAdvancedNav || isOnAdvancedRoute;

  // Breadcrumbs from pathname
  const breadcrumbs = useMemo(() => {
    const segments = location.pathname.replace(/^\/app\/?/, '').split('/').filter(Boolean);
    return segments.length > 0 ? segments : ['dashboard'];
  }, [location.pathname]);

  // Global search results
  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return { visitors: [], visits: [], invitations: [] };
    return {
      visitors: domain.visitors
        .filter(
          (v) =>
            `${v.firstName} ${v.lastName}`.toLowerCase().includes(q) ||
            v.organization.toLowerCase().includes(q) ||
            v.email.toLowerCase().includes(q)
        )
        .slice(0, 4),
      visits: domain.visits
        .filter((v) => v.code.toLowerCase().includes(q))
        .slice(0, 4),
      invitations: domain.invitations
        .filter((i) => i.code.toLowerCase().includes(q) || i.qrToken.toLowerCase().includes(q))
        .slice(0, 4),
    };
  }, [globalQuery, domain.visitors, domain.visits, domain.invitations]);

  const renderSidebarContent = (isCollapsed: boolean, isDrawer = false) => (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800">
      {/* Brand */}
      <div
        className={`h-16 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 shrink-0 ${
          isCollapsed ? 'px-2 gap-1' : 'px-4 gap-2'
        }`}
      >
        <Link
          to="/app/dashboard"
          className="flex items-center gap-2.5 min-w-0"
          onClick={() => setMobileNavOpen(false)}
        >
          <BrandLogo
            size={isCollapsed ? 'sm' : 'md'}
            showWordmark={!isCollapsed}
            subtitle={!isCollapsed ? 'Accueil & Visiteurs' : undefined}
          />
        </Link>
        {isDrawer ? (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Fermer le menu"
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={isCollapsed ? 'Déplier la navigation' : 'Réduire la navigation'}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Nav Links — Essential first, Advanced collapsed by default */}
      <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-2.5 py-4 space-y-4">
        <div>
          {!isCollapsed && (
            <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500 tracking-wide">
              {language === 'fr' ? 'Essentiel' : 'Essentials'}
            </p>
          )}
          <ul className="space-y-1">
            {essentialNavItems.map((item) => {
              const active =
                location.pathname === item.to ||
                (item.to === '/app/visitors' &&
                  location.pathname.startsWith('/app/visitors/') &&
                  location.pathname !== '/app/visitors/new' &&
                  location.pathname !== '/app/visitors/categories' &&
                  location.pathname !== '/app/visitors/blacklist');
              const Icon = item.icon;
              const label = t(item.labelKey, language);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    title={isCollapsed ? label : undefined}
                    className={`relative flex transition-colors rounded-xl font-medium ${
                      isCollapsed
                        ? 'flex-col items-center justify-center gap-1 px-1.5 py-2 text-center'
                        : 'items-center justify-between gap-2.5 px-3 py-2 text-sm'
                    } ${
                      active
                        ? 'bg-indigo-700 text-white shadow-xs dark:bg-indigo-600 dark:text-white'
                        : 'text-slate-600 hover:bg-indigo-50/70 hover:text-indigo-800 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                    }`}
                  >
                    {isCollapsed ? (
                      <>
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="text-[10px] leading-tight line-clamp-2 w-full">
                          {label}
                        </span>
                        {item.badgeCount !== undefined && item.badgeCount > 0 && (
                          <span
                            className={`absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold flex items-center justify-center tabular-nums ${
                              active
                                ? 'bg-white/25 text-white'
                                : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                            }`}
                          >
                            {item.badgeCount}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{label}</span>
                        </span>
                        {item.badgeCount !== undefined && item.badgeCount > 0 && (
                          <span
                            className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${
                              active
                                ? 'bg-white/20 text-white'
                                : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                            }`}
                          >
                            {item.badgeCount}
                          </span>
                        )}
                      </>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Toggle for Advanced Tools */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowAdvancedNav((v) => !v)}
            aria-expanded={advancedExpanded}
            className={`w-full flex items-center rounded-xl font-semibold text-slate-500 hover:text-indigo-800 hover:bg-indigo-50/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
              isCollapsed
                ? 'flex-col justify-center gap-0.5 px-1.5 py-2 text-[10px]'
                : 'justify-between px-3 py-2 text-xs'
            }`}
          >
            <span>
              {isCollapsed
                ? language === 'fr'
                  ? 'Plus'
                  : 'More'
                : language === 'fr'
                ? 'Plus d’outils'
                : 'More tools'}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${advancedExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {advancedExpanded && (
          <div className="space-y-4">
            {visibleNavGroups
              .filter((g) => g.groupKey !== 'nav.overview')
              .map((group) => (
                <div key={group.groupKey}>
                  {!isCollapsed && (
                    <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500 tracking-wide">
                      {t(group.groupKey, language)}
                    </p>
                  )}
                  <ul className="space-y-1">
                    {group.items.map((item) => {
                      const active =
                        location.pathname === item.to ||
                        (item.to !== '/app/dashboard' &&
                          item.to !== '/app/analytics' &&
                          item.to !== '/app/visitors' &&
                          item.to !== '/app/visits' &&
                          item.to !== '/app/invitations' &&
                          location.pathname.startsWith(item.to + '/'));
                      const Icon = item.icon;
                      const label = t(item.labelKey, language);
                      return (
                        <li key={item.to}>
                          <Link
                            to={item.to}
                            onClick={() => setMobileNavOpen(false)}
                            title={isCollapsed ? label : undefined}
                            className={`relative flex transition-colors rounded-xl font-medium ${
                              isCollapsed
                                ? 'flex-col items-center justify-center gap-1 px-1.5 py-2 text-center'
                                : 'items-center justify-between gap-2.5 px-3 py-2 text-sm'
                            } ${
                              active
                                ? 'bg-indigo-700 text-white shadow-xs dark:bg-indigo-600 dark:text-white'
                                : 'text-slate-600 hover:bg-indigo-50/70 hover:text-indigo-800 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                            }`}
                          >
                            {isCollapsed ? (
                              <>
                                <Icon className="w-4 h-4 shrink-0" />
                                <span className="text-[10px] leading-tight line-clamp-2 w-full">
                                  {label}
                                </span>
                                {item.badgeCount !== undefined && item.badgeCount > 0 && (
                                  <span
                                    className={`absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold flex items-center justify-center tabular-nums ${
                                      active
                                        ? 'bg-white/25 text-white'
                                        : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                    }`}
                                  >
                                    {item.badgeCount}
                                  </span>
                                )}
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <Icon className="w-4 h-4 shrink-0" />
                                  <span className="truncate">{label}</span>
                                </span>
                                {item.badgeCount !== undefined && item.badgeCount > 0 && (
                                  <span
                                    className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${
                                      active
                                        ? 'bg-white/20 text-white'
                                        : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                    }`}
                                  >
                                    {item.badgeCount}
                                  </span>
                                )}
                              </>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
          </div>
        )}
      </nav>

      {/* Kiosk shortcut */}
      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 shrink-0">
        <Link
          to="/kiosk"
          title={isCollapsed ? t('login.openKiosk', language) : undefined}
          className={`flex items-center justify-center w-full rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-indigo-50/60 hover:text-indigo-800 dark:hover:bg-slate-800 transition-colors ${
            isCollapsed ? 'flex-col gap-1 px-1.5 py-2 text-[10px]' : 'gap-2 px-3 py-2.5 text-xs'
          }`}
        >
          <MonitorSmartphone className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <span>{isCollapsed ? 'Borne' : t('login.openKiosk', language)}</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FB] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[92px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(sidebarCollapsed, false)}</div>
      </aside>

      {/* Mobile / Reduced-Screen Sidebar Drawer (always expanded with full text) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            {renderSidebarContent(false, true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Global Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Breadcrumbs */}
            <nav aria-label="Fil d'Ariane" className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              <Link to="/app/dashboard" className="hover:text-slate-900 dark:hover:text-white font-medium">
                AYO
              </Link>
              {breadcrumbs.map((seg, idx) => (
                <React.Fragment key={`${seg}-${idx}`}>
                  <span aria-hidden="true">/</span>
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 dark:text-white capitalize'
                        : 'capitalize'
                    }
                  >
                    {seg.replace(/-/g, ' ')}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
            {/* Site Selector */}
            <div className="relative min-w-0">
              <label htmlFor="global-site-select" className="sr-only">
                Site actif
              </label>
              <Select
                id="global-site-select"
                aria-label="Site actif"
                value={activeSiteId}
                onChange={(e) => setActiveSiteId(e.target.value)}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 max-w-[130px] sm:max-w-[220px]"
              >
                {(activeUser?.allSitesAccess || accessibleSites.length > 1) && (
                  <option value="all">{t('common.allSites', language)}</option>
                )}
                {accessibleSites.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.code} · {site.city}
                  </option>
                ))}
              </Select>
            </div>

            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Recherche globale"
              className="p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Activer le mode sombre' : 'Activer le mode clair'}
              className="p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Language Toggle */}
            <button
              type="button"
              onClick={() => setLanguage(language === 'fr' ? 'en' : 'fr')}
              aria-label="Changer de langue"
              className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              {language.toUpperCase()}
            </button>

            {/* Notifications */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed sm:absolute right-3 left-3 sm:left-auto sm:right-0 mt-2 sm:w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold">Notifications ({unreadCount})</span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Tout marquer lu
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {domain.notifications.slice(0, 6).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          markNotificationRead(n.id, true);
                          setNotifOpen(false);
                          if (n.targetRoute) navigate(n.targetRoute);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                          !n.read ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {n.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                          {n.message}
                        </p>
                      </button>
                    ))}
                  </div>
                  <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-center">
                    <Link
                      to="/app/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Voir toutes les notifications
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* User Profile & Role Switcher */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-label="Menu utilisateur"
                className="flex items-center gap-1.5 sm:gap-2 pl-1.5 pr-1.5 py-1 sm:pl-2 sm:pr-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-indigo-700 text-white text-xs font-bold flex items-center justify-center">
                  {activeUser?.avatarInitials || 'KL'}
                </div>
                <div className="hidden md:block text-left">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                    {activeUser ? `${activeUser.firstName} ${activeUser.lastName}` : 'Démo'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                    {activeRoleName}
                  </p>
                </div>
                <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-3 z-50 space-y-3">
                  <div className="px-2 py-1 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {activeUser?.email}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Simulation de rôle (RBAC frontend)
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="role-switcher-select"
                      className="block px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Changer de rôle simulé
                    </label>
                    <Select
                      id="role-switcher-select"
                      aria-label="Changer de rôle simulé"
                      value={activeUser?.roleId || 'super_admin'}
                      onChange={(e) => {
                        switchRoleDemo(e.target.value as RoleId);
                        setProfileOpen(false);
                      }}
                      className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950"
                    >
                      {domain.roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {language === 'fr' ? r.name : r.nameEn}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setResetConfirmOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('common.resetDemo', language)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                        navigate('/login');
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Déconnexion</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Global Search Bar Dropdown */}
        {searchOpen && (
          <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 py-4 no-print">
            <div className="max-w-3xl mx-auto space-y-3">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  placeholder="Rechercher un visiteur, code visite (VST-...), code invitation (INV-...)..."
                  className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Fermer recherche"
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {globalQuery.trim() && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-semibold text-slate-500 mb-1.5">Visiteurs</p>
                    {searchResults.visitors.length === 0 ? (
                      <p className="text-slate-400">Aucun</p>
                    ) : (
                      searchResults.visitors.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(`/app/visitors/${v.id}`);
                          }}
                          className="block w-full text-left py-1 hover:text-indigo-600 truncate cursor-pointer"
                        >
                          {v.firstName} {v.lastName}
                          {v.organization ? ` · ${v.organization}` : ''}
                        </button>
                      ))
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-500 mb-1.5">Visites</p>
                    {searchResults.visits.length === 0 ? (
                      <p className="text-slate-400">Aucune</p>
                    ) : (
                      searchResults.visits.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(`/app/visits/${v.id}`);
                          }}
                          className="block w-full text-left py-1 hover:text-indigo-600 font-mono cursor-pointer"
                        >
                          {v.code} · {v.status}
                        </button>
                      ))
                    )}
                  </div>
                  <div>
                    <p className="font-semibold text-slate-500 mb-1.5">Invitations</p>
                    {searchResults.invitations.length === 0 ? (
                      <p className="text-slate-400">Aucune</p>
                    ) : (
                      searchResults.invitations.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            navigate(`/app/invitations/${inv.id}`);
                          }}
                          className="block w-full text-left py-1 hover:text-indigo-600 font-mono cursor-pointer"
                        >
                          {inv.code} · {inv.status}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>

        {/* Quiet Transparency Footer */}
        <footer className="px-6 py-4 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2 no-print">
          <span>AYO — {t('app.demoNotice', language)}</span>
          <div className="flex items-center gap-4">
            <Link to="/kiosk" className="hover:text-slate-900 dark:hover:text-white">
              Borne visiteurs
            </Link>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {t('common.resetDemo', language)}
            </button>
          </div>
        </footer>
      </div>

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetDemoData}
        title="Réinitialiser les données de démonstration"
        description="Toutes les modifications locales (visites créées, check-ins, badges, incidents) seront remises à l'état initial de démonstration."
        confirmLabel="Réinitialiser"
      />
    </div>
  );
}
