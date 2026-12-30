import * as XLSX from 'xlsx';
import {
  AttendanceRecord,
  formatIndonesianDate,
  formatIndonesianMonth,
  Gender,
  getDaysInMonth,
  LIMITS,
  PATTERNS,
  statusShortCode,
  Student,
  StudentInput,
} from '../types/attendance';

export interface ParsedImportResult {
  valid: StudentInput[];
  errors: string[];
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  for (const [key, value] of Object.entries(row)) {
    const norm = normalizeHeader(key);
    if (candidates.includes(norm) && value !== undefined && value !== null) {
      return String(value).trim();
    }
  }
  return '';
}

export async function parseStudentsFile(file: File): Promise<ParsedImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { valid: [], errors: ['File tidak memiliki lembar kerja (sheet).'] };
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });

  if (rows.length === 0) {
    return { valid: [], errors: ['File kosong atau tidak memiliki baris data siswa.'] };
  }

  const valid: StudentInput[] = [];
  const errors: string[] = [];
  const seenNis = new Set<string>();

  rows.forEach((row, index) => {
    const lineNum = index + 2;
    const rawNis = pickField(row, ['nis', 'nisn', 'noid', 'id', 'nomorinduk', 'nomorinduksiswa', 'kode']);
    const rawName = pickField(row, ['nama', 'namalengkap', 'namasiswa', 'siswa', 'name', 'fullname']);
    const rawClass = pickField(row, ['kelas', 'rombel', 'class', 'classname', 'kelasrombel']);
    const rawGender = pickField(row, ['jk', 'jeniskelamin', 'gender', 'lp', 'kelamin']).toUpperCase();

    if (!rawNis && !rawName && !rawClass) {
      return; // Skip blank trailing rows
    }

    if (!rawNis || rawNis.length > LIMITS.NIS_MAX || !PATTERNS.NIS.test(rawNis)) {
      errors.push(`Baris ${lineNum}: NIS "${rawNis || '(kosong)'}" tidak valid (gunakan huruf, angka, titik, -, atau _).`);
      return;
    }

    if (seenNis.has(rawNis.toLowerCase())) {
      errors.push(`Baris ${lineNum}: NIS "${rawNis}" duplikat di dalam file.`);
      return;
    }

    if (!rawName || rawName.length > LIMITS.NAME_MAX) {
      errors.push(`Baris ${lineNum}: Nama siswa wajib diisi (maks. ${LIMITS.NAME_MAX} karakter).`);
      return;
    }

    if (!rawClass || rawClass.length > LIMITS.CLASS_NAME_MAX) {
      errors.push(`Baris ${lineNum}: Kelas siswa wajib diisi (maks. ${LIMITS.CLASS_NAME_MAX} karakter).`);
      return;
    }

    let gender: Gender | undefined;
    if (rawGender === 'L' || rawGender === 'LAKI-LAKI' || rawGender === 'LAKILAKI' || rawGender === 'M') {
      gender = 'L';
    } else if (rawGender === 'P' || rawGender === 'PEREMPUAN' || rawGender === 'F') {
      gender = 'P';
    }

    seenNis.add(rawNis.toLowerCase());
    valid.push({
      nis: rawNis,
      name: rawName,
      className: rawClass,
      ...(gender ? { gender } : {}),
    });
  });

  return { valid, errors };
}

export function downloadStudentTemplate(): void {
  const sampleRows = [
    { NIS: '2026001', Nama: 'Ahmad Fauzi Pratama', Kelas: '7A', JK: 'L' },
    { NIS: '2026002', Nama: 'Siti Aisyah Rahma', Kelas: '7A', JK: 'P' },
    { NIS: '2026003', Nama: 'Rizky Ramadhan', Kelas: '7B', JK: 'L' },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 12 }, { wch: 8 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
  XLSX.writeFile(wb, 'Template_Data_Siswa_HadirQR.xlsx');
}

export function exportDailyReportToExcel(params: {
  schoolName: string;
  date: string;
  classFilter: string;
  students: Student[];
  recordsByStudentId: Map<string, AttendanceRecord>;
}): void {
  const { schoolName, date, classFilter, students, recordsByStudentId } = params;
  const headerRows: (string | number)[][] = [
    [`REKAP ABSENSI HARIAN — ${schoolName.toUpperCase()}`],
    [`Tanggal`, formatIndonesianDate(date)],
    [`Filter Kelas`, classFilter === 'ALL' ? 'Semua Kelas' : classFilter],
    [`Keterangan`, 'Siswa yang tidak scan dan tidak ada input Sakit/Izin otomatis dianggap Tidak Masuk'],
    [],
    ['No', 'NIS', 'Nama Siswa', 'Kelas', 'Jam Masuk', 'Jam Pulang', 'Status', 'Sumber', 'Keterangan'],
  ];

  const dataRows = students.map((student, idx) => {
    const rec = recordsByStudentId.get(student.id);
    const statusLabel = !rec || rec.status === 'Alpha' ? 'Tidak Masuk' : rec.status;
    return [
      idx + 1,
      student.nis,
      student.name,
      student.className,
      rec?.checkInTime || '-',
      rec?.checkOutTime || '-',
      statusLabel,
      rec ? (rec.source === 'qr' ? 'Scan QR' : 'Manual') : 'Tidak Scan',
      rec?.note || '',
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...dataRows]);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 30 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 14 },
    { wch: 12 },
    { wch: 26 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Harian');

  const safeClass = classFilter === 'ALL' ? 'Semua' : classFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Rekap_Harian_${date}_${safeClass}.xlsx`);
}

export function exportMonthlyReportToExcel(params: {
  schoolName: string;
  month: string;
  classFilter: string;
  students: Student[];
  records: AttendanceRecord[];
}): void {
  const { schoolName, month, classFilter, students, records } = params;
  const days = getDaysInMonth(month);

  const byStudentAndDay = new Map<string, Map<number, AttendanceRecord>>();
  const activeDaySet = new Set<number>();

  for (const rec of records) {
    if (rec.month !== month) continue;
    const dayNum = Number(rec.date.slice(8, 10));
    activeDaySet.add(dayNum);
    let studentMap = byStudentAndDay.get(rec.studentId);
    if (!studentMap) {
      studentMap = new Map<number, AttendanceRecord>();
      byStudentAndDay.set(rec.studentId, studentMap);
    }
    studentMap.set(dayNum, rec);
  }

  const headerRows: (string | number)[][] = [
    [`REKAP ABSENSI BULANAN — ${schoolName.toUpperCase()}`],
    ['Periode', formatIndonesianMonth(month)],
    ['Filter Kelas', classFilter === 'ALL' ? 'Semua Kelas' : classFilter],
    ['Keterangan', 'H = Hadir, T = Terlambat, I = Izin, S = Sakit, A = Tidak Masuk (otomatis jika tidak scan pada hari aktif)'],
    [],
    ['No', 'NIS', 'Nama Siswa', 'Kelas', ...days.map((d) => String(d)), 'H', 'T', 'I', 'S', 'A', '% Hadir'],
  ];

  const dataRows = students.map((student, idx) => {
    const dayMap = byStudentAndDay.get(student.id);
    let h = 0;
    let t = 0;
    let i = 0;
    let s = 0;
    let a = 0;

    const dayCells = days.map((d) => {
      const rec = dayMap?.get(d);
      if (rec) {
        if (rec.status === 'Hadir') h++;
        else if (rec.status === 'Terlambat') t++;
        else if (rec.status === 'Izin') i++;
        else if (rec.status === 'Sakit') s++;
        else if (rec.status === 'Alpha') a++;
        return statusShortCode(rec.status);
      }
      if (activeDaySet.has(d)) {
        a++;
        return 'A';
      }
      return '';
    });

    const totalLogged = h + t + i + s + a;
    const pct = totalLogged > 0 ? `${Math.round(((h + t) / totalLogged) * 100)}%` : '-';

    return [idx + 1, student.nis, student.name, student.className, ...dayCells, h, t, i, s, a, pct];
  });

  const wsMatrix = XLSX.utils.aoa_to_sheet([...headerRows, ...dataRows]);
  wsMatrix['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 28 },
    { wch: 10 },
    ...days.map(() => ({ wch: 4 })),
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
    { wch: 5 },
    { wch: 9 },
  ];

  // Second sheet: full daily check-in and check-out log
  const sortedActiveDays = Array.from(activeDaySet).sort((x, y) => x - y);
  const detailHeader: (string | number)[][] = [
    ['Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Jam Masuk', 'Jam Pulang', 'Status', 'Sumber', 'Keterangan'],
  ];
  const detailRows: (string | number)[][] = [];

  for (const d of sortedActiveDays) {
    const dateStr = `${month}-${String(d).padStart(2, '0')}`;
    for (const student of students) {
      const rec = byStudentAndDay.get(student.id)?.get(d);
      const statusLabel = !rec || rec.status === 'Alpha' ? 'Tidak Masuk' : rec.status;
      detailRows.push([
        dateStr,
        student.nis,
        student.name,
        student.className,
        rec?.checkInTime || '-',
        rec?.checkOutTime || '-',
        statusLabel,
        rec ? (rec.source === 'qr' ? 'Scan QR' : 'Manual') : 'Tidak Scan',
        rec?.note || '',
      ]);
    }
  }

  const wsDetail = XLSX.utils.aoa_to_sheet([...detailHeader, ...detailRows]);
  wsDetail['!cols'] = [
    { wch: 12 },
    { wch: 15 },
    { wch: 28 },
    { wch: 10 },
    { wch: 11 },
    { wch: 11 },
    { wch: 14 },
    { wch: 12 },
    { wch: 26 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Rekap Bulanan');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Jam Masuk & Pulang');

  const safeClass = classFilter === 'ALL' ? 'Semua' : classFilter.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Rekap_Bulanan_${month}_${safeClass}.xlsx`);
}
