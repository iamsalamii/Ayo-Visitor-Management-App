import React, { useEffect } from 'react';
import { FileText, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Visitor } from '../../core/domain/types';
import { VisitorDossierData, exportVisitorDossiersPdf } from '../../core/export/exporters';
import { useAppStore } from '../../core/state/useAppStore';
import { BrandLogo } from './BrandLogo';
import { Button, Modal } from './UI';

export function VisitorPrintSheet({
  open,
  onClose,
  visitors,
}: {
  open: boolean;
  onClose: () => void;
  visitors: Visitor[];
}) {
  const domain = useAppStore((s) => s.domain);
  const language = useAppStore((s) => s.language);
  const pushToast = useAppStore((s) => s.pushToast);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-visitor-sheet');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  if (!open || visitors.length === 0) return null;

  const dossiers: VisitorDossierData[] = visitors.map((v) => {
    const vt = domain.visitorTypes.find((t) => t.id === v.visitorTypeId);
    const visits = domain.visits.filter((vst) => vst.visitorId === v.id);
    const sortedDates = visits.map((vst) => vst.scheduledDate).sort();
    return {
      id: v.id,
      fullName: `${v.firstName} ${v.lastName}`,
      phone: `${v.phoneCountryCode} ${v.phone}`,
      email: v.email,
      organization: v.organization,
      jobTitle: v.jobTitle,
      category: vt ? (language === 'fr' ? vt.labelFr : vt.labelEn) : v.visitorTypeId,
      status: v.status,
      visitsCount: visits.length,
      lastVisitDate: sortedDates[sortedDates.length - 1],
    };
  });

  const handlePrintNow = () => {
    document.body.classList.add('printing-visitor-sheet');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-visitor-sheet');
    }, 600);
  };

  const handleDownloadPdf = () => {
    exportVisitorDossiersPdf(dossiers);
    pushToast({
      type: 'success',
      title: 'Fiche PDF téléchargée',
      description: `${dossiers.length} fiche(s) visiteur exportée(s).`,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-3xl"
      title={
        visitors.length === 1
          ? `Imprimer la fiche de ${visitors[0].firstName} ${visitors[0].lastName}`
          : `Imprimer ${visitors.length} fiche(s) visiteur sélectionnée(s)`
      }
      subtitle="Seules les fiches affichées ci-dessous seront imprimées, sans le reste du tableau."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
          <Button
            variant="outline"
            icon={<FileText className="w-4 h-4 text-red-600" />}
            onClick={handleDownloadPdf}
          >
            Télécharger en PDF
          </Button>
          <Button
            variant="primary"
            icon={<Printer className="w-4 h-4" />}
            onClick={handlePrintNow}
          >
            Imprimer maintenant
          </Button>
        </>
      }
    >
      <div className="visitor-print-root space-y-4">
        {dossiers.map((d) => (
          <div
            key={d.id}
            className="print-surface p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-4"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
              <BrandLogo size="sm" subtitle="Fiche d’accueil visiteur" />
              <div className="text-right">
                <span className="text-xs font-mono text-slate-500 block">{d.id}</span>
                <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                  {d.category} · {d.status}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Nom complet</p>
                  <p className="font-bold text-slate-900 dark:text-white text-base">{d.fullName}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Téléphone</p>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">{d.phone}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Entreprise / Organisation</p>
                  <p className="font-medium text-slate-700 dark:text-slate-200">
                    {d.organization || 'Non renseignée'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">E-mail</p>
                  <p className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {d.email || 'Non renseigné'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Visites enregistrées</p>
                  <p className="font-mono font-semibold">
                    {d.visitsCount} {d.lastVisitDate ? `(dernière : ${d.lastVisitDate})` : ''}
                  </p>
                </div>
                {d.jobTitle && (
                  <div>
                    <p className="text-xs text-slate-500">Fonction</p>
                    <p className="font-medium">{d.jobTitle}</p>
                  </div>
                )}
              </div>

              <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <QRCodeSVG value={`AYO-VISITOR-${d.id}`} size={84} level="M" />
                <span className="text-[10px] font-mono text-slate-500 mt-1.5">
                  Réf. Visiteur
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
