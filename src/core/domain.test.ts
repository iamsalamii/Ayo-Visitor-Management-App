import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateVisitDurationMinutes,
  canTransitionBadge,
  canTransitionIncident,
  canTransitionInvitation,
  canTransitionVisit,
  combineDateAndTimeIso,
  extractTimeHm,
  isVisitorRestrictedForSite,
  isVisitOverdue,
} from './domain/stateMachines';
import { DEFAULT_ROLES, getAccessibleSiteIds, hasPermission } from './permissions/permissions';
import {
  computeDashboardKPIs,
  computeDistributionByVisitorType,
  computePeakHours,
} from './analytics/selectors';
import { serializeToCsv } from './export/csv';
import { createSeedData, DEMO_NOW_ISO, DEMO_TODAY } from '../data/seed/seedData';

test('Visit state machine enforces valid and invalid transitions', () => {
  assert.equal(canTransitionVisit('Scheduled', 'Checked-in').ok, true);
  assert.equal(canTransitionVisit('Pending Approval', 'Approved').ok, true);
  assert.equal(canTransitionVisit('Checked-in', 'Checked-out').ok, true);
  assert.equal(canTransitionVisit('Checked-out', 'Checked-in').ok, false);
  assert.equal(canTransitionVisit('Checked-out', 'Checked-in', { allowCorrection: true }).ok, true);
  assert.equal(canTransitionVisit('Cancelled', 'Checked-in').ok, false);
});

test('Invitation, Badge, and Incident state machines enforce transitions', () => {
  assert.equal(canTransitionInvitation('Prepared', 'Used').ok, true);
  assert.equal(canTransitionInvitation('Cancelled', 'Prepared').ok, false);
  assert.equal(canTransitionBadge('Available', 'Assigned').ok, true);
  assert.equal(canTransitionBadge('Lost', 'Assigned').ok, false);
  assert.equal(canTransitionIncident('Open', 'Under Review').ok, true);
  assert.equal(canTransitionIncident('Closed', 'Open').ok, false);
});

test('Duration and overdue calculations work deterministically', () => {
  const mins = calculateVisitDurationMinutes('2026-11-15T08:00:00Z', '2026-11-15T09:45:00Z');
  assert.equal(mins, 105);

  const seed = createSeedData();
  const overdueVisit = seed.visits.find((v) => v.id === 'vst-102')!;
  assert.equal(isVisitOverdue(overdueVisit, DEMO_NOW_ISO), true);

  const nominalVisit = seed.visits.find((v) => v.id === 'vst-101')!;
  assert.equal(isVisitOverdue(nominalVisit, DEMO_NOW_ISO), false);
});

test('Visitor access restriction matches All Sites and Site Specific scopes', () => {
  const seed = createSeedData();
  const restricted = isVisitorRestrictedForSite('vis-7', 'site-paris', seed.restrictions, DEMO_TODAY);
  assert.ok(restricted);
  const unrestricted = isVisitorRestrictedForSite('vis-1', 'site-paris', seed.restrictions, DEMO_TODAY);
  assert.equal(unrestricted, undefined);
});

test('RBAC permission & site scoping logic', () => {
  const seed = createSeedData();
  const admin = seed.users.find((u) => u.roleId === 'super_admin')!;
  const receptionist = seed.users.find((u) => u.roleId === 'receptionist')!;
  const auditor = seed.users.find((u) => u.roleId === 'auditor')!;

  assert.equal(hasPermission(admin, DEFAULT_ROLES, 'settings.manage'), true);
  assert.equal(hasPermission(receptionist, DEFAULT_ROLES, 'visits.checkin'), true);
  assert.equal(hasPermission(receptionist, DEFAULT_ROLES, 'settings.manage'), false);
  assert.equal(hasPermission(auditor, DEFAULT_ROLES, 'reports.view'), true);
  assert.equal(hasPermission(auditor, DEFAULT_ROLES, 'visits.checkin'), false);

  const recSites = getAccessibleSiteIds(receptionist, seed.sites.map((s) => s.id));
  assert.deepEqual(recSites, ['site-paris', 'site-lyon']);
});

test('Dashboard KPIs derive accurately from seed dataset', () => {
  const seed = createSeedData();
  const allKpis = computeDashboardKPIs(seed, 'all', DEMO_TODAY, DEMO_NOW_ISO);
  assert.equal(allKpis.currentlyPresent, 4);
  assert.equal(allKpis.pendingApprovals, 2);
  assert.equal(allKpis.overdueVisits, 1);

  const parisKpis = computeDashboardKPIs(seed, 'site-paris', DEMO_TODAY, DEMO_NOW_ISO);
  assert.equal(parisKpis.currentlyPresent, 2);

  const byType = computeDistributionByVisitorType(seed, seed.visits, 'fr');
  assert.ok(byType.length > 0);
  assert.equal(
    byType.reduce((acc, item) => acc + item.count, 0),
    seed.visits.length
  );
});

test('CSV serialization escapes quotes, commas, and newlines properly', () => {
  const csv = serializeToCsv(
    [
      { name: 'Benoît, Hélène', org: 'Orion "Cloud"' },
      { name: 'Simple', org: 'Acme' },
    ],
    [
      { key: 'name', header: 'Nom' },
      { key: 'org', header: 'Organisation' },
    ]
  );
  assert.equal(csv, 'Nom,Organisation\n"Benoît, Hélène","Orion ""Cloud"""\nSimple,Acme');
});

test('Arrival/departure helpers and computePeakHours prioritize actualCheckInAt over scheduledTime', () => {
  const iso = combineDateAndTimeIso('2026-11-15', '09:15');
  assert.equal(iso, '2026-11-15T09:15:00Z');
  assert.equal(extractTimeHm(iso), '09:15');

  const seed = createSeedData();
  const baseVisit = seed.visits[0];
  const shiftedVisit = {
    ...baseVisit,
    id: 'vst-peak-shift',
    scheduledTime: '09:00',
    actualCheckInAt: '2026-11-15T11:25:00Z',
  };
  const plannedOnlyVisit = {
    ...baseVisit,
    id: 'vst-peak-planned',
    scheduledTime: '14:30',
    actualCheckInAt: undefined,
  };

  const peaks = computePeakHours([shiftedVisit, plannedOnlyVisit]);
  assert.equal(peaks.find((p) => p.hour === '09:00')?.count, 0);
  assert.equal(peaks.find((p) => p.hour === '11:00')?.count, 1);
  assert.equal(peaks.find((p) => p.hour === '14:00')?.count, 1);
});
