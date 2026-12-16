import React, { useEffect } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { BackOfficeLayout } from './app/layouts/BackOfficeLayout';
import { useAppStore } from './core/state/useAppStore';
import { ayoApi, getAccessToken, setAccessToken } from './services/api/apiClient';
import { KioskApp } from './kiosk/KioskApp';
import { AdminSettingsPage } from './modules/administration/AdminSettingsPage';
import { AnalyticsPage } from './modules/analytics/AnalyticsPage';
import { ApprovalsPage } from './modules/approvals/ApprovalsPage';
import { LoginPage } from './modules/auth/LoginPage';
import { BadgesPage } from './modules/badges/BadgesPage';
import { IamIdentityDirectoryPage } from './modules/iam/IamIdentityDirectoryPage';
import { IamAuthorizationPage } from './modules/iam/IamAuthorizationPage';
import { IamAuthSecurityPage } from './modules/iam/IamAuthSecurityPage';
import { IamAppsAndGovernancePage } from './modules/iam/IamAppsAndGovernancePage';
import { IamProvisioningAndPhysicalPage } from './modules/iam/IamProvisioningAndPhysicalPage';
import { ActivityOverviewPage } from './modules/dashboard/ActivityOverviewPage';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { ConfirmInvitationPage } from './modules/invitations/ConfirmInvitationPage';
import { InvitationCreatePage } from './modules/invitations/InvitationCreatePage';
import { InvitationDetailPage } from './modules/invitations/InvitationDetailPage';
import { InvitationsListPage } from './modules/invitations/InvitationsListPage';
import { LocationsPage } from './modules/locations/LocationsPage';
import { NotificationsPage } from './modules/notifications/NotificationsPage';
import { PeoplePages } from './modules/people/PeoplePages';
import { CheckInPage } from './modules/reception/CheckInPage';
import { CheckOutPage } from './modules/reception/CheckOutPage';
import { LiveVisitorsPage } from './modules/reception/LiveVisitorsPage';
import { ReceptionQueuePage } from './modules/reception/ReceptionQueuePage';
import { SecurityPages } from './modules/security/SecurityPages';
import { VisitorCreateWizardPage } from './modules/visitors/VisitorCreateWizardPage';
import { VisitorDetailPage } from './modules/visitors/VisitorDetailPage';
import { VisitorsListPage } from './modules/visitors/VisitorsListPage';
import { VisitDetailPage } from './modules/visits/VisitDetailPage';
import { VisitsListPage } from './modules/visits/VisitsListPage';
import { PermissionGuard } from './shared/components/PermissionGuard';
import { Button, Card, ToastContainer } from './shared/components/UI';

function AutoStartWatcher() {
  const location = useLocation();
  const navigate = useNavigate();
  const activeUserId = useAppStore((s) => s.activeUserId);
  const loginAsUser = useAppStore((s) => s.loginAsUser);

  useEffect(() => {
    // Strictly disabled in production builds; requires explicit opt-in in Dev
    if (!import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_AUTOSTART !== 'true') {
      return;
    }
    const params = new URLSearchParams(location.search);
    if (params.get('autostart') === '1') {
      if (!activeUserId) {
        loginAsUser('usr-1');
      }
      if (location.pathname === '/' || location.pathname === '/login') {
        navigate('/app/dashboard', { replace: true });
      }
    }
  }, [location.search, location.pathname, activeUserId, loginAsUser, navigate]);

  return null;
}

function SessionHydrator() {
  const activeUserId = useAppStore((s) => s.activeUserId);
  const syncFromBackend = useAppStore((s) => s.syncFromBackend);

  useEffect(() => {
    if (activeUserId && !getAccessToken()) {
      ayoApi
        .refresh()
        .then((session) => {
          setAccessToken(session.accessToken);
          return syncFromBackend();
        })
        .catch(() => {
          // Refresh cookie absent/expired; keep local or require login on next protected action
        });
    }
  }, [activeUserId, syncFromBackend]);

  return null;
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const activeUserId = useAppStore((s) => s.activeUserId);
  const location = useLocation();
  const params = new URLSearchParams(location.search);

  if (!activeUserId && params.get('autostart') !== '1') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

function RootRedirect() {
  const activeUserId = useAppStore((s) => s.activeUserId);
  const location = useLocation();
  const params = new URLSearchParams(location.search);

  if (activeUserId || params.get('autostart') === '1') {
    return <Navigate to="/app/dashboard" replace />;
  }
  return <Navigate to="/login" replace />;
}

function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#F6F8FB] dark:bg-[#0B1120]">
      <Card className="max-w-md w-full text-center p-8">
        <p className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">404</p>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-2">
          Page introuvable
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
          La page demandée n’existe pas dans AYO.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/app/dashboard">
            <Button>Tableau de bord</Button>
          </Link>
          <Link to="/kiosk">
            <Button variant="outline">Ouvrir le Kiosk</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AutoStartWatcher />
      <SessionHydrator />
      <ToastContainer />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/confirm/:code" element={<ConfirmInvitationPage />} />
        <Route path="/kiosk/*" element={<KioskApp />} />

        <Route
          path="/app"
          element={
            <RequireAuth>
              <BackOfficeLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/app/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="activity" element={<ActivityOverviewPage />} />

          {/* Visitors */}
          <Route
            path="visitors"
            element={
              <PermissionGuard permission="visitors.view" asPage>
                <VisitorsListPage mode="all" />
              </PermissionGuard>
            }
          />
          <Route
            path="visitors/new"
            element={
              <PermissionGuard permission="visitors.create" asPage>
                <VisitorCreateWizardPage />
              </PermissionGuard>
            }
          />
          <Route
            path="visitors/categories"
            element={
              <PermissionGuard permission="visitors.view" asPage>
                <VisitorsListPage mode="categories" />
              </PermissionGuard>
            }
          />
          <Route
            path="visitors/blacklist"
            element={
              <PermissionGuard permission="security.view" asPage>
                <VisitorsListPage mode="blacklist" />
              </PermissionGuard>
            }
          />
          <Route
            path="visitors/:id"
            element={
              <PermissionGuard permission="visitors.view" asPage>
                <VisitorDetailPage />
              </PermissionGuard>
            }
          />
          <Route
            path="visitors/:id/edit"
            element={
              <PermissionGuard permission="visitors.update" asPage>
                <VisitorDetailPage editModeDefault />
              </PermissionGuard>
            }
          />

          {/* Visits */}
          <Route
            path="visits"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitsListPage preset="all" />
              </PermissionGuard>
            }
          />
          <Route
            path="visits/upcoming"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitsListPage preset="upcoming" />
              </PermissionGuard>
            }
          />
          <Route
            path="visits/pending"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitsListPage preset="pending" />
              </PermissionGuard>
            }
          />
          <Route
            path="visits/active"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitsListPage preset="active" />
              </PermissionGuard>
            }
          />
          <Route
            path="visits/completed"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitsListPage preset="completed" />
              </PermissionGuard>
            }
          />
          <Route
            path="visits/cancelled"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitsListPage preset="cancelled" />
              </PermissionGuard>
            }
          />
          <Route
            path="visits/:id"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <VisitDetailPage />
              </PermissionGuard>
            }
          />

          {/* Approvals */}
          <Route
            path="approvals"
            element={
              <PermissionGuard permission="visits.approve" asPage>
                <ApprovalsPage />
              </PermissionGuard>
            }
          />

          {/* Invitations */}
          <Route
            path="invitations"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <InvitationsListPage />
              </PermissionGuard>
            }
          />
          <Route
            path="invitations/new"
            element={
              <PermissionGuard permission="invitations.create" asPage>
                <InvitationCreatePage />
              </PermissionGuard>
            }
          />
          <Route
            path="invitations/templates"
            element={
              <PermissionGuard permission="invitations.create" asPage>
                <InvitationsListPage templatesOnly />
              </PermissionGuard>
            }
          />
          <Route
            path="invitations/:id"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <InvitationDetailPage />
              </PermissionGuard>
            }
          />

          {/* Reception */}
          <Route
            path="reception/check-in"
            element={
              <PermissionGuard permission="visits.checkin" asPage>
                <CheckInPage />
              </PermissionGuard>
            }
          />
          <Route
            path="reception/check-out"
            element={
              <PermissionGuard permission="visits.checkout" asPage>
                <CheckOutPage />
              </PermissionGuard>
            }
          />
          <Route
            path="reception/live-visitors"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <LiveVisitorsPage />
              </PermissionGuard>
            }
          />
          <Route
            path="reception/queue"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <ReceptionQueuePage />
              </PermissionGuard>
            }
          />

          {/* People */}
          <Route
            path="people/employees"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <PeoplePages view="employees" />
              </PermissionGuard>
            }
          />
          <Route
            path="people/hosts"
            element={
              <PermissionGuard permission="visits.view" asPage>
                <PeoplePages view="hosts" />
              </PermissionGuard>
            }
          />
          <Route
            path="people/departments"
            element={
              <PermissionGuard permission="sites.view" asPage>
                <PeoplePages view="departments" />
              </PermissionGuard>
            }
          />
          <Route
            path="people/contractors"
            element={
              <PermissionGuard permission="visitors.view" asPage>
                <PeoplePages view="contractors" />
              </PermissionGuard>
            }
          />

          {/* Badges */}
          <Route path="badges" element={<Navigate to="/app/badges/inventory" replace />} />
          <Route
            path="badges/inventory"
            element={
              <PermissionGuard permission="badges.assign" asPage>
                <BadgesPage view="inventory" />
              </PermissionGuard>
            }
          />
          <Route
            path="badges/assignment"
            element={
              <PermissionGuard permission="badges.assign" asPage>
                <BadgesPage view="assignment" />
              </PermissionGuard>
            }
          />
          <Route
            path="badges/templates"
            element={
              <PermissionGuard permission="badges.manage" asPage>
                <BadgesPage view="templates" />
              </PermissionGuard>
            }
          />
          <Route
            path="badges/lost"
            element={
              <PermissionGuard permission="badges.assign" asPage>
                <BadgesPage view="lost" />
              </PermissionGuard>
            }
          />

          {/* Locations */}
          <Route
            path="locations/sites"
            element={
              <PermissionGuard permission="sites.view" asPage>
                <LocationsPage view="sites" />
              </PermissionGuard>
            }
          />
          <Route
            path="locations/buildings"
            element={
              <PermissionGuard permission="sites.view" asPage>
                <LocationsPage view="buildings" />
              </PermissionGuard>
            }
          />
          <Route
            path="locations/floors"
            element={
              <PermissionGuard permission="sites.view" asPage>
                <LocationsPage view="floors" />
              </PermissionGuard>
            }
          />
          <Route
            path="locations/zones"
            element={
              <PermissionGuard permission="sites.view" asPage>
                <LocationsPage view="zones" />
              </PermissionGuard>
            }
          />
          <Route
            path="locations/desks"
            element={
              <PermissionGuard permission="sites.view" asPage>
                <LocationsPage view="desks" />
              </PermissionGuard>
            }
          />

          {/* Security */}
          <Route
            path="security/overview"
            element={
              <PermissionGuard permission="security.view" asPage>
                <SecurityPages view="overview" />
              </PermissionGuard>
            }
          />
          <Route
            path="security/restrictions"
            element={
              <PermissionGuard permission="security.view" asPage>
                <SecurityPages view="restrictions" />
              </PermissionGuard>
            }
          />
          <Route
            path="security/incidents"
            element={
              <PermissionGuard permission="security.view" asPage>
                <SecurityPages view="incidents" />
              </PermissionGuard>
            }
          />
          <Route
            path="security/logs"
            element={
              <PermissionGuard permission="security.view" asPage>
                <SecurityPages view="logs" />
              </PermissionGuard>
            }
          />
          <Route
            path="security/roll-call"
            element={
              <PermissionGuard permission="security.view" asPage>
                <SecurityPages view="roll-call" />
              </PermissionGuard>
            }
          />

          {/* Analytics */}
          <Route
            path="analytics"
            element={
              <PermissionGuard permission="reports.view" asPage>
                <AnalyticsPage section="overview" />
              </PermissionGuard>
            }
          />
          <Route
            path="analytics/visitors"
            element={
              <PermissionGuard permission="reports.view" asPage>
                <AnalyticsPage section="visitors" />
              </PermissionGuard>
            }
          />
          <Route
            path="analytics/sites"
            element={
              <PermissionGuard permission="reports.view" asPage>
                <AnalyticsPage section="sites" />
              </PermissionGuard>
            }
          />
          <Route
            path="analytics/hosts"
            element={
              <PermissionGuard permission="reports.view" asPage>
                <AnalyticsPage section="hosts" />
              </PermissionGuard>
            }
          />
          <Route
            path="analytics/duration"
            element={
              <PermissionGuard permission="reports.view" asPage>
                <AnalyticsPage section="duration" />
              </PermissionGuard>
            }
          />
          <Route
            path="analytics/security"
            element={
              <PermissionGuard permission="reports.view" asPage>
                <AnalyticsPage section="security" />
              </PermissionGuard>
            }
          />

          {/* Notifications */}
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="notifications/preferences" element={<NotificationsPage preferencesOnly />} />

          {/* Administration */}
          <Route
            path="settings/company"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="company" />
              </PermissionGuard>
            }
          />
          <Route
            path="iam/directory"
            element={
              <PermissionGuard permission="iam.identities.view" asPage>
                <IamIdentityDirectoryPage />
              </PermissionGuard>
            }
          />
          <Route
            path="iam/authorization"
            element={
              <PermissionGuard permission="iam.authorization.view" asPage>
                <IamAuthorizationPage />
              </PermissionGuard>
            }
          />
          <Route
            path="iam/auth"
            element={
              <PermissionGuard permission="iam.auth.manage" asPage>
                <IamAuthSecurityPage />
              </PermissionGuard>
            }
          />
          <Route
            path="iam/governance"
            element={
              <PermissionGuard permission="iam.governance.view" asPage>
                <IamAppsAndGovernancePage />
              </PermissionGuard>
            }
          />
          <Route
            path="iam/provisioning-physical"
            element={
              <PermissionGuard permission="iam.provisioning.manage" asPage>
                <IamProvisioningAndPhysicalPage />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/users"
            element={
              <PermissionGuard permission="users.manage" asPage>
                <AdminSettingsPage section="users" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/roles"
            element={
              <PermissionGuard permission="roles.manage" asPage>
                <AdminSettingsPage section="roles" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/visitor-types"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="visitor-types" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/visit-purposes"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="visit-purposes" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/statuses"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="statuses" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/workflows"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="workflows" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/badges"
            element={<Navigate to="/app/badges/templates" replace />}
          />
          <Route
            path="settings/localization"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="localization" />
              </PermissionGuard>
            }
          />
          <Route
            path="settings/privacy"
            element={
              <PermissionGuard permission="settings.manage" asPage>
                <AdminSettingsPage section="privacy" />
              </PermissionGuard>
            }
          />
          <Route path="settings/preferences" element={<AdminSettingsPage section="preferences" />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
