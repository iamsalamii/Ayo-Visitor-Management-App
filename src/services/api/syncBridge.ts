import { DomainState } from '../../core/domain/types';
import { ayoApi } from './apiClient';

/**
 * Hydrates the frontend DomainState from the live ASP.NET Core 9 backend.
 * Uses Promise.allSettled so permission-restricted endpoints for non-admin roles
 * (e.g., /users or /roles for receptionist) do not fail the entire hydration.
 */
export async function fetchDomainFromBackend(current: DomainState): Promise<Partial<DomainState>> {
  const [
    visitors,
    visits,
    invitations,
    approvals,
    badges,
    badgeTemplates,
    sites,
    buildings,
    floors,
    zones,
    desks,
    departments,
    employees,
    restrictions,
    incidents,
    activityLogs,
    notifications,
    companySettings,
    privacySettings,
    visitorTypes,
    visitPurposes,
    workflows,
    users,
    roles,
  ] = await Promise.allSettled([
    ayoApi.listVisitors('?pageSize=100'),
    ayoApi.listVisits('?pageSize=100'),
    ayoApi.listInvitations('?pageSize=100'),
    ayoApi.listApprovals(),
    ayoApi.listBadges(),
    ayoApi.listBadgeTemplates(),
    ayoApi.listSites(),
    ayoApi.listBuildings(),
    ayoApi.listFloors(),
    ayoApi.listZones(),
    ayoApi.listDesks(),
    ayoApi.listDepartments(),
    ayoApi.listEmployees(),
    ayoApi.listRestrictions(),
    ayoApi.listIncidents(),
    ayoApi.listActivityLogs(),
    ayoApi.listNotifications(),
    ayoApi.getCompanySettings(),
    ayoApi.getPrivacySettings(),
    ayoApi.listVisitorTypes(),
    ayoApi.listVisitPurposes(),
    ayoApi.listWorkflows(),
    ayoApi.listUsers(),
    ayoApi.listRoles(),
  ]);

  const patch: Partial<DomainState> = {};
  if (visitors.status === 'fulfilled') patch.visitors = visitors.value.items;
  if (visits.status === 'fulfilled') patch.visits = visits.value.items;
  if (invitations.status === 'fulfilled') patch.invitations = invitations.value.items;
  if (approvals.status === 'fulfilled') patch.approvals = approvals.value;
  if (badges.status === 'fulfilled') patch.badges = badges.value;
  if (badgeTemplates.status === 'fulfilled') patch.badgeTemplates = badgeTemplates.value;
  if (sites.status === 'fulfilled') patch.sites = sites.value;
  if (buildings.status === 'fulfilled') patch.buildings = buildings.value;
  if (floors.status === 'fulfilled') patch.floors = floors.value;
  if (zones.status === 'fulfilled') patch.zones = zones.value;
  if (desks.status === 'fulfilled') patch.receptionDesks = desks.value;
  if (departments.status === 'fulfilled') patch.departments = departments.value;
  if (employees.status === 'fulfilled') patch.employees = employees.value;
  if (restrictions.status === 'fulfilled') patch.restrictions = restrictions.value;
  if (incidents.status === 'fulfilled') patch.incidents = incidents.value;
  if (activityLogs.status === 'fulfilled') patch.activityLogs = activityLogs.value.items;
  if (notifications.status === 'fulfilled') patch.notifications = notifications.value;
  if (companySettings.status === 'fulfilled') patch.companySettings = companySettings.value;
  if (privacySettings.status === 'fulfilled') patch.privacySettings = privacySettings.value;
  if (visitorTypes.status === 'fulfilled') patch.visitorTypes = visitorTypes.value;
  if (visitPurposes.status === 'fulfilled') patch.visitPurposes = visitPurposes.value;
  if (workflows.status === 'fulfilled') patch.workflows = workflows.value;
  if (users.status === 'fulfilled') patch.users = users.value;
  if (roles.status === 'fulfilled') patch.roles = roles.value;

  return { ...current, ...patch };
}
