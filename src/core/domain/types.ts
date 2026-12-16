export type Language = 'fr' | 'en';
export type ThemeMode = 'light' | 'dark';

export type Permission =
  | 'visitors.view'
  | 'visitors.create'
  | 'visitors.update'
  | 'visitors.archive'
  | 'visits.view'
  | 'visits.create'
  | 'visits.approve'
  | 'visits.reject'
  | 'visits.checkin'
  | 'visits.checkout'
  | 'invitations.create'
  | 'invitations.cancel'
  | 'badges.assign'
  | 'badges.manage'
  | 'sites.view'
  | 'sites.manage'
  | 'security.view'
  | 'incidents.manage'
  | 'reports.view'
  | 'reports.export'
  | 'users.manage'
  | 'roles.manage'
  | 'settings.manage'
  | 'iam.identities.view'
  | 'iam.identities.manage'
  | 'iam.directory.manage'
  | 'iam.accounts.manage'
  | 'iam.authorization.view'
  | 'iam.authorization.manage'
  | 'iam.auth.manage'
  | 'iam.apps.manage'
  | 'iam.governance.view'
  | 'iam.governance.manage'
  | 'iam.provisioning.manage'
  | 'iam.physical.manage';

export type RoleId =
  | 'super_admin'
  | 'org_admin'
  | 'site_manager'
  | 'receptionist'
  | 'security_officer'
  | 'employee_host'
  | 'facility_manager'
  | 'auditor';

export interface Role {
  id: RoleId;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  permissions: Permission[];
  isSystem: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  industry: string;
  country: string;
}

export interface User {
  id: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  email: string;
  roleId: RoleId;
  allowedSiteIds: string[]; // empty or ['*'] means all sites if admin
  allSitesAccess: boolean;
  departmentId: string;
  active: boolean;
  avatarInitials: string;
  title: string;
}

export interface Department {
  id: string;
  name: string;
  nameEn: string;
  code: string;
  siteId: string;
  managerEmployeeId?: string;
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  departmentId: string;
  roleTitle: string;
  siteId: string;
  status: 'Active' | 'Inactive';
  availability: 'Available' | 'In Meeting' | 'Out of Office' | 'Remote';
  isHost: boolean;
  notifyByEmailSim: boolean;
  notifyInApp: boolean;
}

export interface VisitorType {
  id: string;
  code: string;
  labelFr: string;
  labelEn: string;
  color: 'indigo' | 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';
  requiresApprovalByDefault: boolean;
  requiresEscort: boolean;
  badgeTemplateId: string;
  active: boolean;
}

export interface VisitPurpose {
  id: string;
  code: string;
  labelFr: string;
  labelEn: string;
  defaultDurationMinutes: number;
  requiresComplianceSignature: boolean;
  active: boolean;
}

export type VisitorStatus = 'Active' | 'Archived' | 'Restricted';

export interface VisitorNote {
  id: string;
  authorName: string;
  createdAt: string;
  content: string;
}

export interface Visitor {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneCountryCode: string;
  phone: string;
  organization: string;
  jobTitle: string;
  visitorTypeId: string;
  documentType?: 'ID_CARD' | 'PASSPORT' | 'DRIVER_LICENSE' | 'COMPANY_CARD' | 'NONE';
  documentRef?: string; // Masked/illustrative reference only
  status: VisitorStatus;
  preferredLanguage: Language;
  notes: VisitorNote[];
  createdAt: string;
  updatedAt: string;
}

export type VisitStatus =
  | 'Scheduled'
  | 'Pending Approval'
  | 'Approved'
  | 'Checked-in'
  | 'Checked-out'
  | 'Rejected'
  | 'Cancelled'
  | 'Expired'
  | 'No-show';

export interface Visit {
  id: string;
  code: string;
  visitorId: string;
  hostEmployeeId: string;
  siteId: string;
  buildingId: string;
  zoneId?: string;
  purposeId: string;
  visitorTypeId: string;
  invitationId?: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  expectedDurationMinutes: number;
  actualCheckInAt?: string; // ISO
  actualCheckOutAt?: string; // ISO
  actualDurationMinutes?: number;
  status: VisitStatus;
  badgeId?: string;
  complianceAccepted: boolean;
  safetyAccepted: boolean;
  source: 'BackOffice' | 'Invitation' | 'Kiosk' | 'WalkIn';
  notes?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export type InvitationStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Prepared'
  | 'Used'
  | 'Rejected'
  | 'Cancelled'
  | 'Expired';

export interface Invitation {
  id: string;
  code: string; // e.g. INV-2026-0412
  qrToken: string;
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
  status: InvitationStatus;
  confirmedByVisitorAt?: string;
  templateName?: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Approval {
  id: string;
  visitId?: string;
  invitationId?: string;
  visitorId: string;
  siteId: string;
  requestedByName: string;
  approverEmployeeId: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  decisionReason?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface Site {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  country: string;
  timezone: string;
  defaultLanguage: Language;
  currency: string;
  openingHours: string;
  mainReceptionName: string;
  status: 'Active' | 'Maintenance' | 'Inactive';
}

export interface Building {
  id: string;
  siteId: string;
  name: string;
  code: string;
  internalAddress: string;
}

export interface Floor {
  id: string;
  buildingId: string;
  name: string;
  code: string;
  levelNumber: number;
}

export type ZoneAccessLevel = 'Public' | 'Standard' | 'Restricted' | 'High Security';

export interface Zone {
  id: string;
  floorId: string;
  name: string;
  code: string;
  accessLevel: ZoneAccessLevel;
  allowedVisitorTypeIds: string[];
  capacity: number;
  rulesSummary: string;
}

export interface ReceptionDesk {
  id: string;
  siteId: string;
  buildingId: string;
  name: string;
  code: string;
  status: 'Open' | 'Closed';
  activeReceptionistName?: string;
}

export type BadgeStatus =
  | 'Available'
  | 'Assigned'
  | 'Lost'
  | 'Damaged'
  | 'Disabled'
  | 'Under Maintenance';

export interface BadgeTemplate {
  id: string;
  name: string;
  category: 'Standard' | 'Contractor' | 'VIP' | 'Temporary' | 'Event';
  accentColor: string;
  showPhoto: boolean;
  showCompany: boolean;
  showHost: boolean;
  showZone: boolean;
  showQrCode: boolean;
  format: 'CR80' | 'A6';
}

export interface Badge {
  id: string;
  badgeNumber: string;
  templateId: string;
  siteId: string;
  status: BadgeStatus;
  assignedVisitorId?: string;
  assignedVisitId?: string;
  assignedAt?: string;
  returnedAt?: string;
  notes?: string;
}

export type IncidentCategory =
  | 'Access Denied'
  | 'Badge Lost'
  | 'Badge Not Returned'
  | 'Unauthorized Visitor'
  | 'Reported Behavior'
  | 'Emergency'
  | 'Other';

export type IncidentSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type IncidentStatus =
  | 'Open'
  | 'Under Review'
  | 'In Progress'
  | 'Resolved'
  | 'Closed';

export interface Incident {
  id: string;
  code: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  siteId: string;
  zoneId?: string;
  visitorId?: string;
  visitId?: string;
  description: string;
  reportedAt: string;
  reporterName: string;
  assigneeName: string;
  status: IncidentStatus;
  history: { timestamp: string; actor: string; note: string }[];
}

export interface AccessRestriction {
  id: string;
  visitorId: string;
  visitorName: string;
  reason: string;
  startDate: string;
  endDate?: string;
  scope: 'All Sites' | 'Site Specific';
  siteId?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export type NotificationCategory =
  | 'Invitations'
  | 'Approvals'
  | 'Arrivals'
  | 'Departures'
  | 'Security'
  | 'Badges'
  | 'Administration'
  | 'System';

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  siteId?: string;
  entityType?: 'visit' | 'invitation' | 'incident' | 'badge' | 'visitor' | 'approval';
  entityId?: string;
  targetRoute?: string;
  read: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  siteId?: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

export interface StatusConfig {
  id: VisitStatus;
  labelFr: string;
  labelEn: string;
  description: string;
  color: 'slate' | 'amber' | 'sky' | 'indigo' | 'emerald' | 'rose';
  order: number;
  active: boolean;
  allowedNext: VisitStatus[];
}

export interface WorkflowConfig {
  id: string;
  siteId: string | 'default';
  requireApprovalForWalkIn: boolean;
  requireHostApproval: boolean;
  requireManagerApprovalForRestrictedZones: boolean;
  allowSpontaneousCheckIn: boolean;
  invitationValidityDays: number;
  maxVisitDurationMinutes: number;
  requireBadgeForCheckIn: boolean;
  requireComplianceSignature: boolean;
  allowedDefaultZoneIds: string[];
}

export interface CompanySettings {
  name: string;
  legalName: string;
  address: string;
  country: string;
  contactEmail: string;
  contactPhone: string;
  defaultLanguage: Language;
  defaultTimezone: string;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  requireVisitorEmail: boolean;
  requireVisitorPhone: boolean;
  requireVisitorCompany: boolean;
  requireDocumentRef: boolean;
}

export interface PrivacySettings {
  retentionDays: number;
  maskDocumentReferences: boolean;
  showVisitorDirectoryToAllHosts: boolean;
  requireExplicitGdprConsent: boolean;
  policySummary: string;
}

export interface NotificationPreferences {
  arrivals: boolean;
  approvals: boolean;
  overstays: boolean;
  security: boolean;
  badges: boolean;
}

export interface DomainState {
  schemaVersion: number;
  organization: Organization;
  companySettings: CompanySettings;
  privacySettings: PrivacySettings;
  notificationPreferences: NotificationPreferences;
  roles: Role[];
  users: User[];
  sites: Site[];
  buildings: Building[];
  floors: Floor[];
  zones: Zone[];
  receptionDesks: ReceptionDesk[];
  departments: Department[];
  employees: Employee[];
  visitorTypes: VisitorType[];
  visitPurposes: VisitPurpose[];
  statusConfigs: StatusConfig[];
  workflows: WorkflowConfig[];
  visitors: Visitor[];
  visits: Visit[];
  invitations: Invitation[];
  approvals: Approval[];
  badgeTemplates: BadgeTemplate[];
  badges: Badge[];
  restrictions: AccessRestriction[];
  incidents: Incident[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
}
