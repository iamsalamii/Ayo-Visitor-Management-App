import { useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { NotificationCategory } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import { Button, Card, EmptyState, PageHeader, StatusLabel } from '../../shared/components/UI';

export function NotificationsPage({ preferencesOnly = false }: { preferencesOnly?: boolean }) {
  const navigate = useNavigate();
  const domain = useAppStore((s) => s.domain);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const updateNotificationPreferences = useAppStore((s) => s.updateNotificationPreferences);
  const pushToast = useAppStore((s) => s.pushToast);

  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');

  const filtered = useMemo(() => {
    return domain.notifications.filter(
      (n) => categoryFilter === 'all' || n.category === categoryFilter
    );
  }, [domain.notifications, categoryFilter]);

  if (preferencesOnly) {
    const prefs = domain.notificationPreferences;
    const items: { key: keyof typeof prefs; label: string; desc: string }[] = [
      { key: 'arrivals', label: 'Arrivées visiteurs', desc: 'Alertes lors du check-in ou arrivée sur borne Kiosk.' },
      { key: 'approvals', label: 'Demandes d’approbation', desc: 'Alertes lorsqu’une visite attend une validation.' },
      { key: 'overstays', label: 'Dépassements de durée', desc: 'Alertes si une visite active dépasse sa durée prévue.' },
      { key: 'security', label: 'Sécurité & Restrictions', desc: 'Incidents déclarés et tentatives d’accès refusées.' },
      { key: 'badges', label: 'Gestion des badges', desc: 'Alertes de badges perdus ou non restitués.' },
    ];
    return (
      <div className="space-y-6 max-w-2xl">
        <PageHeader
          title="Préférences de notifications"
          subtitle="Configurez les alertes locales générées par les opérations de démonstration."
        />
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item) => (
            <label
              key={item.key}
              className="py-4 flex items-center justify-between gap-4 cursor-pointer"
            >
              <div>
                <p className="text-sm font-semibold">{item.label}</p>
                <p className="text-xs text-slate-500">{item.desc}</p>
              </div>
              <input
                type="checkbox"
                checked={prefs[item.key]}
                onChange={(e) => {
                  updateNotificationPreferences({ [item.key]: e.target.checked });
                  pushToast({ type: 'info', title: 'Préférence enregistrée' });
                }}
              />
            </label>
          ))}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Centre de notifications"
        subtitle="Notifications générées exclusivement par les actions métier simulées."
        actions={
          <Button
            variant="outline"
            icon={<CheckCheck className="w-4 h-4" />}
            onClick={markAllNotificationsRead}
          >
            Tout marquer comme lu
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {(['all', 'Arrivals', 'Approvals', 'Security', 'Invitations', 'Departures'] as const).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-indigo-700 text-white border-indigo-700 dark:bg-indigo-600 dark:border-indigo-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-50/60 hover:text-indigo-800'
              }`}
            >
              {cat === 'all' ? 'Toutes' : cat}
            </button>
          )
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-6 h-6" />}
          title="Aucune notification"
          description="Aucune alerte ne correspond à cette catégorie."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => (
            <Card
              key={n.id}
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                !n.read ? 'border-indigo-300 dark:border-indigo-800' : ''
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <StatusLabel label={n.category} tone={n.read ? 'neutral' : 'indigo'} />
                  <span className="text-xs font-mono text-slate-400">
                    {n.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{n.message}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => markNotificationRead(n.id, !n.read)}
                >
                  {n.read ? 'Marquer non lu' : 'Marquer lu'}
                </Button>
                {n.targetRoute && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      markNotificationRead(n.id, true);
                      navigate(n.targetRoute!);
                    }}
                  >
                    Ouvrir
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
