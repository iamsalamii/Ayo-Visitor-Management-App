import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDashboardKPIs, computePeakHours } from './analytics/selectors';
import { useAppStore } from './state/useAppStore';
import { DEMO_NOW_ISO, DEMO_TODAY } from '../data/seed/seedData';

test('End-to-end store workflow: create visitor -> invite contractor -> approve -> check-in -> check-out -> reset', () => {
  const store = useAppStore.getState();
  store.resetDemoData();
  store.loginAsUser('usr-1');

  const initialKpis = computeDashboardKPIs(
    useAppStore.getState().domain,
    'all',
    DEMO_TODAY,
    DEMO_NOW_ISO
  );
  assert.equal(initialKpis.currentlyPresent, 4);

  // 1. Create a contractor visitor (requires approval by default)
  const visRes = useAppStore.getState().createVisitor({
    firstName: 'Lucie',
    lastName: 'Morin',
    email: 'lucie.morin@contractor-demo.fr',
    phoneCountryCode: '+33',
    phone: '612345678',
    organization: 'TechMaint SAS',
    jobTitle: 'Ingénieure CVC',
    visitorTypeId: 'vt-contractor',
    preferredLanguage: 'fr',
    status: 'Active',
    initialNote: 'Test intégration',
  });
  assert.equal(visRes.ok, true);
  assert.ok(visRes.data);

  // 2. Create invitation -> should generate Pending Approval
  const invRes = useAppStore.getState().createInvitationAndVisit({
    visitorId: visRes.data.id,
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    buildingId: 'bld-par-a',
    allowedZoneIds: ['zn-par-1'],
    purposeId: 'purp-maint',
    scheduledDate: DEMO_TODAY,
    scheduledTime: '14:00',
    durationMinutes: 90,
    instructions: 'Présenter pièce d’identité',
    requireCompliance: true,
    requireSafetyBriefing: true,
  });
  assert.equal(invRes.ok, true);
  assert.ok(invRes.data);
  assert.equal(invRes.data.visit.status, 'Pending Approval');
  assert.equal(invRes.data.invitation.status, 'Pending Approval');

  const visitId = invRes.data.visit.id;
  const approval = useAppStore
    .getState()
    .domain.approvals.find((a) => a.visitId === visitId);
  assert.ok(approval);

  // 3. Attempting check-in before approval must fail
  const availableBadge = useAppStore
    .getState()
    .domain.badges.find((b) => b.siteId === 'site-paris' && b.status === 'Available')!;
  const blockedCheckIn = useAppStore.getState().performCheckIn({
    visitId,
    badgeId: availableBadge.id,
  });
  assert.equal(blockedCheckIn.ok, false);

  // 4. Approve request -> status becomes Approved & invitation Prepared
  const approveRes = useAppStore.getState().decideApproval(approval.id, 'Approved');
  assert.equal(approveRes.ok, true);

  // 5. Perform check-in with available badge
  const checkInRes = useAppStore.getState().performCheckIn({
    visitId,
    badgeId: availableBadge.id,
    complianceAccepted: true,
    safetyAccepted: true,
  });
  assert.equal(checkInRes.ok, true);
  assert.equal(checkInRes.data?.status, 'Checked-in');

  const assignedBadge = useAppStore
    .getState()
    .domain.badges.find((b) => b.id === availableBadge.id)!;
  assert.equal(assignedBadge.status, 'Assigned');
  assert.equal(assignedBadge.assignedVisitId, visitId);

  const afterCheckInKpis = computeDashboardKPIs(
    useAppStore.getState().domain,
    'all',
    DEMO_TODAY,
    DEMO_NOW_ISO
  );
  assert.equal(afterCheckInKpis.currentlyPresent, 5);

  // 6. Check-out with badge returned -> badge returns to Available
  const checkOutRes = useAppStore.getState().performCheckOut({
    visitId,
    badgeReturned: true,
    badgeCondition: 'Available',
  });
  assert.equal(checkOutRes.ok, true);
  assert.equal(checkOutRes.data?.status, 'Checked-out');

  const returnedBadge = useAppStore
    .getState()
    .domain.badges.find((b) => b.id === availableBadge.id)!;
  assert.equal(returnedBadge.status, 'Available');
  assert.equal(returnedBadge.assignedVisitId, undefined);

  // 7. Reset restores clean seed count
  useAppStore.getState().resetDemoData();
  const resetKpis = computeDashboardKPIs(
    useAppStore.getState().domain,
    'all',
    DEMO_TODAY,
    DEMO_NOW_ISO
  );
  assert.equal(resetKpis.currentlyPresent, 4);
});

test('Restricted visitor is blocked from new invitation and check-out without badge creates incident', () => {
  const store = useAppStore.getState();
  store.resetDemoData();
  store.loginAsUser('usr-1');

  // vis-7 has an active restriction in seedData
  const restrictedInvite = useAppStore.getState().createInvitationAndVisit({
    visitorId: 'vis-7',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    buildingId: 'bld-par-a',
    allowedZoneIds: ['zn-par-1'],
    purposeId: 'purp-meet',
    scheduledDate: DEMO_TODAY,
    scheduledTime: '15:00',
    durationMinutes: 30,
    instructions: '',
    requireCompliance: false,
    requireSafetyBriefing: false,
  });
  assert.equal(restrictedInvite.ok, false);

  // Check-out active visit vst-101 without returning badge -> creates incident
  const incidentCountBefore = useAppStore.getState().domain.incidents.length;
  const coRes = useAppStore.getState().performCheckOut({
    visitId: 'vst-101',
    badgeReturned: false,
    badgeCondition: 'Lost',
    checkOutTime: '11:30',
  });
  assert.equal(coRes.ok, true);
  assert.equal(
    useAppStore.getState().domain.incidents.length,
    incidentCountBefore + 1
  );

  // Referential integrity: cannot delete site-paris because it has buildings & visits
  const delSiteRes = useAppStore.getState().deleteSite('site-paris');
  assert.equal(delSiteRes.ok, false);

  useAppStore.getState().resetDemoData();
});

test('Minimal required visitor fields: only firstName, lastName, and phone are mandatory; email-less kiosk visitors stay distinct', () => {
  const store = useAppStore.getState();
  store.resetDemoData();
  store.loginAsUser('usr-1');

  const settings = useAppStore.getState().domain.companySettings;
  assert.equal(settings.requireVisitorEmail, false);
  assert.equal(settings.requireVisitorCompany, false);
  assert.equal(settings.requireDocumentRef, false);
  assert.equal(settings.requireVisitorPhone, true);

  // 1. Create visitor with ONLY firstName, lastName, phone
  const minVisRes = useAppStore.getState().createVisitor({
    firstName: 'Amina',
    lastName: 'Diallo',
    email: '',
    phoneCountryCode: '+33',
    phone: '699887766',
    organization: '',
    jobTitle: '',
    visitorTypeId: 'vt-client',
    preferredLanguage: 'fr',
    status: 'Active',
  });
  assert.equal(minVisRes.ok, true);
  assert.ok(minVisRes.data);
  assert.equal(minVisRes.data.email, '');
  assert.equal(minVisRes.data.organization, '');

  // 2. Kiosk registration without email for two different people must NOT merge
  const k1 = useAppStore.getState().submitKioskRegistration({
    firstName: 'Paul',
    lastName: 'Riviere',
    email: '',
    phoneCountryCode: '+33',
    phone: '601020304',
    organization: '',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    purposeId: 'purp-meet',
    complianceAccepted: true,
  });
  assert.equal(k1.ok, true);

  const k2 = useAppStore.getState().submitKioskRegistration({
    firstName: 'Nora',
    lastName: 'Bouchard',
    email: '',
    phoneCountryCode: '+33',
    phone: '605060708',
    organization: '',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    purposeId: 'purp-meet',
    complianceAccepted: true,
  });
  assert.equal(k2.ok, true);

  assert.ok(k1.data?.visitorId);
  assert.ok(k2.data?.visitorId);
  assert.notEqual(k1.data.visitorId, k2.data.visitorId);

  const visitorsAfterKiosk = useAppStore.getState().domain.visitors;
  const v1 = visitorsAfterKiosk.find((v) => v.id === k1.data?.visitorId);
  const v2 = visitorsAfterKiosk.find((v) => v.id === k2.data?.visitorId);
  assert.equal(v1?.firstName, 'Paul');
  assert.equal(v2?.firstName, 'Nora');

  // 3. Re-registering the same phone + name via kiosk reuses the existing profile
  const k1Repeat = useAppStore.getState().submitKioskRegistration({
    firstName: 'Paul',
    lastName: 'Riviere',
    email: '',
    phoneCountryCode: '+33',
    phone: '601020304',
    organization: '',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    purposeId: 'purp-meet',
    complianceAccepted: true,
  });
  assert.equal(k1Repeat.ok, true);
  assert.equal(k1Repeat.data?.visitorId, k1.data.visitorId);

  useAppStore.getState().resetDemoData();
});

test('Explicit arrival and departure time capture updates duration, analytics peak hours, and rejects checkout before checkin', () => {
  const store = useAppStore.getState();
  store.resetDemoData();
  store.loginAsUser('usr-1');

  const availableBadge = useAppStore
    .getState()
    .domain.badges.find((b) => b.siteId === 'site-paris' && b.status === 'Available')!;

  const walkInRes = useAppStore.getState().createWalkInVisit({
    visitorId: 'vis-1',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    buildingId: 'bld-par-a',
    purposeId: 'purp-meet',
    durationMinutes: 60,
    checkInTime: '09:15',
    immediateCheckIn: true,
    badgeId: availableBadge.id,
    complianceAccepted: true,
    safetyAccepted: true,
  });
  assert.equal(walkInRes.ok, true);
  assert.ok(walkInRes.data);
  assert.equal(walkInRes.data.actualCheckInAt, '2026-11-15T09:15:00Z');

  const visitId = walkInRes.data.id;

  // Reject checkout earlier than arrival (08:00 < 09:15)
  const invalidCheckOut = useAppStore.getState().performCheckOut({
    visitId,
    checkOutTime: '08:00',
    badgeReturned: true,
    badgeCondition: 'Available',
  });
  assert.equal(invalidCheckOut.ok, false);

  // Valid checkout at 11:30 -> 135 minutes
  const validCheckOut = useAppStore.getState().performCheckOut({
    visitId,
    checkOutTime: '11:30',
    badgeReturned: true,
    badgeCondition: 'Available',
  });
  assert.equal(validCheckOut.ok, true);
  assert.equal(validCheckOut.data?.actualCheckOutAt, '2026-11-15T11:30:00Z');
  assert.equal(validCheckOut.data?.actualDurationMinutes, 135);

  const updatedDomain = useAppStore.getState().domain;
  const peaks = computePeakHours(updatedDomain.visits);
  const nineHourCount = peaks.find((p) => p.hour === '09:00')?.count || 0;
  assert.ok(nineHourCount >= 1);

  useAppStore.getState().resetDemoData();
});

test('Walk-in visitor on foot can record both arrival and departure times directly during registration', () => {
  const store = useAppStore.getState();
  store.resetDemoData();
  store.loginAsUser('usr-1');

  const availableBadge = useAppStore
    .getState()
    .domain.badges.find((b) => b.siteId === 'site-paris' && b.status === 'Available')!;

  // 1. Reject walk-in if departure time is earlier than arrival time (09:30 < 10:00)
  const invalidWalkIn = useAppStore.getState().createWalkInVisit({
    visitorId: 'vis-1',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    buildingId: 'bld-par-a',
    purposeId: 'purp-meet',
    durationMinutes: 60,
    checkInTime: '10:00',
    checkOutTime: '09:30',
    immediateCheckIn: true,
    badgeId: availableBadge.id,
    complianceAccepted: true,
    safetyAccepted: true,
  });
  assert.equal(invalidWalkIn.ok, false);
  assert.equal(
    useAppStore.getState().domain.badges.find((b) => b.id === availableBadge.id)?.status,
    'Available'
  );

  // 2. Valid simultaneous arrival (10:00) and departure (10:45) -> Checked-out + 45 min + badge released
  const validWalkIn = useAppStore.getState().createWalkInVisit({
    visitorId: 'vis-1',
    hostEmployeeId: 'emp-1',
    siteId: 'site-paris',
    buildingId: 'bld-par-a',
    purposeId: 'purp-meet',
    durationMinutes: 60,
    checkInTime: '10:00',
    checkOutTime: '10:45',
    immediateCheckIn: true,
    badgeId: availableBadge.id,
    complianceAccepted: true,
    safetyAccepted: true,
  });
  assert.equal(validWalkIn.ok, true);
  assert.ok(validWalkIn.data);
  assert.equal(validWalkIn.data.status, 'Checked-out');
  assert.equal(validWalkIn.data.actualCheckInAt, '2026-11-15T10:00:00Z');
  assert.equal(validWalkIn.data.actualCheckOutAt, '2026-11-15T10:45:00Z');
  assert.equal(validWalkIn.data.actualDurationMinutes, 45);
  assert.equal(
    useAppStore.getState().domain.badges.find((b) => b.id === availableBadge.id)?.status,
    'Available'
  );

  useAppStore.getState().resetDemoData();
});

