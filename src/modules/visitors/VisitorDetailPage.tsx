import { useMemo, useState } from 'react';
import { Archive, Edit3, Mail, Plus, Printer, ShieldAlert } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../../core/state/useAppStore';
import { extractTimeHm, formatDuration } from '../../core/domain/stateMachines';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { VisitorPrintSheet } from '../../shared/components/VisitorPrintSheet';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  StatusLabel,
  getVisitStatusTone,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function VisitorDetailPage({ editModeDefault = false }: { editModeDefault?: boolean }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const updateVisitor = useAppStore((s) => s.updateVisitor);
  const archiveVisitor = useAppStore((s) => s.archiveVisitor);
  const addVisitorNote = useAppStore((s) => s.addVisitorNote);
  const pushToast = useAppStore((s) => s.pushToast);

  const visitor = domain.visitors.find((v) => v.id === id);

  const [editOpen, setEditOpen] = useState(editModeDefault);
  const [printOpen, setPrintOpen] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [editForm, setEditForm] = useState({
    firstName: visitor?.firstName || '',
    lastName: visitor?.lastName || '',
    email: visitor?.email || '',
    phone: visitor?.phone || '',
    organization: visitor?.organization || '',
    jobTitle: visitor?.jobTitle || '',
  });

  const visitorVisits = useMemo(
    () => domain.visits.filter((v) => v.visitorId === id),
    [domain.visits, id]
  );
  const visitorInvitations = useMemo(
    () => domain.invitations.filter((i) => i.visitorId === id),
    [domain.invitations, id]
  );
  const visitorBadges = useMemo(
    () => domain.badges.filter((b) => b.assignedVisitorId === id),
    [domain.badges, id]
  );
  const visitorLogs = useMemo(
    () =>
      domain.activityLogs.filter(
        (l) => l.entityId === id || l.details.includes(visitor?.lastName || '__none__')
      ),
    [domain.activityLogs, id, visitor?.lastName]
  );

  if (!visitor) {
    return (
      <EmptyState
        title="Visiteur introuvable"
        description="Ce profil visiteur n’existe pas ou a été supprimé lors d’une réinitialisation."
        action={
          <Button variant="primary" onClick={() => navigate('/app/visitors')}>
            Retour aux visiteurs
          </Button>
        }
      />
    );
  }

  const vType = domain.visitorTypes.find((vt) => vt.id === visitor.visitorTypeId);
  const activeRestriction = domain.restrictions.find(
    (r) => r.visitorId === visitor.id && r.active
  );

  const maskedDocRef =
    visitor.documentRef && domain.privacySettings.maskDocumentReferences
      ? `${visitor.documentRef.slice(0, 4)}••••${visitor.documentRef.slice(-2)}`
      : visitor.documentRef;

  const handleSaveEdit = () => {
    if (!editForm.firstName.trim() || !editForm.lastName.trim() || !editForm.phone.trim()) {
      setEditError('Le prénom, le nom et le téléphone sont obligatoires.');
      return;
    }
    setEditError(null);
    const res = updateVisitor(visitor.id, {
      firstName: editForm.firstName.trim(),
      lastName: editForm.lastName.trim(),
      email: editForm.email.trim(),
      phone: editForm.phone.trim(),
      organization: editForm.organization.trim(),
      jobTitle: editForm.jobTitle.trim(),
    });
    if (res.ok) {
      pushToast({ type: 'success', title: 'Profil mis à jour' });
      setEditOpen(false);
    }
  };

  const handleAddNote = () => {
    if (!noteInput.trim()) return;
    addVisitorNote(visitor.id, noteInput);
    setNoteInput('');
    pushToast({ type: 'success', title: 'Note interne ajoutée' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${visitor.firstName} ${visitor.lastName}`}
        subtitle={`${visitor.organization || 'Particulier / Indépendant'}${
          visitor.jobTitle ? ` · ${visitor.jobTitle}` : ''
        } · ID ${visitor.id}`}
        actions={
          <>
            <Button
              variant="outline"
              icon={<Printer className="w-4 h-4" />}
              onClick={() => setPrintOpen(true)}
            >
              Imprimer la fiche
            </Button>
            {can('invitations.create') && (
              <Button
                variant="primary"
                icon={<Mail className="w-4 h-4" />}
                onClick={() => navigate(`/app/invitations/new?visitorId=${visitor.id}`)}
              >
                Inviter
              </Button>
            )}
            {can('visitors.update') && (
              <Button
                variant="outline"
                icon={<Edit3 className="w-4 h-4" />}
                onClick={() => {
                  setEditError(null);
                  setEditOpen(true);
                }}
              >
                Modifier
              </Button>
            )}
            {can('visitors.archive') && visitor.status !== 'Archived' && (
              <Button
                variant="outline"
                icon={<Archive className="w-4 h-4" />}
                onClick={() => {
                  const res = archiveVisitor(visitor.id);
                  pushToast({
                    type: res.ok ? 'info' : 'error',
                    title: res.ok ? 'Visiteur archivé' : res.error || 'Erreur',
                  });
                }}
              >
                Archiver
              </Button>
            )}
          </>
        }
      />

      {activeRestriction && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/50 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-red-900 dark:text-red-200">
              Restriction de sécurité active ({activeRestriction.scope})
            </p>
            <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">
              {activeRestriction.reason}
            </p>
          </div>
        </div>
      )}

      {/* 1-4: Info Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <p className="text-xs font-semibold text-slate-400 uppercase">1. Identité & Statut</p>
          <div className="mt-3 space-y-2 text-sm">
            <StatusLabel
              label={visitor.status}
              tone={
                visitor.status === 'Active'
                  ? 'success'
                  : visitor.status === 'Restricted'
                  ? 'danger'
                  : 'neutral'
              }
            />
            <p className="text-xs text-slate-500">
              Catégorie : <strong className="text-slate-800 dark:text-slate-200">{vType?.labelFr}</strong>
            </p>
            <p className="text-xs text-slate-500">
              Langue préférée : <strong className="uppercase">{visitor.preferredLanguage}</strong>
            </p>
          </div>
        </Card>

        <Card>
          <p className="text-xs font-semibold text-slate-400 uppercase">2. Professionnel</p>
          <div className="mt-3 space-y-1 text-sm">
            <p className="font-semibold">{visitor.organization || 'Non renseignée'}</p>
            <p className="text-xs text-slate-500">{visitor.jobTitle || 'Fonction non renseignée'}</p>
          </div>
        </Card>

        <Card>
          <p className="text-xs font-semibold text-slate-400 uppercase">3. Coordonnées</p>
          <div className="mt-3 space-y-1 text-sm">
            <p className="truncate font-medium">{visitor.email || 'E-mail non renseigné'}</p>
            <p className="text-xs font-mono text-slate-500">
              {visitor.phoneCountryCode} {visitor.phone}
            </p>
          </div>
        </Card>

        <Card>
          <p className="text-xs font-semibold text-slate-400 uppercase">
            4. Référence documentaire (Démo)
          </p>
          <div className="mt-3 space-y-1 text-sm">
            <p className="font-medium">{visitor.documentType || 'Aucune'}</p>
            <p className="text-xs font-mono text-slate-500">{maskedDocRef || 'Non renseignée'}</p>
          </div>
        </Card>
      </div>

      {/* 5-7: Visits, Invitations, Badges */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2">
          <h2 className="text-base font-bold mb-3">
            5. Historique des visites ({visitorVisits.length})
          </h2>
          {visitorVisits.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune visite enregistrée.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visitorVisits.map((v) => {
                const site = domain.sites.find((s) => s.id === v.siteId);
                const arrivalHm = v.actualCheckInAt ? extractTimeHm(v.actualCheckInAt) : null;
                const departureHm = v.actualCheckOutAt ? extractTimeHm(v.actualCheckOutAt) : null;
                return (
                  <div key={v.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold font-mono">
                        {v.code} · {v.scheduledDate} {arrivalHm || v.scheduledTime}
                      </p>
                      <p className="text-xs text-slate-500">
                        {site?.name}
                        {arrivalHm ? ` · Arrivée ${arrivalHm}` : ''}
                        {departureHm ? ` · Départ ${departureHm}` : ''}
                        {typeof v.actualDurationMinutes === 'number'
                          ? ` (${formatDuration(v.actualDurationMinutes)})`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusLabel label={v.status} tone={getVisitStatusTone(v.status)} />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/app/visits/${v.id}`)}
                      >
                        Ouvrir
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <h2 className="text-base font-bold mb-3">
              6. Invitations ({visitorInvitations.length})
            </h2>
            {visitorInvitations.length === 0 ? (
              <p className="text-xs text-slate-500">Aucune invitation.</p>
            ) : (
              <div className="space-y-2">
                {visitorInvitations.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => navigate(`/app/invitations/${inv.id}`)}
                    className="w-full text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center justify-between text-xs cursor-pointer"
                  >
                    <span className="font-mono font-semibold">{inv.code}</span>
                    <StatusLabel label={inv.status} tone={getVisitStatusTone(inv.status)} />
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="text-base font-bold mb-3">
              7. Badges actuellement associés ({visitorBadges.length})
            </h2>
            {visitorBadges.length === 0 ? (
              <p className="text-xs text-slate-500">Aucun badge actif associé.</p>
            ) : (
              <div className="space-y-2">
                {visitorBadges.map((b) => (
                  <div
                    key={b.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                  >
                    <span className="font-mono font-bold">{b.badgeNumber}</span>
                    <StatusLabel label={b.status} tone="indigo" />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* 8-10: Notes internes & Journal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <h2 className="text-base font-bold mb-3">8. Notes internes</h2>
          <div className="flex gap-2 mb-4">
            <input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Ajouter une note de réception ou sécurité..."
              className={inputClassName}
            />
            <Button
              variant="secondary"
              icon={<Plus className="w-4 h-4" />}
              onClick={handleAddNote}
            >
              Ajouter
            </Button>
          </div>
          {visitor.notes.length === 0 ? (
            <p className="text-xs text-slate-500">Aucune note interne.</p>
          ) : (
            <div className="space-y-2.5">
              {visitor.notes.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 text-xs"
                >
                  <p className="text-slate-800 dark:text-slate-200">{n.content}</p>
                  <p className="text-slate-400 mt-1">
                    {n.authorName} · {n.createdAt.slice(0, 10)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="text-base font-bold mb-3">9. Journal des modifications simulé</h2>
          {visitorLogs.length === 0 ? (
            <p className="text-xs text-slate-500">Aucune trace récente pour ce visiteur.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {visitorLogs.slice(0, 6).map((l) => (
                <div
                  key={l.id}
                  className="py-2 border-b last:border-0 border-slate-100 dark:border-slate-800"
                >
                  <p className="font-medium text-slate-800 dark:text-slate-200">{l.details}</p>
                  <p className="text-slate-400 font-mono mt-0.5">
                    {l.timestamp.slice(0, 16).replace('T', ' ')} · {l.actorName}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Modifier le profil visiteur"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleSaveEdit}>
              Enregistrer
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClassName}>Prénom *</label>
            <input
              value={editForm.firstName}
              onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input
              value={editForm.lastName}
              onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Téléphone *</label>
            <input
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>E-mail (optionnel)</label>
            <input
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Organisation (optionnel)</label>
            <input
              value={editForm.organization}
              onChange={(e) => setEditForm({ ...editForm, organization: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Fonction (optionnel)</label>
            <input
              value={editForm.jobTitle}
              onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
              className={inputClassName}
            />
          </div>
        </div>
        {editError && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400 mt-3">
            {editError}
          </p>
        )}
      </Modal>

      <VisitorPrintSheet
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        visitors={[visitor]}
      />
    </div>
  );
}
