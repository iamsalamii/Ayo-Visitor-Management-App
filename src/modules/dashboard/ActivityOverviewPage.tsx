import { useMemo } from 'react';
import { Activity, Clock } from 'lucide-react';
import { formatSiteDateTime } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { Card, PageHeader, StatusLabel } from '../../shared/components/UI';

export function ActivityOverviewPage() {
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const language = useAppStore((s) => s.language);

  const logs = useMemo(
    () =>
      domain.activityLogs.filter(
        (l) => activeSiteId === 'all' || !l.siteId || l.siteId === activeSiteId
      ),
    [domain.activityLogs, activeSiteId]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activité globale des opérations"
        subtitle="Flux chronologique unifié des actions réalisées dans le back-office et la borne Kiosk (simulation locale)."
      />

      <Card>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {logs.map((log) => {
            const site = domain.sites.find((s) => s.id === log.siteId);
            return (
              <div
                key={log.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {log.details}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {log.actorName} ({log.actorRole}) ·{' '}
                      <span className="font-mono">{log.entityType} {log.entityId}</span>
                      {site ? ` · ${site.code}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <StatusLabel label={log.action} tone="neutral" />
                  <span className="text-xs font-mono text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatSiteDateTime(log.timestamp, site?.timezone || 'Europe/Paris', language)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
