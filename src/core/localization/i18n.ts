import { Language } from '../domain/types';

const DICTIONARY: Record<string, { fr: string; en: string }> = {
  // Common & Auth
  'app.brand': { fr: 'AYO', en: 'AYO' },
  'app.demoNotice': {
    fr: 'Mode démonstration local — Vos données restent sur cet appareil',
    en: 'Local demo mode — Data stays on this device',
  },
  'login.title': { fr: 'Bienvenue sur AYO', en: 'Welcome to AYO' },
  'login.subtitle': {
    fr: 'Choisissez votre profil en un clic pour ouvrir l’accueil ou la borne visiteurs.',
    en: 'Pick a profile in one click to open reception or the visitor kiosk.',
  },
  'login.email': { fr: 'Adresse e-mail', en: 'Email address' },
  'login.password': { fr: 'Mot de passe (démo)', en: 'Password (demo)' },
  'login.submit': { fr: 'Entrer dans AYO', en: 'Enter AYO' },
  'login.quickRole': { fr: 'Accès direct en 1 clic (choisir un profil)', en: '1-click quick sign-in' },
  'login.openKiosk': { fr: 'Ouvrir la borne visiteurs', en: 'Open Visitor Kiosk' },
  'common.search': { fr: 'Rechercher...', en: 'Search...' },
  'common.allSites': { fr: 'Tous les sites', en: 'All sites' },
  'common.exportCsv': { fr: 'Exporter', en: 'Export' },
  'common.resetDemo': { fr: 'Réinitialiser la démo', en: 'Reset demo data' },
  'common.cancel': { fr: 'Annuler', en: 'Cancel' },
  'common.confirm': { fr: 'Confirmer', en: 'Confirm' },
  'common.save': { fr: 'Enregistrer', en: 'Save' },
  'common.create': { fr: 'Créer', en: 'Create' },
  'common.edit': { fr: 'Modifier', en: 'Edit' },
  'common.delete': { fr: 'Supprimer', en: 'Delete' },
  'common.back': { fr: 'Retour', en: 'Back' },
  'common.print': { fr: 'Imprimer', en: 'Print' },
  'common.actions': { fr: 'Actions', en: 'Actions' },
  'common.status': { fr: 'Statut', en: 'Status' },
  'common.site': { fr: 'Site', en: 'Site' },
  'common.unauthorized': {
    fr: 'Accès restreint — Votre rôle simulé ne dispose pas des permissions nécessaires pour cette section.',
    en: 'Restricted access — Your simulated role lacks the required permissions for this section.',
  },
  // Navigation groups
  'nav.overview': { fr: 'Vue d’ensemble', en: 'Overview' },
  'nav.dashboard': { fr: 'Tableau de bord', en: 'Dashboard' },
  'nav.activity': { fr: 'Activité globale', en: 'Activity Overview' },
  'nav.visitors': { fr: 'Visiteurs', en: 'Visitors' },
  'nav.allVisitors': { fr: 'Tous les visiteurs', en: 'All Visitors' },
  'nav.registerVisitor': { fr: 'Nouveau visiteur', en: 'Register Visitor' },
  'nav.visitorCategories': { fr: 'Catégories', en: 'Visitor Categories' },
  'nav.blacklist': { fr: 'Liste restreinte', en: 'Restricted Visitors' },
  'nav.visits': { fr: 'Visites', en: 'Visits' },
  'nav.allVisits': { fr: 'Toutes les visites', en: 'All Visits' },
  'nav.upcomingVisits': { fr: 'Visites attendues', en: 'Upcoming Visits' },
  'nav.pendingApprovals': { fr: 'Approbations', en: 'Pending Approvals' },
  'nav.activeVisits': { fr: 'Visites actives', en: 'Active Visits' },
  'nav.completedVisits': { fr: 'Visites terminées', en: 'Completed Visits' },
  'nav.cancelledVisits': { fr: 'Visites annulées', en: 'Cancelled Visits' },
  'nav.invitations': { fr: 'Invitations', en: 'Invitations' },
  'nav.allInvitations': { fr: 'Toutes les invitations', en: 'All Invitations' },
  'nav.createInvitation': { fr: 'Créer une invitation', en: 'Create Invitation' },
  'nav.invitationTemplates': { fr: 'Modèles d’invitation', en: 'Invitation Templates' },
  'nav.reception': { fr: 'Réception', en: 'Reception' },
  'nav.checkin': { fr: 'Arrivées (Check-in)', en: 'Arrivals (Check-in)' },
  'nav.checkout': { fr: 'Départs (Check-out)', en: 'Departures (Check-out)' },
  'nav.liveVisitors': { fr: 'Visiteurs présents', en: 'Live Visitors' },
  'nav.receptionQueue': { fr: 'Salle d’attente', en: 'Waiting Queue' },
  'nav.people': { fr: 'Collaborateurs', en: 'People' },
  'nav.employees': { fr: 'Employés', en: 'Employees' },
  'nav.hosts': { fr: 'Hôtes', en: 'Hosts' },
  'nav.departments': { fr: 'Départements', en: 'Departments' },
  'nav.contractors': { fr: 'Prestataires', en: 'Contractors' },
  'nav.badges': { fr: 'Badges', en: 'Badge Management' },
  'nav.badgeInventory': { fr: 'Inventaire badges', en: 'Badge Inventory' },
  'nav.badgeAssignment': { fr: 'Attribution', en: 'Badge Assignment' },
  'nav.badgeTemplates': { fr: 'Modèles de badges', en: 'Badge Templates' },
  'nav.lostBadges': { fr: 'Perdus / Endommagés', en: 'Lost / Damaged' },
  'nav.locations': { fr: 'Sites & Zones', en: 'Locations' },
  'nav.sites': { fr: 'Sites', en: 'Sites' },
  'nav.buildings': { fr: 'Bâtiments', en: 'Buildings' },
  'nav.floors': { fr: 'Étages', en: 'Floors' },
  'nav.zones': { fr: 'Zones', en: 'Zones' },
  'nav.desks': { fr: 'Postes d’accueil', en: 'Reception Desks' },
  'nav.security': { fr: 'Sécurité', en: 'Security' },
  'nav.securityOverview': { fr: 'Vue sécurité', en: 'Access Overview' },
  'nav.restrictions': { fr: 'Restrictions d’accès', en: 'Access Restrictions' },
  'nav.incidents': { fr: 'Incidents', en: 'Incidents' },
  'nav.activityLogs': { fr: 'Journaux d’activité', en: 'Activity Logs' },
  'nav.rollCall': { fr: 'Appel d’urgence', en: 'Emergency Roll Call' },
  'nav.analytics': { fr: 'Statistiques', en: 'Analytics' },
  'nav.analyticsOverview': { fr: 'Vue analytique', en: 'Overview' },
  'nav.analyticsVisitors': { fr: 'Analyse visiteurs', en: 'Visitor Analytics' },
  'nav.analyticsSites': { fr: 'Analyse sites', en: 'Site Analytics' },
  'nav.analyticsHosts': { fr: 'Analyse hôtes', en: 'Host Analytics' },
  'nav.analyticsDuration': { fr: 'Durée des visites', en: 'Visit Duration' },
  'nav.analyticsSecurity': { fr: 'Rapports sécurité', en: 'Security Reports' },
  'nav.notifications': { fr: 'Notifications', en: 'Notifications' },
  'nav.notificationCenter': { fr: 'Centre de notifications', en: 'Notification Center' },
  'nav.notificationPrefs': { fr: 'Préférences alertes', en: 'Notification Preferences' },
  'nav.administration': { fr: 'Administration', en: 'Administration' },
  'nav.iam': { fr: 'Unified IAM', en: 'Unified IAM' },
  'nav.iamDirectory': { fr: 'Identités & Comptes', en: 'Identities & Accounts' },
  'nav.iamAuthorization': { fr: 'Moteur d’Autorisation', en: 'Authorization Engine' },
  'nav.iamAuth': { fr: 'MFA, Sessions & OIDC', en: 'MFA, Sessions & OIDC' },
  'nav.iamGovernance': { fr: 'Applications & IGA', en: 'Apps & Governance' },
  'nav.iamProvisioningPhysical': { fr: 'Provisionnement & Accès Physiques', en: 'Provisioning & Physical Access' },
  'nav.users': { fr: 'Utilisateurs', en: 'Users' },
  'nav.roles': { fr: 'Rôles & Permissions', en: 'Roles & Permissions' },
  'nav.companySettings': { fr: 'Profil entreprise', en: 'Organization Settings' },
  'nav.visitorConfig': { fr: 'Config. visiteurs', en: 'Visitor Configuration' },
  'nav.workflowConfig': { fr: 'Règles d’accueil', en: 'Reception Rules' },
  'nav.localization': { fr: 'Langue & Fuseau', en: 'Language & Timezone' },
  'nav.privacy': { fr: 'Confidentialité', en: 'Privacy & Retention' },
  'nav.systemPrefs': { fr: 'Préférences', en: 'Preferences' },
  // Dashboard
  'dash.title': { fr: 'Tableau de bord', en: 'Dashboard' },
  'dash.subtitle': {
    fr: 'Suivez les visiteurs présents, enregistrez une arrivée ou imprimez un rapport en toute simplicité.',
    en: 'Track live visitors, register arrivals, or export reports effortlessly.',
  },
  'dash.presentNow': { fr: 'Visiteurs présents', en: 'Currently Present' },
  'dash.visitorsToday': { fr: 'Visiteurs aujourd’hui', en: 'Total Visitors Today' },
  'dash.expectedVisits': { fr: 'Visites attendues', en: 'Expected Visits' },
  'dash.pendingApprovals': { fr: 'Approbations en attente', en: 'Pending Approvals' },
  'dash.completed': { fr: 'Visites terminées', en: 'Completed Visits' },
  'dash.securityAlerts': { fr: 'Alertes sécurité', en: 'Security Alerts' },
  'dash.unreturnedBadges': { fr: 'Badges non restitués', en: 'Unreturned Badges' },
  'dash.avgDuration': { fr: 'Durée moyenne', en: 'Avg. Duration' },
  // Kiosk
  'kiosk.welcome': { fr: 'Bienvenue — Accueil AYO', en: 'Welcome — AYO Reception' },
  'kiosk.hasInvite': { fr: 'J’ai une invitation', en: 'I have an invitation' },
  'kiosk.newVisitor': { fr: 'Je suis un nouveau visiteur', en: 'I am a new visitor' },
  'kiosk.meetingEmployee': { fr: 'Je viens voir un collaborateur', en: 'Meeting an employee' },
  'kiosk.assistance': { fr: 'Appeler l’accueil à l’aide', en: 'Request front-desk help' },
};

export function t(key: string, lang: Language): string {
  const entry = DICTIONARY[key];
  if (!entry) return key;
  return entry[lang] || entry.fr;
}

export function formatSiteDateTime(
  isoString: string,
  timezone: string,
  lang: Language,
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
      timeZone: timezone || 'Europe/Paris',
      dateStyle: 'short',
      timeStyle: 'short',
      ...options,
    }).format(d);
  } catch {
    return isoString;
  }
}

export function formatSiteTime(isoString: string, timezone: string, lang: Language): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
      timeZone: timezone || 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return isoString;
  }
}

export const PHONE_COUNTRY_CODES = [
  { code: '+33', country: 'France' },
  { code: '+44', country: 'United Kingdom' },
  { code: '+31', country: 'Netherlands' },
  { code: '+49', country: 'Germany' },
  { code: '+32', country: 'Belgium' },
  { code: '+41', country: 'Switzerland' },
  { code: '+1', country: 'USA / Canada' },
];
