import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { MonthlySummary, WorkSettings } from '../types/work';
import {
  formatDateShortPtBr,
  formatDuration,
  formatMinutesHuman,
  formatMonthLabelPtBr,
  formatWeekdayShortPtBr,
  getTargetWorkMinutes,
} from './timeCalc';

export function exportMonthlyReportPdf(summary: MonthlySummary, settings: WorkSettings): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const monthLabel = formatMonthLabelPtBr(summary.monthKey);
  const targetMinutes = getTargetWorkMinutes(settings);

  // Header accent strip
  doc.setFillColor(15, 81, 86); // #0F5156
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('PontoCerto', 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Relatório Mensal de Frequência — ${monthLabel}`, 14, 19);

  const generatedAt = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date());
  doc.setFontSize(8.5);
  doc.text(`Emitido em ${generatedAt}`, pageWidth - 14, 19, { align: 'right' });

  // Employee & Schedule metadata
  let cursorY = 34;
  doc.setTextColor(17, 24, 39);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Colaborador:', 14, cursorY);
  doc.setFont('helvetica', 'normal');
  doc.text(settings.employeeName || 'Não informado', 39, cursorY);

  doc.setFont('helvetica', 'bold');
  doc.text('Jornada Padrão:', 112, cursorY);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${settings.standardStart}–${settings.standardEnd} (${formatMinutesHuman(targetMinutes)}/dia)`,
    142,
    cursorY
  );

  cursorY += 6;
  doc.setFont('helvetica', 'bold');
  doc.text('Empresa:', 14, cursorY);
  doc.setFont('helvetica', 'normal');
  doc.text(settings.companyName || 'Não informada', 39, cursorY);

  doc.setFont('helvetica', 'bold');
  doc.text('Almoço Padrão:', 112, cursorY);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${settings.standardLunchStart} · ${settings.standardLunchMinutes} min${
      settings.earlyArrivalAddsToLunch ? ' (+ bônus chegada)' : ''
    }`,
    142,
    cursorY
  );

  if (settings.roleTitle) {
    cursorY += 6;
    doc.setFont('helvetica', 'bold');
    doc.text('Cargo:', 14, cursorY);
    doc.setFont('helvetica', 'normal');
    doc.text(settings.roleTitle, 39, cursorY);
  }

  // Summary cards row
  cursorY += 10;
  const cardGap = 4;
  const cardWidth = (pageWidth - 28 - cardGap * 3) / 4;
  const cardHeight = 19;

  const cards = [
    {
      label: 'DIAS COMPLETOS',
      value: `${summary.completeDays}`,
      sub: `${summary.incompleteDays} pendente(s)`,
    },
    {
      label: 'TOTAL TRABALHADO',
      value: formatDuration(summary.totalWorkedMinutes),
      sub: `Meta: ${formatDuration(summary.totalExpectedMinutes)}`,
    },
    {
      label: 'HORAS EXTRAS',
      value: formatDuration(summary.totalOvertimeMinutes, true),
      sub: `Débito: ${formatDuration(-summary.totalDeficitMinutes)}`,
    },
    {
      label: 'SALDO DO MÊS',
      value: formatDuration(summary.netBalanceMinutes, true),
      sub:
        summary.toCompensateMinutes > 0
          ? `A compensar: ${formatMinutesHuman(summary.toCompensateMinutes)}`
          : `Bônus almoço: +${summary.totalEarlyMinutesConverted} min`,
    },
  ];

  cards.forEach((card, i) => {
    const x = 14 + i * (cardWidth + cardGap);
    doc.setFillColor(245, 246, 248);
    doc.setDrawColor(228, 231, 236);
    doc.roundedRect(x, cursorY, cardWidth, cardHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 84, 103);
    doc.text(card.label, x + 3.5, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(17, 24, 39);
    doc.text(card.value, x + 3.5, cursorY + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(card.sub, x + 3.5, cursorY + 16.5);
  });

  cursorY += cardHeight + 8;

  // Daily Breakdown Table
  const tableBody = summary.days.map(({ entry, summary: day }) => {
    const lunchReal =
      day.actualLunchMinutes !== null ? `${day.actualLunchMinutes}m` : '—';
    const lunchAllowed =
      day.lunchBonusMinutes > 0
        ? `${day.allowedLunchMinutes}m (+${day.lunchBonusMinutes})`
        : `${day.allowedLunchMinutes}m`;
    const total = day.status === 'complete' ? formatDuration(day.workedMinutes) : 'Pendente';
    const balance =
      day.balanceMinutes !== null ? formatDuration(day.balanceMinutes, true) : '—';

    return [
      `${formatDateShortPtBr(entry.date)} (${formatWeekdayShortPtBr(entry.date)})`,
      entry.clockIn ?? '—',
      entry.lunchStart ?? '—',
      entry.lunchEnd ?? '—',
      entry.clockOut ?? '—',
      `${lunchReal} / ${lunchAllowed}`,
      total,
      balance,
      entry.note || '—',
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head: [[
      'Data',
      'Chegada',
      'Almoço In.',
      'Almoço Volta',
      'Saída',
      'Almoço (Real/Perm.)',
      'Trabalhado',
      'Saldo',
      'Observação',
    ]],
    body:
      tableBody.length > 0
        ? tableBody
        : [['Nenhum registro encontrado neste mês.', '', '', '', '', '', '', '', '']],
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [228, 231, 236],
      lineWidth: 0.2,
      halign: 'center',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 81, 86],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.3,
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 27 },
      5: { cellWidth: 26 },
      8: { halign: 'left', cellWidth: 32 },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 7) {
        const text = String(data.cell.raw ?? '');
        if (text.startsWith('+')) {
          data.cell.styles.textColor = [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        } else if (text.startsWith('-')) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  // Footer signature section
  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180) + 18;
  const sigY = Math.min(Math.max(finalY, 240), 270);

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(20, sigY, 92, sigY);
  doc.line(118, sigY, 190, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 84, 103);
  doc.text(settings.employeeName || 'Assinatura do Colaborador', 56, sigY + 4.5, {
    align: 'center',
  });
  doc.text('Assinatura do Responsável / RH', 154, sigY + 4.5, {
    align: 'center',
  });

  // Page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`PontoCerto · Página ${i} de ${pageCount}`, pageWidth / 2, 290, {
      align: 'center',
    });
  }

  doc.save(`pontocerto-${summary.monthKey}.pdf`);
}

export function exportMonthlyCsv(summary: MonthlySummary): void {
  const header = [
    'Data',
    'Chegada',
    'Entrada Almoco',
    'Volta Almoco',
    'Saida',
    'Bonus Almoco (min)',
    'Almoco Real (min)',
    'Trabalhado',
    'Saldo',
    'Observacao',
  ];

  const rows = summary.days.map(({ entry, summary: day }) => [
    entry.date,
    entry.clockIn ?? '',
    entry.lunchStart ?? '',
    entry.lunchEnd ?? '',
    entry.clockOut ?? '',
    String(day.lunchBonusMinutes),
    day.actualLunchMinutes !== null ? String(day.actualLunchMinutes) : '',
    day.status === 'complete' ? formatDuration(day.workedMinutes) : '',
    day.balanceMinutes !== null ? formatDuration(day.balanceMinutes, true) : '',
    `"${(entry.note || '').replace(/"/g, '""')}"`,
  ]);

  const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `pontocerto-${summary.monthKey}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
