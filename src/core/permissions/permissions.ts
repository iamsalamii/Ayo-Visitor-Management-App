import { Permission, Role, RoleId, User } from '../domain/types';

export const ALL_PERMISSIONS: { key: Permission; group: string; labelFr: string; labelEn: string }[] = [
  { key: 'visitors.view', group: 'Visitors', labelFr: 'Consulter les visiteurs', labelEn: 'View visitors' },
  { key: 'visitors.create', group: 'Visitors', labelFr: 'Créer des visiteurs', labelEn: 'Create visitors' },
  { key: 'visitors.update', group: 'Visitors', labelFr: 'Modifier les visiteurs', labelEn: 'Update visitors' },
  { key: 'visitors.archive', group: 'Visitors', labelFr: 'Archiver les visiteurs', labelEn: 'Archive visitors' },
  { key: 'visits.view', group: 'Visits', labelFr: 'Consulter les visites', labelEn: 'View visits' },
  { key: 'visits.create', group: 'Visits', labelFr: 'Créer des visites', labelEn: 'Create visits' },
  { key: 'visits.approve', group: 'Visits', labelFr: 'Approuver des visites', labelEn: 'Approve visits' },
  { key: 'visits.reject', group: 'Visits', labelFr: 'Refuser des visites', labelEn: 'Reject visits' },
  { key: 'visits.checkin', group: 'Reception', labelFr: 'Effectuer le check-in', labelEn: 'Perform check-in' },
  { key: 'visits.checkout', group: 'Reception', labelFr: 'Effectuer le check-out', labelEn: 'Perform check-out' },
  { key: 'invitations.create', group: 'Invitations', labelFr: 'Créer des invitations', labelEn: 'Create invitations' },
  { key: 'invitations.cancel', group: 'Invitations', labelFr: 'Annuler des invitations', labelEn: 'Cancel invitations' },
  { key: 'badges.assign', group: 'Badges', labelFr: 'Attribuer des badges', labelEn: 'Assign badges' },
  { key: 'badges.manage', group: 'Badges', labelFr: 'Gérer l’inventaire badges', labelEn: 'Manage badge inventory' },
  { key: 'sites.view', group: 'Locations', labelFr: 'Consulter les sites', labelEn: 'View sites' },
  { key: 'sites.manage', group: 'Locations', labelFr: 'Gérer les sites et zones', labelEn: 'Manage sites & zones' },
  { key: 'security.view', group: 'Security', labelFr: 'Consulter la sécurité', labelEn: 'View security' },
  { key: 'incidents.manage', group: 'Security', labelFr: 'Gérer les incidents', labelEn: 'Manage incidents' },
  { key: 'reports.view', group: 'Analytics', labelFr: 'Consulter les rapports', labelEn: 'View reports' },
  { key: 'reports.export', group: 'Analytics', labelFr: 'Exporter en CSV', labelEn: 'Export CSV' },
  { key: 'users.manage', group: 'Admin', labelFr: 'Gérer les utilisateurs', labelEn: 'Manage users' },
  { key: 'roles.manage', group: 'Admin', labelFr: 'Gérer les rôles', labelEn: 'Manage roles' },
  { key: 'settings.manage', group: 'Admin', labelFr: 'Configurer la plateforme', labelEn: 'Manage settings' },
  { key: 'iam.identities.view', group: 'IAM', labelFr: 'Consulter les identités IAM', labelEn: 'View IAM identities' },
  { key: 'iam.identities.manage', group: 'IAM', labelFr: 'Gérer les identités IAM', labelEn: 'Manage IAM identities' },
  { key: 'iam.directory.manage', group: 'IAM', labelFr: 'Gérer l’annuaire organisationnel', labelEn: 'Manage org directory' },
  { key: 'iam.accounts.manage', group: 'IAM', labelFr: 'Gérer les comptes IAM', labelEn: 'Manage IAM accounts' },
  { key: 'iam.authorization.view', group: 'IAM', labelFr: 'Consulter les politiques IAM', labelEn: 'View IAM policies' },
  { key: 'iam.authorization.manage', group: 'IAM', labelFr: 'Gérer les politiques & groupes IAM', labelEn: 'Manage IAM policies & groups' },
  { key: 'iam.auth.manage', group: 'IAM', labelFr: 'Gérer MFA, Sessions & Clients OIDC', labelEn: 'Manage MFA, Sessions & OIDC' },
  { key: 'iam.apps.manage', group: 'IAM', labelFr: 'Gérer le catalogue Applications', labelEn: 'Manage Applications catalog' },
  { key: 'iam.governance.view', group: 'IAM', labelFr: 'Consulter la gouvernance IGA', labelEn: 'View IGA governance' },
  { key: 'iam.governance.manage', group: 'IAM', labelFr: 'Gérer demandes, SoD & certifications', labelEn: 'Manage IGA, SoD & certifications' },
  { key: 'iam.provisioning.manage', group: 'IAM', labelFr: 'Gérer Provisionnement & SCIM 2.0', labelEn: 'Manage Provisioning & SCIM 2.0' },
  { key: 'iam.physical.manage', group: 'IAM', labelFr: 'Gérer Accès Physiques & Portes', labelEn: 'Manage Physical Access Points' },
];

export const DEFAULT_ROLES: Role[] = [
  {
    id: 'super_admin',
    name: 'Super Administrateur',
    nameEn: 'Super Administrator',
    description: 'Administration globale multi-sites de démonstration et configuration des référentiels.',
    descriptionEn: 'Global multi-site demo administration and reference configuration.',
    isSystem: true,
    permissions: ALL_PERMISSIONS.map((p) => p.key),
  },
  {
    id: 'org_admin',
    name: 'Administrateur Organisation',
    nameEn: 'Organization Administrator',
    description: 'Configuration de l’entreprise, politiques de visite, utilisateurs et statistiques globales.',
    descriptionEn: 'Company setup, visitor policies, users, and organization analytics.',
    isSystem: true,
    permissions: ALL_PERMISSIONS.filter((p) => p.key !== 'roles.manage').map((p) => p.key),
  },
  {
    id: 'site_manager',
    name: 'Responsable de Site',
    nameEn: 'Site Manager',
    description: 'Gestion opérationnelle des sites autorisés, bâtiments, badges et incidents locaux.',
    descriptionEn: 'Operational management of authorized sites, buildings, badges, and local incidents.',
    isSystem: true,
    permissions: [
      'visitors.view',
      'visitors.create',
      'visitors.update',
      'visits.view',
      'visits.create',
      'visits.approve',
      'visits.reject',
      'visits.checkin',
      'visits.checkout',
      'invitations.create',
      'invitations.cancel',
      'badges.assign',
      'badges.manage',
      'sites.view',
      'sites.manage',
      'security.view',
      'incidents.manage',
      'reports.view',
      'reports.export',
      'iam.identities.view',
      'iam.authorization.view',
      'iam.governance.view',
    ],
  },
  {
    id: 'receptionist',
    name: 'Réceptionniste',
    nameEn: 'Receptionist',
    description: 'Accueil quotidien : check-in, check-out, attribution de badges, visiteurs présents et file d’attente.',
    descriptionEn: 'Daily front-desk: check-in, check-out, badge assignment, live visitors, and queue.',
    isSystem: true,
    permissions: [
      'visitors.view',
      'visitors.create',
      'visitors.update',
      'visits.view',
      'visits.create',
      'visits.checkin',
      'visits.checkout',
      'invitations.create',
      'badges.assign',
      'sites.view',
      'security.view',
      'incidents.manage',
    ],
  },
  {
    id: 'security_officer',
    name: 'Agent de Sécurité',
    nameEn: 'Security Officer',
    description: 'Contrôle des accès simulés, restrictions, incidents, journaux et appel d’urgence.',
    descriptionEn: 'Simulated access control, restrictions, incidents, logs, and emergency roll call.',
    isSystem: true,
    permissions: [
      'visitors.view',
      'visits.view',
      'sites.view',
      'badges.manage',
      'security.view',
      'incidents.manage',
      'reports.view',
      'reports.export',
      'iam.identities.view',
      'iam.authorization.view',
      'iam.governance.view',
    ],
  },
  {
    id: 'employee_host',
    name: 'Employé / Hôte',
    nameEn: 'Employee / Host',
    description: 'Création et suivi de ses invitations, approbation des demandes assignées.',
    descriptionEn: 'Create and track invitations, approve assigned visitor requests.',
    isSystem: true,
    permissions: [
      'visitors.view',
      'visits.view',
      'visits.approve',
      'visits.reject',
      'invitations.create',
      'invitations.cancel',
      'sites.view',
    ],
  },
  {
    id: 'facility_manager',
    name: 'Facility Manager',
    nameEn: 'Facility Manager',
    description: 'Gestion des sites, bâtiments, étages, zones et capacités d’accueil.',
    descriptionEn: 'Manage sites, buildings, floors, zones, and reception capacities.',
    isSystem: true,
    permissions: ['sites.view', 'sites.manage', 'visits.view', 'reports.view'],
  },
  {
    id: 'auditor',
    name: 'Auditeur (Lecture seule)',
    nameEn: 'Auditor / Read Only',
    description: 'Consultation des historiques, journaux de sécurité et rapports sans modification.',
    descriptionEn: 'Read-only access to histories, security logs, and reports.',
    isSystem: true,
    permissions: ['visitors.view', 'visits.view', 'sites.view', 'security.view', 'reports.view', 'reports.export', 'iam.identities.view', 'iam.authorization.view', 'iam.governance.view'],
  },
];

export function hasPermission(user: User | null, roles: Role[], permission: Permission): boolean {
  if (!user || !user.active) return false;
  const role = roles.find((r) => r.id === user.roleId);
  if (!role) return false;
  return role.permissions.includes(permission);
}

export function hasAnyPermission(user: User | null, roles: Role[], permissions: Permission[]): boolean {
  if (permissions.length === 0) return true;
  return permissions.some((p) => hasPermission(user, roles, p));
}

export function hasSiteAccess(user: User | null, siteId: string): boolean {
  if (!user || !user.active) return false;
  if (user.allSitesAccess) return true;
  return user.allowedSiteIds.includes(siteId);
}

export function getAccessibleSiteIds(user: User | null, allSiteIds: string[]): string[] {
  if (!user || !user.active) return [];
  if (user.allSitesAccess) return allSiteIds;
  return allSiteIds.filter((id) => user.allowedSiteIds.includes(id));
}

export function getRoleName(roleId: RoleId, roles: Role[], lang: 'fr' | 'en'): string {
  const role = roles.find((r) => r.id === roleId);
  if (!role) return roleId;
  return lang === 'fr' ? role.name : role.nameEn;
}
