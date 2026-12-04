import { DomainState, Visit } from '../domain/types';
import { calculateVisitDurationMinutes, isVisitOverdue } from '../domain/stateMachines';

export interface DashboardKPIs {
  totalVisitorsToday: number;
  currentlyPresent: number;
  expectedVisitsToday: number;
  pendingCheckIns: number;
  pendingApprovals: number;
  completedVisits: number;
  cancelledVisits: number;
  openSecurityAlerts: number;
  unreturnedBadges: number;
  overdueVisits: number;
  averageDurationMinutes: number;
}

export function filterVisitsBySiteAndPeriod(
  visits: Visit[],
  siteId: string | 'all',
  daysWindow?: 7 | 30 | 90,
  referenceDateYmd = '2026-11-15'
): Visit[] {
  const refMs = new Date(`${referenceDateYmd}T23:59:59Z`).getTime();
  return visits.filter((v) => {
    if (siteId !== 'all' && v.siteId !== siteId) return false;
    if (daysWindow) {
      const visitMs = new Date(`${v.scheduledDate}T12:00:00Z`).getTime();
      const diffDays = (refMs - visitMs) / 86400000;
      if (diffDays < -7 || diffDays > daysWindow) return false;
    }
    return true;
  });
}

export function computeDashboardKPIs(
  state: DomainState,
  siteId: string | 'all',
  todayYmd = '2026-11-15',
  nowIso = '2026-11-15T10:48:00Z'
): DashboardKPIs {
  const siteVisits = state.visits.filter((v) => siteId === 'all' || v.siteId === siteId);
  const todayVisits = siteVisits.filter((v) => v.scheduledDate === todayYmd);

  const uniqueVisitorsToday = new Set(
    todayVisits
      .filter((v) => v.status !== 'Cancelled' && v.status !== 'Rejected')
      .map((v) => v.visitorId)
  );

  const currentlyPresent = siteVisits.filter((v) => v.status === 'Checked-in').length;
  const expectedVisitsToday = todayVisits.filter(
    (v) => v.status === 'Scheduled' || v.status === 'Approved' || v.status === 'Pending Approval'
  ).length;
  const pendingCheckIns = todayVisits.filter(
    (v) => v.status === 'Scheduled' || v.status === 'Approved'
  ).length;

  const pendingApprovals = state.approvals.filter(
    (a) => a.status === 'Pending' && (siteId === 'all' || a.siteId === siteId)
  ).length;

  const completedVisits = siteVisits.filter((v) => v.status === 'Checked-out').length;
  const cancelledVisits = siteVisits.filter((v) => v.status === 'Cancelled').length;

  const openSecurityAlerts = state.incidents.filter(
    (i) =>
      (i.status === 'Open' || i.status === 'Under Review' || i.status === 'In Progress') &&
      (siteId === 'all' || i.siteId === siteId)
  ).length;

  const unreturnedBadges = state.badges.filter((b) => {
    if (siteId !== 'all' && b.siteId !== siteId) return false;
    if (b.status !== 'Assigned') return false;
    if (!b.assignedVisitId) return true;
    const linkedVisit = state.visits.find((v) => v.id === b.assignedVisitId);
    return linkedVisit ? linkedVisit.status === 'Checked-out' || isVisitOverdue(linkedVisit, nowIso) : true;
  }).length;

  const overdueVisits = siteVisits.filter((v) => isVisitOverdue(v, nowIso)).length;

  const durations = siteVisits
    .filter((v) => v.status === 'Checked-out' && v.actualCheckInAt && v.actualCheckOutAt)
    .map((v) => v.actualDurationMinutes ?? calculateVisitDurationMinutes(v.actualCheckInAt!, v.actualCheckOutAt!));

  const averageDurationMinutes =
    durations.length > 0 ? Math.round(durations.reduce((sum, d) => sum + d, 0) / durations.length) : 0;

  return {
    totalVisitorsToday: uniqueVisitorsToday.size,
    currentlyPresent,
    expectedVisitsToday,
    pendingCheckIns,
    pendingApprovals,
    completedVisits,
    cancelledVisits,
    openSecurityAlerts,
    unreturnedBadges,
    overdueVisits,
    averageDurationMinutes,
  };
}

export function computeVisitorEvolutionSeries(
  visits: Visit[],
  siteId: string | 'all',
  days: 7 | 30 | 90,
  referenceDateYmd = '2026-11-15'
): { date: string; label: string; total: number; checkedIn: number; completed: number }[] {
  const ref = new Date(`${referenceDateYmd}T12:00:00Z`);
  const buckets: { date: string; label: string; total: number; checkedIn: number; completed: number }[] = [];
  const step = days === 90 ? 7 : days === 30 ? 3 : 1;

  for (let offset = days - 1; offset >= 0; offset -= step) {
    const d = new Date(ref.getTime() - offset * 86400000);
    const ymd = d.toISOString().slice(0, 10);
    const windowStart = new Date(d.getTime() - (step - 1) * 86400000).toISOString().slice(0, 10);

    const matching = visits.filter((v) => {
      if (siteId !== 'all' && v.siteId !== siteId) return false;
      if (step === 1) return v.scheduledDate === ymd;
      return v.scheduledDate >= windowStart && v.scheduledDate <= ymd;
    });

    const monthShort = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
    buckets.push({
      date: ymd,
      label: monthShort,
      total: matching.length,
      checkedIn: matching.filter((v) => v.status === 'Checked-in').length,
      completed: matching.filter((v) => v.status === 'Checked-out').length,
    });
  }

  return buckets;
}

export function computeDistributionByVisitorType(
  state: DomainState,
  visits: Visit[],
  lang: 'fr' | 'en'
): { id: string; name: string; count: number; color: string }[] {
  const colorMap: Record<string, string> = {
    indigo: '#4338CA',
    emerald: '#16A34A',
    amber: '#D97706',
    sky: '#0284C7',
    rose: '#DC2626',
    slate: '#64748B',
  };

  const distinctPalette = [
    '#4338CA', // indigo
    '#D97706', // amber
    '#0284C7', // sky
    '#7C3AED', // violet
    '#16A34A', // emerald
    '#64748B', // slate
    '#0D9488', // teal
    '#E11D48', // rose
  ];

  return state.visitorTypes
    .filter((vt) => vt.active)
    .map((vt, idx) => ({
      id: vt.id,
      name: lang === 'fr' ? vt.labelFr : vt.labelEn,
      count: visits.filter((v) => v.visitorTypeId === vt.id).length,
      color: distinctPalette[idx % distinctPalette.length] || colorMap[vt.color] || '#4338CA',
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function computeDistributionBySite(
  state: DomainState,
  visits: Visit[]
): { id: string; name: string; code: string; count: number; activeCount: number }[] {
  return state.sites.map((site) => {
    const siteVisits = visits.filter((v) => v.siteId === site.id);
    return {
      id: site.id,
      name: site.name,
      code: site.code,
      count: siteVisits.length,
      activeCount: siteVisits.filter((v) => v.status === 'Checked-in').length,
    };
  });
}

export function computeDistributionByPurpose(
  state: DomainState,
  visits: Visit[],
  lang: 'fr' | 'en'
): { id: string; name: string; count: number }[] {
  return state.visitPurposes
    .map((p) => ({
      id: p.id,
      name: lang === 'fr' ? p.labelFr : p.labelEn,
      count: visits.filter((v) => v.purposeId === p.id).length,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function computePeakHours(visits: Visit[]): { hour: string; count: number }[] {
  const hours = [
    '07:00',
    '08:00',
    '09:00',
    '10:00',
    '11:00',
    '12:00',
    '13:00',
    '14:00',
    '15:00',
    '16:00',
    '17:00',
    '18:00',
  ];
  return hours.map((h) => {
    const prefix = h.slice(0, 2);
    const count = visits.filter((v) => {
      const arrivalHour = v.actualCheckInAt ? v.actualCheckInAt.slice(11, 13) : v.scheduledTime.slice(0, 2);
      return arrivalHour === prefix;
    }).length;
    return { hour: h, count };
  });
}

export function computeHostActivity(
  state: DomainState,
  visits: Visit[]
): { hostId: string; hostName: string; department: string; totalVisits: number; activeNow: number }[] {
  return state.employees
    .filter((e) => e.isHost)
    .map((emp) => {
      const empVisits = visits.filter((v) => v.hostEmployeeId === emp.id);
      const dept = state.departments.find((d) => d.id === emp.departmentId);
      return {
        hostId: emp.id,
        hostName: `${emp.firstName} ${emp.lastName}`,
        department: dept ? dept.name : '—',
        totalVisits: empVisits.length,
        activeNow: empVisits.filter((v) => v.status === 'Checked-in').length,
      };
    })
    .filter((h) => h.totalVisits > 0)
    .sort((a, b) => b.totalVisits - a.totalVisits);
}
