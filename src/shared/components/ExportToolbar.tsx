import React, { useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Presentation } from 'lucide-react';
import {
  ReportExportPayload,
  exportReportCsv,
  exportReportExcel,
  exportReportPdf,
  exportReportPowerPoint,
} from '../../core/export/exporters';
import { useAppStore } from '../../core/state/useAppStore';
import { Button } from './UI';

export function ExportToolbar<T extends Record<string, string | number>>({
  buildPayload,
  label = 'Exporter',
  compact = false,
}: {
  buildPayload: () => ReportExportPayload<T>;
  label?: string;
  compact?: boolean;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const runExport = async (format: 'pdf' | 'xlsx' | 'pptx' | 'csv') => {
    setBusy(true);
    setOpen(false);
    try {
      const payload = buildPayload();
      if (format === 'pdf') {
        exportReportPdf(payload);
      } else if (format === 'xlsx') {
        exportReportExcel(payload);
      } else if (format === 'pptx') {
        await exportReportPowerPoint(payload);
      } else {
        exportReportCsv(payload);
      }
      pushToast({
        type: 'success',
        title: `Export ${format.toUpperCase()} prêt`,
        description: `${payload.rows.length} ligne(s) téléchargée(s) (${payload.filenameBase}.${format}).`,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Erreur lors de l’export',
        description: err instanceof Error ? err.message : 'Export impossible.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (compact) {
    return (
      <div className="relative inline-block">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          icon={<Download className="w-3.5 h-3.5" />}
          onClick={() => setOpen((v) => !v)}
        >
          {label}
          <ChevronDown className="w-3.5 h-3.5 ml-0.5 opacity-70" />
        </Button>

        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="absolute right-0 mt-1.5 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-1.5 z-50 space-y-0.5">
              <button
                type="button"
                onClick={() => runExport('pdf')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-red-600" />
                <span>Document PDF (.pdf)</span>
              </button>
              <button
                type="button"
                onClick={() => runExport('xlsx')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Tableau Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => runExport('pptx')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Presentation className="w-4 h-4 text-amber-600" />
                <span>Présentation PowerPoint (.pptx)</span>
              </button>
              <button
                type="button"
                onClick={() => runExport('csv')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-500" />
                <span>Fichier CSV (.csv)</span>
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        icon={<FileText className="w-3.5 h-3.5 text-red-600" />}
        onClick={() => runExport('pdf')}
      >
        PDF
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        icon={<FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />}
        onClick={() => runExport('xlsx')}
      >
        Excel
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        icon={<Presentation className="w-3.5 h-3.5 text-amber-600" />}
        onClick={() => runExport('pptx')}
      >
        PowerPoint
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        icon={<Download className="w-3.5 h-3.5" />}
        onClick={() => runExport('csv')}
      >
        CSV
      </Button>
    </div>
  );
}
