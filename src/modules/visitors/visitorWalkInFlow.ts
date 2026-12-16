import { Visit, Visitor } from '../../core/domain/types';
import { ActionResult } from '../../core/state/useAppStore';

export interface VisitorWalkInFlowParams<TVisitorPayload, TWalkInPayload> {
  visitorPayload: TVisitorPayload;
  recordVisitNow: boolean;
  buildWalkInPayload: (definitiveVisitorId: string) => TWalkInPayload;
  existingCreatedVisitor?: Visitor | null;
  createVisitor: (payload: TVisitorPayload) => Promise<ActionResult<Visitor>>;
  createWalkInVisit: (payload: TWalkInPayload) => Promise<ActionResult<Visit>>;
}

export interface VisitorWalkInFlowResult {
  ok: boolean;
  visitor?: Visitor;
  visit?: Visit;
  partialFailure?: boolean;
  error?: string;
}

/**
 * Executes visitor creation followed by optional walk-in creation using the
 * definitive visitor ID returned by the backend. Supports safe retry when
 * visitor creation succeeded but walk-in creation failed (no duplicate visitor).
 */
export async function executeVisitorAndOptionalWalkIn<TVisitorPayload, TWalkInPayload>(
  params: VisitorWalkInFlowParams<TVisitorPayload, TWalkInPayload>
): Promise<VisitorWalkInFlowResult> {
  let visitor = params.existingCreatedVisitor ?? undefined;

  if (!visitor) {
    const visRes = await params.createVisitor(params.visitorPayload);
    if (!visRes.ok || !visRes.data) {
      return {
        ok: false,
        error: visRes.error || 'Erreur lors de l’enregistrement du visiteur.',
      };
    }
    visitor = visRes.data;
  }

  if (!params.recordVisitNow) {
    return { ok: true, visitor };
  }

  const walkInPayload = params.buildWalkInPayload(visitor.id);
  const visitRes = await params.createWalkInVisit(walkInPayload);
  if (!visitRes.ok || !visitRes.data) {
    return {
      ok: false,
      visitor,
      partialFailure: true,
      error:
        visitRes.error ||
        'Le visiteur a été enregistré, mais la création du passage immédiat a échoué.',
    };
  }

  return { ok: true, visitor, visit: visitRes.data };
}
