import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import { downloadCsv, serializeToCsv } from './csv';

export interface ExportColumn<T> {
  key: keyof T & string;
  header: string;
}

export interface ExportSummaryItem {
  label: string;
  value: string | number;
}

export interface ReportExportPayload<T extends Record<string, string | number>> {
  filenameBase: string;
  title: string;
  subtitle?: string;
  summaryItems?: ExportSummaryItem[];
  columns: ExportColumn<T>[];
  rows: T[];
}

export function exportReportCsv<T extends Record<string, string | number>>(
  payload: ReportExportPayload<T>
) {
  const csv = serializeToCsv(payload.rows, payload.columns);
  downloadCsv(`${payload.filenameBase}.csv`, csv);
}

export function exportReportExcel<T extends Record<string, string | number>>(
  payload: ReportExportPayload<T>
) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Data table
  const sheetData = [
    [payload.title],
    ...(payload.subtitle ? [[payload.subtitle]] : []),
    [`Exporté le : ${new Date().toLocaleDateString('fr-FR')}`],
    [],
    payload.columns.map((c) => c.header),
    ...payload.rows.map((r) => payload.columns.map((c) => r[c.key] ?? '')),
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!cols'] = payload.columns.map((c) => ({ wch: Math.max(16, c.header.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Données');

  // Sheet 2: KPI summary if provided
  if (payload.summaryItems && payload.summaryItems.length > 0) {
    const summaryData = [
      ['Indicateur', 'Valeur'],
      ...payload.summaryItems.map((item) => [item.label, item.value]),
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
    wsSummary['!cols'] = [{ wch: 32 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Résumé');
  }

  XLSX.writeFile(wb, `${payload.filenameBase}.xlsx`);
}

export function exportReportPdf<T extends Record<string, string | number>>(
  payload: ReportExportPayload<T>
) {
  const doc = new jsPDF({ orientation: payload.columns.length > 6 ? 'landscape' : 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Brand Top Banner
  doc.setFillColor(67, 56, 202); // #4338CA
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(`AYO — ${payload.title}`, 14, 11);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${payload.subtitle || 'Rapport exporté'} · ${new Date().toLocaleDateString('fr-FR')}`,
    14,
    18
  );

  let startY = 32;

  // Optional KPI Summary Strip
  if (payload.summaryItems && payload.summaryItems.length > 0) {
    const items = payload.summaryItems.slice(0, 4);
    const boxW = (pageWidth - 28 - (items.length - 1) * 4) / items.length;
    items.forEach((item, idx) => {
      const x = 14 + idx * (boxW + 4);
      doc.setFillColor(246, 248, 251);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, startY, boxW, 18, 2, 2, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(8);
      doc.text(String(item.label), x + 3, startY + 6);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text(String(item.value), x + 3, startY + 14);
      doc.setFont('helvetica', 'normal');
    });
    startY += 25;
  }

  autoTable(doc, {
    startY,
    head: [payload.columns.map((c) => c.header)],
    body: payload.rows.map((r) => payload.columns.map((c) => String(r[c.key] ?? '—'))),
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [67, 56, 202],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `AYO Accueil · Page ${data.pageNumber} / ${pageCount}`,
        14,
        doc.internal.pageSize.getHeight() - 8
      );
    },
  });

  doc.save(`${payload.filenameBase}.pdf`);
}

export async function exportReportPowerPoint<T extends Record<string, string | number>>(
  payload: ReportExportPayload<T>
) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = payload.title;

  // Slide 1: Cover & Key Indicators
  const cover = pptx.addSlide();
  cover.background = { color: 'F6F8FB' };
  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 10,
    h: 1.15,
    fill: { color: '4338CA' },
  });
  cover.addText('AYO · Rapport', {
    x: 0.6,
    y: 0.2,
    w: 8.8,
    h: 0.35,
    fontSize: 12,
    bold: true,
    color: 'E0E7FF',
  });
  cover.addText(payload.title, {
    x: 0.6,
    y: 0.52,
    w: 8.8,
    h: 0.5,
    fontSize: 22,
    bold: true,
    color: 'FFFFFF',
  });

  if (payload.subtitle) {
    cover.addText(`${payload.subtitle} · ${new Date().toLocaleDateString('fr-FR')}`, {
      x: 0.6,
      y: 1.4,
      w: 8.8,
      h: 0.4,
      fontSize: 12,
      color: '475569',
    });
  }

  const summary = payload.summaryItems?.slice(0, 4) || [
    { label: 'Lignes exportées', value: payload.rows.length },
  ];
  const cardW = 2.1;
  summary.forEach((item, idx) => {
    const x = 0.6 + idx * (cardW + 0.2);
    cover.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 2.1,
      w: cardW,
      h: 1.45,
      fill: { color: idx === 0 ? '4338CA' : 'FFFFFF' },
      line: { color: idx === 0 ? '4338CA' : 'E2E8F0', pt: 1 },
    });
    cover.addText(String(item.label), {
      x: x + 0.15,
      y: 2.25,
      w: cardW - 0.3,
      h: 0.4,
      fontSize: 10,
      color: idx === 0 ? 'E0E7FF' : '64748B',
    });
    cover.addText(String(item.value), {
      x: x + 0.15,
      y: 2.75,
      w: cardW - 0.3,
      h: 0.55,
      fontSize: 22,
      bold: true,
      color: idx === 0 ? 'FFFFFF' : '0F172A',
    });
  });

  cover.addText('Document généré localement depuis l’application AYO.', {
    x: 0.6,
    y: 5.05,
    w: 8.8,
    h: 0.3,
    fontSize: 10,
    color: '94A3B8',
  });

  // Slide 2+: Data Table (chunks of 10 rows per slide)
  const chunkSize = 10;
  const totalChunks = Math.max(1, Math.ceil(payload.rows.length / chunkSize));
  for (let i = 0; i < totalChunks; i++) {
    const chunk = payload.rows.slice(i * chunkSize, (i + 1) * chunkSize);
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    slide.addText(`${payload.title} (${i + 1}/${totalChunks})`, {
      x: 0.5,
      y: 0.3,
      w: 9,
      h: 0.4,
      fontSize: 16,
      bold: true,
      color: '0F172A',
    });

    const tableRows: PptxGenJS.TableRow[] = [
      payload.columns.map((c) => ({
        text: c.header,
        options: {
          bold: true,
          fill: { color: '4338CA' },
          color: 'FFFFFF',
          fontSize: 10,
        },
      })),
      ...chunk.map((r, rowIdx) =>
        payload.columns.map((c) => ({
          text: String(r[c.key] ?? '—'),
          options: {
            fill: { color: rowIdx % 2 === 0 ? 'F8FAFC' : 'FFFFFF' },
            color: '1E293B',
            fontSize: 9.5,
          },
        }))
      ),
    ];

    slide.addTable(tableRows, {
      x: 0.5,
      y: 0.85,
      w: 9,
      border: { type: 'solid', color: 'E2E8F0', pt: 0.5 },
      autoPage: false,
    });
  }

  await pptx.writeFile({ fileName: `${payload.filenameBase}.pptx` });
}

export interface VisitorDossierData {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  organization?: string;
  jobTitle?: string;
  category: string;
  status: string;
  visitsCount: number;
  lastVisitDate?: string;
}

export function exportVisitorDossiersPdf(visitors: VisitorDossierData[]) {
  const doc = new jsPDF({ orientation: 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(67, 56, 202);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(
    visitors.length === 1
      ? `AYO — Fiche Visiteur : ${visitors[0].fullName}`
      : `AYO — Fiches Visiteurs Sélectionnées (${visitors.length})`,
    14,
    11
  );
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Imprimé / exporté le ${new Date().toLocaleDateString('fr-FR')}`, 14, 18);

  let y = 32;
  visitors.forEach((v, idx) => {
    if (y > 235) {
      doc.addPage();
      y = 20;
    }
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, y, pageWidth - 28, 44, 3, 3, 'FD');

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`${idx + 1}. ${v.fullName}`, 18, y + 9);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Téléphone : ${v.phone}`, 18, y + 17);
    doc.text(`E-mail : ${v.email || 'Non renseigné'}`, 18, y + 24);
    doc.text(`Organisation : ${v.organization || 'Non renseignée'}`, 18, y + 31);
    doc.text(
      `Catégorie : ${v.category} · Statut : ${v.status} · Visites : ${v.visitsCount}${
        v.lastVisitDate ? ` (Dernière : ${v.lastVisitDate})` : ''
      }`,
      18,
      y + 38
    );

    y += 50;
  });

  const slug =
    visitors.length === 1
      ? `ayo-visiteur-${visitors[0].fullName.toLowerCase().replace(/\s+/g, '-')}`
      : `ayo-visiteurs-selection-${visitors.length}`;
  doc.save(`${slug}.pdf`);
}
