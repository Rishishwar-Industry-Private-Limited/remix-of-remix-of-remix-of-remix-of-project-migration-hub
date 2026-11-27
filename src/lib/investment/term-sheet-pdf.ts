// Browser-only A4 PDF export for the Live Term-Sheet Generator (jsPDF loaded on demand).
import { buildTermSheetClauses, type TermSheetInput, type TermSheetMetrics } from './term-sheet';

const inr = (n: number) => `INR ${Math.round(n).toLocaleString('en-IN')}`;

export async function downloadTermSheetPdf(input: TermSheetInput, metrics: TermSheetMetrics) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const margin = 16;
  const contentW = W - margin * 2;
  const brand = '#B5121B';

  doc.setFillColor(brand);
  doc.rect(0, 0, W, 6, 'F');
  doc.setTextColor(brand);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('RILOYD CLIENT PORTAL · INDICATIVE TERM SHEET', margin, 18);
  doc.setTextColor(20);
  doc.setFontSize(17);
  doc.text((input.companyName.trim() || 'Startup Term Sheet').toUpperCase(), margin, 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(95);
  doc.text(`Round: ${input.roundName.trim() || 'Seed'}   |   Date: ${input.date || new Date().toISOString().slice(0, 10)}   |   Non-Binding Summary`, margin, 32);
  doc.setDrawColor(210);
  doc.line(margin, 36, W - margin, 36);

  // Snapshot grid
  const stats: [string, string][] = [
    ['Investment Amount', inr(metrics.investment)],
    ['Pre-Money Valuation', inr(metrics.preMoney)],
    ['Post-Money Valuation', inr(metrics.postMoney)],
    ['Investor Equity', `${metrics.investorEquityPercent.toFixed(2)}%`],
    ['ESOP Pool (Pre-Money)', `${metrics.esopPoolPercent.toFixed(1)}%`],
    ['Founders Post-Round', `${metrics.foundersPostPercent.toFixed(2)}%`],
  ];
  let y = 43;
  const colW = contentW / 3;
  stats.forEach(([k, v], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = margin + col * colW;
    const ry = y + row * 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(k, x, ry);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20);
    doc.text(v, x, ry + 5.5);
  });
  y += 32;
  doc.setDrawColor(210);
  doc.line(margin, y - 3, W - margin, y - 3);

  const ensureSpace = (needed: number) => {
    if (y + needed > 274) {
      doc.addPage();
      doc.setFillColor(brand);
      doc.rect(0, 0, W, 4, 'F');
      y = 18;
    }
  };

  const clauses = buildTermSheetClauses(input, metrics);
  for (const clause of clauses) {
    const bodyLines = doc.splitTextToSize(clause.body, contentW) as string[];
    ensureSpace(8 + bodyLines.length * 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(25);
    doc.text(clause.title, margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(55);
    doc.text(bodyLines, margin, y);
    y += bodyLines.length * 4.7 + 4;
  }

  ensureSpace(44);
  y += 4;
  doc.setDrawColor(190);
  doc.line(margin, y, margin + 74, y);
  doc.line(W - margin - 74, y, W - margin, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(35);
  doc.text(`For ${input.companyName.trim() || 'the Company'}`, margin, y + 5);
  doc.text(`For ${input.investorLabel.trim() || 'the Investor'}`, W - margin - 74, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100);
  doc.text('Authorised Signatory / Founder', margin, y + 10);
  doc.text('Authorised Signatory', W - margin - 74, y + 10);

  y += 18;
  const note = doc.splitTextToSize('Disclaimer: This indicative non-binding Term Sheet was generated on the RILOYD Client Portal for structuring discussions only and does not constitute legal advice or a binding commitment to invest. Have qualified legal counsel review before signing.', contentW) as string[];
  doc.setFontSize(7.8);
  doc.setTextColor(115);
  doc.text(note, margin, y);

  const slug = (input.companyName.trim() || 'startup').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'startup';
  doc.save(`${slug}-term-sheet.pdf`);
}