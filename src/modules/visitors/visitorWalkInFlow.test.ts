import test from 'node:test';
import assert from 'node:assert/strict';
import { executeVisitorAndOptionalWalkIn } from './visitorWalkInFlow';
import { Visit, Visitor } from '../../core/domain/types';

const makeVisitor = (id: string): Visitor => ({
  id,
  firstName: 'Awa',
  lastName: 'Koné',
  email: 'awa@example.com',
  phoneCountryCode: '+225',
  phone: '0700000001',
  organization: 'Ayo',
  jobTitle: 'CTO',
  visitorTypeId: 'vt-client',
  status: 'Active',
  preferredLanguage: 'fr',
  notes: [],
  createdAt: '2026-12-05T10:00:00Z',
  updatedAt: '2026-12-05T10:00:00Z',
});

const makeVisit = (id: string, visitorId: string): Visit => ({
  id,
  code: 'VST-2026-9999',
  visitorId,
  hostEmployeeId: 'emp-1',
  siteId: 'site-paris',
  buildingId: 'bld-par-a',
  purposeId: 'pur-meeting',
  visitorTypeId: 'vt-client',
  scheduledDate: '2026-12-05',
  scheduledTime: '10:00',
  expectedDurationMinutes: 60,
  status: 'Checked-in',
  complianceAccepted: true,
  safetyAccepted: true,
  source: 'WalkIn',
  createdAt: '2026-12-05T10:00:00Z',
  updatedAt: '2026-12-05T10:00:00Z',
});

test('1. Creates visitor without immediate walk-in', async () => {
  let walkInCalls = 0;
  const res = await executeVisitorAndOptionalWalkIn({
    visitorPayload: { firstName: 'Awa' },
    recordVisitNow: false,
    buildWalkInPayload: (visitorId) => ({ visitorId }),
    createVisitor: async () => ({ ok: true, data: makeVisitor('vis-pg-100') }),
    createWalkInVisit: async (p) => {
      walkInCalls++;
      return { ok: true, data: makeVisit('vst-1', p.visitorId) };
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.visitor?.id, 'vis-pg-100');
  assert.equal(res.visit, undefined);
  assert.equal(walkInCalls, 0);
});

test('2 & 3. Creates visitor with immediate walk-in using definitive backend ID', async () => {
  let receivedVisitorId = '';
  const res = await executeVisitorAndOptionalWalkIn({
    visitorPayload: { firstName: 'Awa' },
    recordVisitNow: true,
    buildWalkInPayload: (visitorId) => ({ visitorId }),
    createVisitor: async () => ({ ok: true, data: makeVisitor('vis-pg-definitive-99') }),
    createWalkInVisit: async (p) => {
      receivedVisitorId = p.visitorId;
      return { ok: true, data: makeVisit('vst-pg-1', p.visitorId) };
    },
  });

  assert.equal(res.ok, true);
  assert.equal(receivedVisitorId, 'vis-pg-definitive-99');
  assert.equal(res.visit?.visitorId, 'vis-pg-definitive-99');
});

test('4. Visitor creation failure aborts walk-in creation', async () => {
  let walkInCalls = 0;
  const res = await executeVisitorAndOptionalWalkIn({
    visitorPayload: { firstName: 'Awa' },
    recordVisitNow: true,
    buildWalkInPayload: (visitorId) => ({ visitorId }),
    createVisitor: async () => ({ ok: false, error: 'Duplicate email' }),
    createWalkInVisit: async (p) => {
      walkInCalls++;
      return { ok: true, data: makeVisit('vst-1', p.visitorId) };
    },
  });

  assert.equal(res.ok, false);
  assert.equal(res.error, 'Duplicate email');
  assert.equal(res.visitor, undefined);
  assert.equal(walkInCalls, 0);
});

test('5 & 6. Walk-in failure preserves saved visitor and retry creates no duplicate visitor', async () => {
  let visitorCreateCalls = 0;
  let walkInCreateCalls = 0;

  // Attempt 1: visitor succeeds, walk-in fails
  const attempt1 = await executeVisitorAndOptionalWalkIn({
    visitorPayload: { firstName: 'Awa' },
    recordVisitNow: true,
    buildWalkInPayload: (visitorId) => ({ visitorId }),
    createVisitor: async () => {
      visitorCreateCalls++;
      return { ok: true, data: makeVisitor('vis-pg-saved-1') };
    },
    createWalkInVisit: async () => {
      walkInCreateCalls++;
      return { ok: false, error: 'Badge indisponible' };
    },
  });

  assert.equal(attempt1.ok, false);
  assert.equal(attempt1.partialFailure, true);
  assert.equal(attempt1.visitor?.id, 'vis-pg-saved-1');
  assert.match(attempt1.error || '', /Badge indisponible/);
  assert.equal(visitorCreateCalls, 1);

  // Attempt 2 (retry): existingCreatedVisitor is passed -> createVisitor NOT called again
  let retryVisitorId = '';
  const attempt2 = await executeVisitorAndOptionalWalkIn({
    visitorPayload: { firstName: 'Awa' },
    recordVisitNow: true,
    existingCreatedVisitor: attempt1.visitor,
    buildWalkInPayload: (visitorId) => ({ visitorId }),
    createVisitor: async () => {
      visitorCreateCalls++;
      return { ok: true, data: makeVisitor('vis-should-not-happen') };
    },
    createWalkInVisit: async (p) => {
      walkInCreateCalls++;
      retryVisitorId = p.visitorId;
      return { ok: true, data: makeVisit('vst-pg-2', p.visitorId) };
    },
  });

  assert.equal(attempt2.ok, true);
  assert.equal(visitorCreateCalls, 1); // No duplicate visitor created!
  assert.equal(walkInCreateCalls, 2);
  assert.equal(retryVisitorId, 'vis-pg-saved-1');
});
