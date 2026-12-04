import { QRCodeSVG } from 'qrcode.react';
import { Printer, ShieldCheck } from 'lucide-react';
import { BadgeTemplate } from '../../core/domain/types';
import { Button } from './UI';

export function BadgeCardPrint({
  badgeNumber,
  visitorName,
  organization,
  hostName,
  siteName,
  zoneName,
  dateLabel,
  qrValue,
  template,
  showPrintButton = true,
}: {
  badgeNumber: string;
  visitorName: string;
  organization: string;
  hostName: string;
  siteName: string;
  zoneName?: string;
  dateLabel: string;
  qrValue: string;
  template: BadgeTemplate;
  showPrintButton?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="print-surface mx-auto w-full max-w-[340px] rounded-2xl border-2 border-slate-300 dark:border-slate-700 bg-white text-slate-900 overflow-hidden shadow-sm">
        {/* Top Accent Header */}
        <div
          className="px-5 py-3.5 text-white flex items-center justify-between"
          style={{ backgroundColor: template.accentColor || '#4338CA' }}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" />
            <span className="font-display font-bold text-sm tracking-tight">AYO</span>
          </div>
          <span className="text-[11px] font-mono font-semibold uppercase tracking-wider opacity-90">
            {template.category}
          </span>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Visiteur Autorisé (Démo)
              </p>
              <h3 className="text-xl font-bold text-slate-900 mt-0.5 truncate">{visitorName}</h3>
              {template.showCompany && organization && (
                <p className="text-sm font-medium text-slate-600 truncate">{organization}</p>
              )}
            </div>
            {template.showPhoto && (
              <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-sm font-bold text-slate-600 shrink-0">
                {visitorName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div>
              <span className="text-slate-400 block">Site</span>
              <span className="font-semibold text-slate-800">{siteName}</span>
            </div>
            {template.showHost && (
              <div>
                <span className="text-slate-400 block">Hôte</span>
                <span className="font-semibold text-slate-800">{hostName}</span>
              </div>
            )}
            {template.showZone && zoneName && (
              <div>
                <span className="text-slate-400 block">Zone autorisée</span>
                <span className="font-semibold text-slate-800">{zoneName}</span>
              </div>
            )}
            <div>
              <span className="text-slate-400 block">Date</span>
              <span className="font-mono font-semibold text-slate-800">{dateLabel}</span>
            </div>
          </div>

          {/* QR Code & Badge ID */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] text-slate-400 block">N° Badge</span>
              <span className="text-sm font-mono font-bold text-slate-900">{badgeNumber}</span>
              <span className="block text-[10px] text-slate-400 mt-0.5">
                QR Code de démonstration
              </span>
            </div>
            {template.showQrCode && (
              <div className="p-1.5 bg-white border border-slate-200 rounded-lg">
                <QRCodeSVG value={qrValue} size={64} level="M" />
              </div>
            )}
          </div>
        </div>
      </div>

      {showPrintButton && (
        <div className="flex justify-center no-print">
          <Button
            variant="outline"
            icon={<Printer className="w-4 h-4" />}
            onClick={() => window.print()}
          >
            Imprimer le badge ({template.format})
          </Button>
        </div>
      )}
    </div>
  );
}
