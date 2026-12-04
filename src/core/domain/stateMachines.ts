import {
  AccessRestriction,
  BadgeStatus,
  IncidentStatus,
  InvitationStatus,
  Visit,
  VisitStatus,
} from './types';

export const VISIT_TRANSITIONS: Record<VisitStatus, VisitStatus[]> = {
  Scheduled: ['Pending Approval', 'Approved', 'Checked-in', 'Cancelled', 'Expired', 'No-show', 'Rejected'],
  'Pending Approval': ['Approved', 'Rejected', 'Cancelled', 'Expired'],
  Approved: ['Checked-in', 'Cancelled', 'Expired', 'No-show'],
  'Checked-in': ['Checked-out'],
  'Checked-out': ['Checked-in'], // Only via explicit check-out error correction
  Rejected: [],
  Cancelled: [],
  Expired: [],
  'No-show': [],
};

export const INVITATION_TRANSITIONS: Record<InvitationStatus, InvitationStatus[]> = {
  Draft: ['Pending Approval', 'Approved', 'Prepared', 'Cancelled'],
  'Pending Approval': ['Approved', 'Rejected', 'Cancelled', 'Expired'],
  Approved: ['Prepared', 'Used', 'Cancelled', 'Expired'],
  Prepared: ['Used', 'Cancelled', 'Expired'],
  Used: [],
  Rejected: [],
  Cancelled: [],
  Expired: [],
};

export const BADGE_TRANSITIONS: Record<BadgeStatus, BadgeStatus[]> = {
  Available: ['Assigned', 'Lost', 'Damaged', 'Disabled', 'Under Maintenance'],
  Assigned: ['Available', 'Lost', 'Damaged', 'Disabled'],
  Lost: ['Available', 'Disabled'],
  Damaged: ['Under Maintenance', 'Disabled', 'Available'],
  Disabled: ['Available', 'Under Maintenance'],
  'Under Maintenance': ['Available', 'Disabled'],
};

export const INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  Open: ['Under Review', 'In Progress', 'Resolved', 'Closed'],
  'Under Review': ['In Progress', 'Resolved', 'Closed'],
  'In Progress': ['Resolved', 'Closed'],
  Resolved: ['Closed', 'In Progress'],
  Closed: [],
};

export function canTransitionVisit(
  from: VisitStatus,
  to: VisitStatus,
  options?: { allowCorrection?: boolean }
): { ok: boolean; reason?: string } {
  if (from === to) return { ok: false, reason: 'Status is already set to target value.' };
  if (from === 'Checked-out' && to === 'Checked-in' && !options?.allowCorrection) {
    return {
      ok: false,
      reason: 'A completed visit cannot become active again without an explicit correction action.',
    };
  }
  const allowed = VISIT_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    return { ok: false, reason: `Transition from "${from}" to "${to}" is not permitted.` };
  }
  return { ok: true };
}

export function canTransitionInvitation(
  from: InvitationStatus,
  to: InvitationStatus
): { ok: boolean; reason?: string } {
  if (from === to) return { ok: false, reason: 'Invitation already has this status.' };
  const allowed = INVITATION_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    return { ok: false, reason: `Invitation transition "${from}" -> "${to}" is not permitted.` };
  }
  return { ok: true };
}

export function canTransitionBadge(
  from: BadgeStatus,
  to: BadgeStatus
): { ok: boolean; reason?: string } {
  if (from === to) return { ok: false, reason: 'Badge already has this status.' };
  const allowed = BADGE_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    return { ok: false, reason: `Badge transition "${from}" -> "${to}" is not permitted.` };
  }
  return { ok: true };
}

export function canTransitionIncident(
  from: IncidentStatus,
  to: IncidentStatus
): { ok: boolean; reason?: string } {
  if (from === to) return { ok: false, reason: 'Incident already has this status.' };
  const allowed = INCIDENT_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    return { ok: false, reason: `Incident transition "${from}" -> "${to}" is not permitted.` };
  }
  return { ok: true };
}

export function calculateVisitDurationMinutes(
  checkInIso: string,
  checkOutOrNowIso: string
): number {
  const start = new Date(checkInIso).getTime();
  const end = new Date(checkOutOrNowIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.round((end - start) / 60000));
}

export function isVisitOverdue(visit: Visit, nowIso: string): boolean {
  if (visit.status !== 'Checked-in' || !visit.actualCheckInAt) return false;
  const elapsed = calculateVisitDurationMinutes(visit.actualCheckInAt, nowIso);
  return elapsed > visit.expectedDurationMinutes;
}

export function isVisitorRestrictedForSite(
  visitorId: string,
  siteId: string,
  restrictions: AccessRestriction[],
  referenceDateYmd: string
): AccessRestriction | undefined {
  return restrictions.find((r) => {
    if (!r.active || r.visitorId !== visitorId) return false;
    if (r.scope === 'Site Specific' && r.siteId !== siteId) return false;
    if (r.startDate > referenceDateYmd) return false;
    if (r.endDate && r.endDate < referenceDateYmd) return false;
    return true;
  });
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m.toString().padStart(2, '0')}m`;
}

export function getCurrentTimeHm(now = new Date()): string {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function extractTimeHm(isoOrTime?: string): string {
  if (!isoOrTime) return '';
  if (/^\d{2}:\d{2}$/.test(isoOrTime)) return isoOrTime;
  const tIndex = isoOrTime.indexOf('T');
  if (tIndex !== -1 && isoOrTime.length >= tIndex + 6) {
    return isoOrTime.slice(tIndex + 1, tIndex + 6);
  }
  return '';
}

export function combineDateAndTimeIso(dateYmd: string, timeHm?: string): string {
  const cleanTime = timeHm && /^\d{2}:\d{2}$/.test(timeHm) ? timeHm : getCurrentTimeHm();
  return `${dateYmd}T${cleanTime}:00Z`;
}

