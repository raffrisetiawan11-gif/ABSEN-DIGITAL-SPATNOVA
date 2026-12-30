import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AttendanceRecord,
  formatIndonesianDate,
  formatIndonesianMonth,
  getDaysInMonth,
  ReportSignatures,
  statusShortCode,
  Student,
} from '../types/attendance';

function getTodayFormattedLong(): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function drawSignatureBlock(
  doc: jsPDF,
  startY: number,
  signatures: ReportSignatures,
  classFilter: string,
  signatureDateText: string,
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const blockHeight = 36;

  let y = startY + 10;
  if (y + blockHeight > pageHeight - 10) {
    doc.addPage();
    y = 20;
  }

  const leftX = 24;
  const rightX = pageWidth - 82;
  const colCenterLeft = leftX + 28;
  const colCenterRight = rightX + 28;

  const cityPrefix = signatures.cityName.trim()
    ? `${signatures.cityName.trim()}, ${signatureDateText}`
    : signatureDateText;
  const classLabel = classFilter === 'ALL' ? 'Wali Kelas' : `Wali Kelas ${classFilter}`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);

  // Left: Mengetahui Kepala Sekolah
  doc.text('Mengetahui,', colCenterLeft, y, { align: 'center' });
  doc.text('Kepala Sekolah', colCenterLeft, y + 4.5, { align: 'center' });

  // Right: City, Date & Wali Kelas
  doc.text(cityPrefix, colCenterRight, y, { align: 'center' });
  doc.text(classLabel, colCenterRight, y + 4.5, { align: 'center' });

  // Signature names
  const nameY = y + 25;
  const principalDisplay = signatures.principalName.trim() || '(........................................)';
  const homeroomDisplay = signatures.homeroomName.trim() || '(........................................)';

  doc.setFont('helvetica', 'bold');
  doc.text(principalDisplay, colCenterLeft, nameY, { align: 'center' });
  doc.text(homeroomDisplay, colCenterRight, nameY, { align: 'center' });

  // Underlines when actual name provided
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.3);
  if (signatures.principalName.trim()) {
    const w = doc.getTextWidth(principalDisplay);
    doc.line(colCenterLeft - w / 2, nameY + 0.8, colCenterLeft + w / 2, nameY + 0.8);
  }
  if (signatures.homeroomName.trim()) {
    const w = doc.getTextWidth(homeroomDisplay);
    doc.line(colCenterRight - w / 2, nameY + 0.8, colCenterRight + w / 2, nameY + 0.8);
  }

  // NIP lines
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const pNip = signatures.principalNip.trim()
    ? `NIP. ${signatures.principalNip.trim()}`
    : 'NIP. -';
  const hNip = signatures.homeroomNip.trim()
    ? `NIP. ${signatures.homeroomNip.trim()}`
    : 'NIP. -';
  doc.text(pNip, colCenterLeft, nameY + 4.5, { align: 'center' });
  doc.text(hNip, colCenterRight, nameY + 4.5, { align: 'center' });
}

export function downloadDailyReportPdf(params: {
  schoolName: string;
  academicYear?: string;
  date: string;
  classFilter: string;
  students: Student[];
  recordsByStudentId: Map<string, AttendanceRecord>;
  signatures: ReportSignatures;
}): void {
  const { schoolName, academicYear, date, classFilter, students, recordsByStudentId, signatures } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(schoolName.toUpperCase(), pageWidth / 2, 16, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('REKAPITULASI ABSENSI HARIAN SISWA', pageWidth / 2, 22, { align: 'center' });

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const metaLine = [
    `Tanggal: ${formatIndonesianDate(date)}`,
    `Kelas: ${classFilter === 'ALL' ? 'Semua Kelas' : classFilter}`,
    ...(academicYear ? [`Tahun Ajaran: ${academicYear}`] : []),
  ].join('   |   ');
  doc.text(metaLine, pageWidth / 2, 27, { align: 'center' });

  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.6);
  doc.line(14, 30, pageWidth - 14, 30);

  let h = 0;
  let t = 0;
  let s = 0;
  let i = 0;
  let a = 0;

  const body = students.map((student, idx) => {
    const rec = recordsByStudentId.get(student.id);
    const statusLabel = !rec || rec.status === 'Alpha' ? 'Tidak Masuk' : rec.status;
    if (!rec || rec.status === 'Alpha') a++;
    else if (rec.status === 'Hadir') h++;
    else if (rec.status === 'Terlambat') t++;
    else if (rec.status === 'Sakit') s++;
    else if (rec.status === 'Izin') i++;

    return [
      String(idx + 1),
      student.nis,
      student.name,
      student.className,
      rec?.checkInTime || '-',
      rec?.checkOutTime || '-',
      statusLabel,
      rec?.note || '',
    ];
  });

  autoTable(doc, {
    startY: 34,
    margin: { left: 14, right: 14 },
    head: [['No', 'NIS', 'Nama Siswa', 'Kelas', 'Jam Masuk', 'Jam Pulang', 'Status', 'Keterangan']],
    body,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 20, halign: 'center' },
      5: { cellWidth: 20, halign: 'center' },
      6: { cellWidth: 23, halign: 'center' },
      7: { cellWidth: 28 },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 50;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Ringkasan: Total ${students.length} siswa   ·   Hadir: ${h}   ·   Terlambat: ${t}   ·   Sakit: ${s}   ·   Izin: ${i}   ·   Tidak Masuk: ${a}`,
    14,
    finalY + 6,
  );

  drawSignatureBlock(doc, finalY + 8, signatures, classFilter, formatIndonesianDate(date).replace(/^[^,]+,\s*/, ''));

  const safeClass = classFilter === 'ALL' ? 'Semua' : classFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Rekap_Harian_${date}_${safeClass}.pdf`);
}

export function downloadMonthlyReportPdf(params: {
  schoolName: string;
  academicYear?: string;
  month: string;
  classFilter: string;
  students: Student[];
  records: AttendanceRecord[];
  signatures: ReportSignatures;
}): void {
  const { schoolName, academicYear, month, classFilter, students, records, signatures } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const days = getDaysInMonth(month);

  // Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(schoolName.toUpperCase(), pageWidth / 2, 14, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('REKAPITULASI ABSENSI BULANAN SISWA', pageWidth / 2, 19.5, { align: 'center' });

  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const metaLine = [
    `Periode: ${formatIndonesianMonth(month)}`,
    `Kelas: ${classFilter === 'ALL' ? 'Semua Kelas' : classFilter}`,
    ...(academicYear ? [`Tahun Ajaran: ${academicYear}`] : []),
  ].join('   |   ');
  doc.text(metaLine, pageWidth / 2, 24, { align: 'center' });

  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.6);
  doc.line(10, 27, pageWidth - 10, 27);

  const byStudent = new Map<string, Map<number, AttendanceRecord>>();
  const activeDaySet = new Set<number>();

  for (const r of records) {
    if (r.month !== month) continue;
    const dayNum = Number(r.date.slice(8, 10));
    activeDaySet.add(dayNum);
    let m = byStudent.get(r.studentId);
    if (!m) {
      m = new Map<number, AttendanceRecord>();
      byStudent.set(r.studentId, m);
    }
    m.set(dayNum, r);
  }

  const head = [['No', 'NIS', 'Nama Siswa', 'Kls', ...days.map((d) => String(d)), 'H', 'T', 'S', 'I', 'A', '%']];

  const body = students.map((student, idx) => {
    const dayMap = byStudent.get(student.id);
    let h = 0;
    let t = 0;
    let s = 0;
    let i = 0;
    let a = 0;

    const cells = days.map((d) => {
      const rec = dayMap?.get(d);
      if (rec) {
        if (rec.status === 'Hadir') h++;
        else if (rec.status === 'Terlambat') t++;
        else if (rec.status === 'Sakit') s++;
        else if (rec.status === 'Izin') i++;
        else if (rec.status === 'Alpha') a++;
        return statusShortCode(rec.status);
      }
      if (activeDaySet.has(d)) {
        a++;
        return 'A';
      }
      return '';
    });

    const logged = h + t + s + i + a;
    const pct = logged > 0 ? `${Math.round(((h + t) / logged) * 100)}%` : '-';

    return [String(idx + 1), student.nis, student.name, student.className, ...cells, String(h), String(t), String(s), String(i), String(a), pct];
  });

  const colStyles: Record<number, { cellWidth?: number; halign?: 'left' | 'center' | 'right' }> = {
    0: { cellWidth: 7, halign: 'center' },
    1: { cellWidth: 16, halign: 'center' },
    2: { cellWidth: 42, halign: 'left' },
    3: { cellWidth: 10, halign: 'center' },
  };
  const dayStart = 4;
  days.forEach((_, idx) => {
    colStyles[dayStart + idx] = { cellWidth: 5.4, halign: 'center' };
  });
  const sumStart = dayStart + days.length;
  for (let k = 0; k < 5; k++) {
    colStyles[sumStart + k] = { cellWidth: 6.2, halign: 'center' };
  }
  colStyles[sumStart + 5] = { cellWidth: 9.5, halign: 'center' };

  autoTable(doc, {
    startY: 30,
    margin: { left: 10, right: 10 },
    head,
    body,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 1.1,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: colStyles,
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 50;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Keterangan: H = Hadir   ·   T = Terlambat   ·   S = Sakit   ·   I = Izin   ·   A = Tidak Masuk (otomatis jika tidak scan pada hari aktif)',
    10,
    finalY + 5,
  );

  drawSignatureBlock(doc, finalY + 7, signatures, classFilter, getTodayFormattedLong());

  const safeClass = classFilter === 'ALL' ? 'Semua' : classFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Rekap_Bulanan_${month}_${safeClass}.pdf`);
}
