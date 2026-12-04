import { useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Approval } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function ApprovalsPage() {
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const decideApproval = useAppStore((s) => s.decideApproval);
  const pushToast = useAppStore((s) => s.pushToast);

  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Approved' | 'Rejected'>('all');
  const [rejectTarget, setRejectTarget] = useState<Approval | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const approvals = useMemo(() => {
    return domain.approvals.filter((a) => {
      if (activeSiteId !== 'all' && a.siteId !== activeSiteId) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      return true;
    });
  }, [domain.approvals, activeSiteId, statusFilter]);

  const handleApprove = (app: Approval) => {
    const res = decideApproval(app.id, 'Approved', 'Validation approuvée.');
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Action impossible', description: res.error });
    } else {
      pushToast({
        type: 'success',
        title: 'Demande approuvée',
        description: 'La visite est prête pour le check-in.',
      });
    }
  };

  const handleRejectSubmit = () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      pushToast({ type: 'warning', title: 'Motif requis pour un refus' });
      return;
    }
    const res = decideApproval(rejectTarget.id, 'Rejected', rejectReason);
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Action impossible', description: res.error });
    } else {
      pushToast({ type: 'info', title: 'Demande refusée', description: rejectReason });
      setRejectTarget(null);
      setRejectReason('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflow d’approbation"
        subtitle="Validez ou refusez les demandes d’accès nécessitant une autorisation hôte ou sécurité."
        actions={
          <div className="inline-flex p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(['all', 'Pending', 'Approved', 'Rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  statusFilter === st
                    ? 'bg-indigo-700 text-white dark:bg-indigo-600'
                    : 'text-slate-600 dark:text-slate-400 hover:text-indigo-700'
                }`}
              >
                {st === 'all' ? 'Toutes' : st}
              </button>
            ))}
          </div>
        }
      />

      {approvals.length === 0 ? (
        <EmptyState
          title="Aucune demande d’approbation"
          description="Aucune demande ne correspond aux filtres actuels."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {approvals.map((app) => {
            const visitor = domain.visitors.find((v) => v.id === app.visitorId);
            const approver = domain.employees.find((e) => e.id === app.approverEmployeeId);
            const site = domain.sites.find((s) => s.id === app.siteId);
            const visit = domain.visits.find((v) => v.id === app.visitId);

            return (
              <Card key={app.id} className="flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-bold text-slate-900 dark:text-white">
                        {visitor?.firstName} {visitor?.lastName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {visitor?.organization} · {site?.name}
                      </p>
                    </div>
                    <StatusLabel
                      label={app.status}
                      tone={
                        app.status === 'Approved'
                          ? 'success'
                          : app.status === 'Rejected'
                          ? 'danger'
                          : 'warning'
                      }
                    />
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p>
                      Demandeur : <strong>{app.requestedByName}</strong>
                    </p>
                    <p>
                      Approbateur désigné :{' '}
                      <strong>
                        {approver?.firstName} {approver?.lastName}
                      </strong>
                    </p>
                    {visit && (
                      <p className="font-mono">
                        Visite {visit.code} · {visit.scheduledDate} {visit.scheduledTime}
                      </p>
                    )}
                    {app.decisionReason && (
                      <p className="pt-1 italic text-slate-500">Décision : {app.decisionReason}</p>
                    )}
                  </div>
                </div>

                {app.status === 'Pending' && can('visits.approve') && (
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<XCircle className="w-3.5 h-3.5 text-red-600" />}
                      onClick={() => {
                        setRejectTarget(app);
                        setRejectReason('');
                      }}
                    >
                      Refuser
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                      onClick={() => handleApprove(app)}
                    >
                      Approuver
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Refuser la demande de visite"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Annuler
            </Button>
            <Button variant="danger" onClick={handleRejectSubmit}>
              Confirmer le refus
            </Button>
          </>
        }
      >
        <div>
          <label className={labelClassName}>Motif du refus *</label>
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            className={inputClassName}
            placeholder="Ex: Zone non autorisée sans escorte ou créneau indisponible..."
          />
        </div>
      </Modal>
    </div>
  );
}
