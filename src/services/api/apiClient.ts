const API_BASE_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) ||
  'http://localhost:5050/api/v1';

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  errorCode?: string;

  constructor(message: string, status: number, errorCode?: string) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const data = await res.json();
      inMemoryAccessToken = data.accessToken ?? null;
      return inMemoryAccessToken;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError(
      'Service temporairement indisponible. Vérifiez votre connexion et réessayez.',
      0,
      'network_error'
    );
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (!skipAuth && inMemoryAccessToken) {
    reqHeaders.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  let res = await safeFetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: reqHeaders,
    credentials: 'include',
  });

  if (res.status === 401 && !skipAuth && path !== '/auth/login' && path !== '/auth/refresh') {
    const newToken = await refreshAccessToken();
    if (newToken) {
      reqHeaders.set('Authorization', `Bearer ${newToken}`);
      res = await safeFetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: reqHeaders,
        credentials: 'include',
      });
    }
  }

  if (!res.ok) {
    let message = `Erreur HTTP ${res.status}`;
    let errorCode: string | undefined;
    try {
      const problem = await res.json();
      message = problem.detail || problem.title || message;
      errorCode = problem.errorCode;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(message, res.status, errorCode);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const ayoApi = {
  // Auth
  login: (email: string, password: string, totpCode?: string, recoveryCode?: string) =>
    apiRequest<{ accessToken: string; user: any; organization: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        ...(totpCode ? { totpCode } : {}),
        ...(recoveryCode ? { recoveryCode } : {}),
      }),
      skipAuth: true,
    }),
  refresh: () =>
    apiRequest<{ accessToken: string; user: any; organization: any }>('/auth/refresh', {
      method: 'POST',
      skipAuth: true,
    }),
  logout: () => apiRequest<void>('/auth/logout', { method: 'POST' }),
  me: () => apiRequest<{ accessToken: string; user: any; organization: any }>('/auth/me'),

  // Visitors
  listVisitors: (params = '') => apiRequest<{ items: any[]; totalCount: number }>(`/visitors${params}`),
  createVisitor: (body: any) => apiRequest<any>('/visitors', { method: 'POST', body: JSON.stringify(body) }),
  updateVisitor: (id: string, body: any) => apiRequest<any>(`/visitors/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  archiveVisitor: (id: string) => apiRequest<void>(`/visitors/${id}/archive`, { method: 'POST' }),
  addVisitorNote: (id: string, content: string) =>
    apiRequest<any>(`/visitors/${id}/notes`, { method: 'POST', body: JSON.stringify({ content }) }),

  // Visits & Reception
  listVisits: (params = '') => apiRequest<{ items: any[]; totalCount: number }>(`/visits${params}`),
  createWalkIn: (body: any) => apiRequest<any>('/visits/walk-in', { method: 'POST', body: JSON.stringify(body) }),
  checkIn: (id: string, body: any) => apiRequest<any>(`/visits/${id}/check-in`, { method: 'POST', body: JSON.stringify(body) }),
  checkOut: (id: string, body: any) => apiRequest<any>(`/visits/${id}/check-out`, { method: 'POST', body: JSON.stringify(body) }),
  extendVisit: (id: string, extraMinutes: number) =>
    apiRequest<any>(`/visits/${id}/extend`, { method: 'POST', body: JSON.stringify({ extraMinutes }) }),
  cancelVisit: (id: string, reason?: string) =>
    apiRequest<any>(`/visits/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
  correctCheckOut: (id: string, reason: string) =>
    apiRequest<any>(`/visits/${id}/correct-checkout`, { method: 'POST', body: JSON.stringify({ reason }) }),
  notifyHost: (id: string) => apiRequest<void>(`/visits/${id}/notify-host`, { method: 'POST' }),

  // Invitations & Approvals
  listInvitations: (params = '') => apiRequest<{ items: any[]; totalCount: number }>(`/invitations${params}`),
  createInvitation: (body: any) => apiRequest<any>('/invitations', { method: 'POST', body: JSON.stringify(body) }),
  cancelInvitation: (id: string) => apiRequest<void>(`/invitations/${id}/cancel`, { method: 'POST' }),
  duplicateInvitation: (id: string) => apiRequest<any>(`/invitations/${id}/duplicate`, { method: 'POST' }),
  listApprovals: () => apiRequest<any[]>('/approvals'),
  decideApproval: (id: string, decision: 'Approved' | 'Rejected', reason?: string) =>
    apiRequest<any>(`/approvals/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision, reason }) }),

  // Badges, Locations, People
  listBadges: () => apiRequest<any[]>('/badges'),
  createBadge: (body: any) => apiRequest<any>('/badges', { method: 'POST', body: JSON.stringify(body) }),
  updateBadgeStatus: (id: string, nextStatus: string, notes?: string) =>
    apiRequest<any>(`/badges/${id}/status`, { method: 'PATCH', body: JSON.stringify({ nextStatus, notes }) }),
  listBadgeTemplates: () => apiRequest<any[]>('/badges/templates'),
  updateBadgeTemplate: (id: string, patch: any) =>
    apiRequest<any>(`/badges/templates/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  listSites: () => apiRequest<any[]>('/sites'),
  createSite: (body: any) => apiRequest<any>('/sites', { method: 'POST', body: JSON.stringify(body) }),
  updateSite: (id: string, patch: any) => apiRequest<any>(`/sites/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteSite: (id: string) => apiRequest<void>(`/sites/${id}`, { method: 'DELETE' }),
  listBuildings: () => apiRequest<any[]>('/buildings'),
  createBuilding: (body: any) => apiRequest<any>('/buildings', { method: 'POST', body: JSON.stringify(body) }),
  deleteBuilding: (id: string) => apiRequest<void>(`/buildings/${id}`, { method: 'DELETE' }),
  listFloors: () => apiRequest<any[]>('/floors'),
  createFloor: (body: any) => apiRequest<any>('/floors', { method: 'POST', body: JSON.stringify(body) }),
  listZones: () => apiRequest<any[]>('/zones'),
  createZone: (body: any) => apiRequest<any>('/zones', { method: 'POST', body: JSON.stringify(body) }),
  listDesks: () => apiRequest<any[]>('/reception-desks'),
  createDesk: (body: any) => apiRequest<any>('/reception-desks', { method: 'POST', body: JSON.stringify(body) }),
  listDepartments: () => apiRequest<any[]>('/departments'),
  listEmployees: () => apiRequest<any[]>('/employees'),
  createEmployee: (body: any) => apiRequest<any>('/employees', { method: 'POST', body: JSON.stringify(body) }),
  updateEmployee: (id: string, patch: any) => apiRequest<any>(`/employees/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),

  // Security & Notifications
  listRestrictions: () => apiRequest<any[]>('/restrictions'),
  createRestriction: (body: any) => apiRequest<any>('/restrictions', { method: 'POST', body: JSON.stringify(body) }),
  toggleRestriction: (id: string) => apiRequest<any>(`/restrictions/${id}/toggle`, { method: 'POST' }),
  listIncidents: () => apiRequest<any[]>('/incidents'),
  createIncident: (body: any) => apiRequest<any>('/incidents', { method: 'POST', body: JSON.stringify(body) }),
  transitionIncident: (id: string, nextStatus: string, note?: string) =>
    apiRequest<any>(`/incidents/${id}/transition`, { method: 'POST', body: JSON.stringify({ nextStatus, note }) }),
  listActivityLogs: () => apiRequest<{ items: any[] }>('/activity-logs'),
  listNotifications: () => apiRequest<any[]>('/notifications'),
  markNotificationRead: (id: string, read: boolean) =>
    apiRequest<void>(`/notifications/${id}/read`, { method: 'PATCH', body: JSON.stringify(read) }),
  markAllNotificationsRead: () => apiRequest<void>('/notifications/read-all', { method: 'POST' }),

  // Analytics & Admin
  getAnalyticsOverview: (siteId = 'all', daysWindow = 30) =>
    apiRequest<any>(`/analytics/overview?siteId=${encodeURIComponent(siteId)}&daysWindow=${daysWindow}`),
  getCompanySettings: () => apiRequest<any>('/settings/company'),
  updateCompanySettings: (patch: any) => apiRequest<any>('/settings/company', { method: 'PUT', body: JSON.stringify(patch) }),
  getPrivacySettings: () => apiRequest<any>('/settings/privacy'),
  updatePrivacySettings: (patch: any) => apiRequest<any>('/settings/privacy', { method: 'PUT', body: JSON.stringify(patch) }),
  updateNotificationPreferences: (patch: any) =>
    apiRequest<any>('/notifications/preferences', { method: 'PUT', body: JSON.stringify(patch) }),
  listVisitorTypes: () => apiRequest<any[]>('/settings/visitor-types'),
  createVisitorType: (body: any) => apiRequest<any>('/settings/visitor-types', { method: 'POST', body: JSON.stringify(body) }),
  updateVisitorType: (id: string, patch: any) =>
    apiRequest<any>(`/settings/visitor-types/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  listVisitPurposes: () => apiRequest<any[]>('/settings/visit-purposes'),
  createVisitPurpose: (body: any) => apiRequest<any>('/settings/visit-purposes', { method: 'POST', body: JSON.stringify(body) }),
  updateVisitPurpose: (id: string, patch: any) =>
    apiRequest<any>(`/settings/visit-purposes/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  listWorkflows: () => apiRequest<any[]>('/settings/workflows'),
  updateWorkflow: (id: string, patch: any) =>
    apiRequest<any>(`/settings/workflows/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  listUsers: () => apiRequest<any[]>('/users'),
  createUser: (body: any) => apiRequest<any>('/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: string, patch: any) => apiRequest<void>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  listRoles: () => apiRequest<any[]>('/roles'),
  toggleRolePermission: (roleId: string, permissionKey: string) =>
    apiRequest<void>(`/roles/${roleId}/permissions/${encodeURIComponent(permissionKey)}`, { method: 'PUT' }),

  // Public / Kiosk
  getPublicInvitation: (code: string) => apiRequest<any>(`/public/invitations/${encodeURIComponent(code)}`, { skipAuth: true }),
  confirmPublicInvitation: (code: string) =>
    apiRequest<any>(`/public/invitations/${encodeURIComponent(code)}/confirm`, { method: 'POST', skipAuth: true }),
  kioskBootstrap: (siteId?: string) =>
    apiRequest<any>(`/public/kiosk/bootstrap${siteId ? `?siteId=${encodeURIComponent(siteId)}` : ''}`, { skipAuth: true }),
  kioskVerifyCode: (siteId: string, codeOrToken: string) =>
    apiRequest<any>('/public/kiosk/verify-code', { method: 'POST', body: JSON.stringify({ siteId, codeOrToken }), skipAuth: true }),
  kioskCheckIn: (siteId: string, codeOrToken: string) =>
    apiRequest<any>('/public/kiosk/check-in', { method: 'POST', body: JSON.stringify({ siteId, codeOrToken }), skipAuth: true }),
  kioskRegister: (body: any) =>
    apiRequest<any>('/public/kiosk/register', { method: 'POST', body: JSON.stringify(body), skipAuth: true }),
  kioskAssistance: (siteId: string) =>
    apiRequest<void>('/public/kiosk/assistance', { method: 'POST', body: JSON.stringify({ siteId }), skipAuth: true }),

  // Unified IAM — Lot 1 (Identity Core, Directory & Accounts)
  listIamPersons: (search?: string) =>
    apiRequest<any[]>(`/iam/persons${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createIamPerson: (body: any) =>
    apiRequest<any>('/iam/persons', { method: 'POST', body: JSON.stringify(body) }),
  listIamIdentities: (type?: string, status?: string) => {
    const q = new URLSearchParams();
    if (type) q.set('type', type);
    if (status) q.set('status', status);
    const qs = q.toString();
    return apiRequest<any[]>(`/iam/identities${qs ? `?${qs}` : ''}`);
  },
  getIamIdentityDetail: (id: string) => apiRequest<any>(`/iam/identities/${encodeURIComponent(id)}`),
  createIamIdentity: (body: any) =>
    apiRequest<any>('/iam/identities', { method: 'POST', body: JSON.stringify(body) }),
  transitionIamIdentityStatus: (id: string, status: string, reason?: string) =>
    apiRequest<any>(`/iam/identities/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    }),
  setIamIdentityAttribute: (id: string, key: string, value: string, isSensitive = false) =>
    apiRequest<any>(`/iam/identities/${encodeURIComponent(id)}/attributes`, {
      method: 'PUT',
      body: JSON.stringify({ key, value, isSensitive }),
    }),
  mergeIamIdentities: (sourceIdentityId: string, targetIdentityId: string, reason?: string) =>
    apiRequest<any>('/iam/identities/merge', {
      method: 'POST',
      body: JSON.stringify({ sourceIdentityId, targetIdentityId, reason }),
    }),
  listIamDirectoryUnits: () => apiRequest<any[]>('/iam/directory/units'),
  createIamDirectoryUnit: (body: any) =>
    apiRequest<any>('/iam/directory/units', { method: 'POST', body: JSON.stringify(body) }),
  listIamAccounts: (status?: string, orphanedOnly?: boolean) => {
    const q = new URLSearchParams();
    if (status) q.set('status', status);
    if (orphanedOnly) q.set('orphanedOnly', 'true');
    const qs = q.toString();
    return apiRequest<any[]>(`/iam/accounts${qs ? `?${qs}` : ''}`);
  },
  createIamAccount: (body: any) =>
    apiRequest<any>('/iam/accounts', { method: 'POST', body: JSON.stringify(body) }),
  transitionIamAccountStatus: (id: string, status: string, reason?: string) =>
    apiRequest<any>(`/iam/accounts/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    }),

  // Unified IAM — Lot 2 (Authorization Engine)
  listIamGroups: () => apiRequest<any[]>('/iam/authorization/groups'),
  createIamGroup: (body: any) =>
    apiRequest<any>('/iam/authorization/groups', { method: 'POST', body: JSON.stringify(body) }),
  addIamGroupMember: (groupId: string, identityId: string) =>
    apiRequest<void>(`/iam/authorization/groups/${encodeURIComponent(groupId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ identityId }),
    }),
  assignIamGroupRole: (groupId: string, roleId: string) =>
    apiRequest<void>(`/iam/authorization/groups/${encodeURIComponent(groupId)}/roles/${encodeURIComponent(roleId)}`, {
      method: 'PUT',
    }),
  listIamResources: () => apiRequest<any[]>('/iam/authorization/resources'),
  createIamResource: (body: any) =>
    apiRequest<any>('/iam/authorization/resources', { method: 'POST', body: JSON.stringify(body) }),
  listIamActions: () => apiRequest<any[]>('/iam/authorization/actions'),
  createIamAction: (body: any) =>
    apiRequest<any>('/iam/authorization/actions', { method: 'POST', body: JSON.stringify(body) }),
  listIamPolicies: () => apiRequest<any[]>('/iam/authorization/policies'),
  createIamPolicy: (body: any) =>
    apiRequest<any>('/iam/authorization/policies', { method: 'POST', body: JSON.stringify(body) }),
  toggleIamPolicy: (id: string) =>
    apiRequest<any>(`/iam/authorization/policies/${encodeURIComponent(id)}/toggle`, { method: 'POST' }),
  evaluateIamAccess: (body: any) =>
    apiRequest<any>('/iam/authorization/evaluate', { method: 'POST', body: JSON.stringify(body) }),
  listIamDecisionLogs: () => apiRequest<any[]>('/iam/authorization/decisions'),

  // Unified IAM — Lot 3 (Sessions, MFA TOTP, Passkeys, OIDC Clients)
  listIamSessions: (userId?: string) =>
    apiRequest<any[]>(`/iam/auth/sessions${userId ? `?userId=${encodeURIComponent(userId)}` : ''}`),
  revokeIamSession: (id: string) =>
    apiRequest<void>(`/iam/auth/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST' }),
  listMyMfa: () => apiRequest<any[]>('/iam/auth/mfa'),
  enrollTotp: (label?: string) =>
    apiRequest<any>(`/iam/auth/mfa/totp/enroll${label ? `?label=${encodeURIComponent(label)}` : ''}`, { method: 'POST' }),
  verifyTotp: (enrollmentId: string, code: string) =>
    apiRequest<any>('/iam/auth/mfa/totp/verify', { method: 'POST', body: JSON.stringify({ enrollmentId, code }) }),
  disableMfa: (id: string) => apiRequest<void>(`/iam/auth/mfa/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listOidcClients: () => apiRequest<any[]>('/iam/auth/oidc-clients'),
  createOidcClient: (body: any) =>
    apiRequest<any>('/iam/auth/oidc-clients', { method: 'POST', body: JSON.stringify(body) }),

  // Unified IAM — Lot 4 & 5 (Applications, Entitlements, IGA & SoD)
  listIamApplications: () => apiRequest<any[]>('/iam/applications'),
  createIamApplication: (body: any) =>
    apiRequest<any>('/iam/applications', { method: 'POST', body: JSON.stringify(body) }),
  addIamEntitlement: (appId: string, body: any) =>
    apiRequest<any>(`/iam/applications/${encodeURIComponent(appId)}/entitlements`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listIamAccessRequests: () => apiRequest<any[]>('/iam/governance/requests'),
  createIamAccessRequest: (body: any) =>
    apiRequest<any>('/iam/governance/requests', { method: 'POST', body: JSON.stringify(body) }),
  decideIamAccessRequest: (id: string, decision: string, comment?: string) =>
    apiRequest<any>(`/iam/governance/requests/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    }),
  listIamSoD: () => apiRequest<any[]>('/iam/governance/sod'),
  createIamSoD: (body: any) =>
    apiRequest<any>('/iam/governance/sod', { method: 'POST', body: JSON.stringify(body) }),
  listIamCampaigns: () => apiRequest<any[]>('/iam/governance/campaigns'),
  createIamCampaign: (body: any) =>
    apiRequest<any>('/iam/governance/campaigns', { method: 'POST', body: JSON.stringify(body) }),
  decideIamReviewItem: (itemId: string, decision: string) =>
    apiRequest<any>(`/iam/governance/review-items/${encodeURIComponent(itemId)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),

  // Unified IAM — Lot 6 & 7 (Provisioning SCIM 2.0 & Physical Access Unification)
  listScimTokens: () => apiRequest<any[]>('/iam/provisioning/scim-tokens'),
  createScimToken: (name: string) =>
    apiRequest<any>('/iam/provisioning/scim-tokens', { method: 'POST', body: JSON.stringify({ name }) }),
  listConnectors: () => apiRequest<any[]>('/iam/provisioning/connectors'),
  createConnector: (body: any) =>
    apiRequest<any>('/iam/provisioning/connectors', { method: 'POST', body: JSON.stringify(body) }),
  listProvisioningJobs: () => apiRequest<any[]>('/iam/provisioning/jobs'),
  listAccessPoints: () => apiRequest<any[]>('/iam/physical-access/points'),
  createAccessPoint: (body: any) =>
    apiRequest<any>('/iam/physical-access/points', { method: 'POST', body: JSON.stringify(body) }),
  listPhysicalGrants: () => apiRequest<any[]>('/iam/physical-access/grants'),
  grantPhysicalAccess: (body: any) =>
    apiRequest<any>('/iam/physical-access/grants', { method: 'POST', body: JSON.stringify(body) }),
  evaluatePhysicalAccess: (body: any) =>
    apiRequest<any>('/iam/physical-access/evaluate', { method: 'POST', body: JSON.stringify(body) }),
  listPhysicalEvents: () => apiRequest<any[]>('/iam/physical-access/events'),
  revokePhysicalGrant: (id: string) =>
    apiRequest<void>(`/iam/physical-access/grants/${encodeURIComponent(id)}/revoke`, { method: 'POST' }),

  // Unified IAM — Enterprise Extensions (WebAuthn, OrgSecurityPolicy, JML, IGA, Provisioning)
  beginPasskeyRegister: () =>
    apiRequest<{ challengeId: string; options: any }>('/iam/auth/passkeys/register/options', { method: 'POST' }),
  completePasskeyRegister: (body: { challengeId: string; label?: string; attestationResponse: any }) =>
    apiRequest<any>('/iam/auth/passkeys/register/complete', { method: 'POST', body: JSON.stringify(body) }),
  beginPasskeyLogin: (email: string) =>
    apiRequest<{ challengeId: string; options: any }>('/iam/auth/passkeys/login/options', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  completePasskeyLogin: (body: { challengeId: string; assertionResponse: any }) =>
    apiRequest<any>('/iam/auth/passkeys/login/complete', { method: 'POST', body: JSON.stringify(body) }),
  getOrgSecurityPolicy: () => apiRequest<any>('/iam/auth/security-policy'),
  updateOrgSecurityPolicy: (body: any) =>
    apiRequest<any>('/iam/auth/security-policy', { method: 'PUT', body: JSON.stringify(body) }),
  cancelIamAccessRequest: (id: string) =>
    apiRequest<any>(`/iam/governance/requests/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  listIamDelegations: () => apiRequest<any[]>('/iam/governance/delegations'),
  createIamDelegation: (body: any) =>
    apiRequest<any>('/iam/governance/delegations', { method: 'POST', body: JSON.stringify(body) }),
  revokeIamDelegation: (id: string) =>
    apiRequest<void>(`/iam/governance/delegations/${encodeURIComponent(id)}/revoke`, { method: 'POST' }),
  escalateIamCampaign: (id: string) =>
    apiRequest<any>(`/iam/governance/campaigns/${encodeURIComponent(id)}/escalate`, { method: 'POST' }),
  moveIamIdentity: (id: string, body: any) =>
    apiRequest<any>(`/iam/identities/${encodeURIComponent(id)}/move`, { method: 'POST', body: JSON.stringify(body) }),
  offboardIamIdentity: (id: string, body: any) =>
    apiRequest<any>(`/iam/identities/${encodeURIComponent(id)}/offboard`, { method: 'POST', body: JSON.stringify(body) }),
  testConnector: (id: string) =>
    apiRequest<any>(`/iam/provisioning/connectors/${encodeURIComponent(id)}/test`, { method: 'POST' }),
  retryProvisioningJob: (id: string) =>
    apiRequest<any>(`/iam/provisioning/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
  listProvisioningJobLogs: (id: string) =>
    apiRequest<any[]>(`/iam/provisioning/jobs/${encodeURIComponent(id)}/logs`),
};
