import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';

const triggerDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const exportToCsv = (headers, rows, filename) => {
  const escape = (val) => {
    const str = val == null ? '' : String(val);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');

  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${filename}.csv`);
};

export const exportToExcel = (headers, rows, filename, sheetName = 'Report') => {
  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
};

export const exportToPdf = (title, headers, rows, filename, summaryPairs = []) => {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('SHIV FURNITURE WORKS', 14, 16);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 14, 23);
  doc.setFontSize(8);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, pageWidth - 14, 16, { align: 'right' });

  let y = 30;
  if (summaryPairs.length > 0) {
    doc.setFontSize(9);
    summaryPairs.forEach(([label, val]) => {
      doc.text(`${label}: ${val}`, 14, y);
      y += 5;
    });
    y += 4;
  }

  const colWidth = (pageWidth - 28) / Math.max(1, headers.length);
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, pageWidth - 28, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  headers.forEach((h, i) => {
    doc.text(String(h).slice(0, 18), 16 + i * colWidth, y + 5);
  });
  y += 10;

  doc.setFont('helvetica', 'normal');
  const maxY = doc.internal.pageSize.getHeight() - 16;

  rows.forEach((row) => {
    if (y > maxY) {
      doc.addPage();
      y = 18;
    }
    row.forEach((cell, i) => {
      const txt = cell == null ? '-' : String(cell);
      doc.text(txt.slice(0, 20), 16 + i * colWidth, y);
    });
    y += 6;
  });

  doc.save(`${filename}.pdf`);
};

