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

const NIS_HEADERS = [
  'nis',
  'nisn',
  'noid',
  'id',
  'nomorinduk',
  'noinduk',
  'nomorinduksiswa',
  'kode',
  'kodesiswa',
];

const NAME_HEADERS = [
  'nama',
  'namalengkap',
  'namasiswa',
  'namapesertadidik',
  'pesertadidik',
  'siswa',
  'name',
  'fullname',
];

const CLASS_HEADERS = [
  'kelas',
  'rombel',
  'rombonganbelajar',
  'kls',
  'class',
  'classname',
  'kelasrombel',
];

const GENDER_HEADERS = ['jk', 'jeniskelamin', 'gender', 'lp', 'kelamin', 'sex'];

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectColumnIndexes(rowValues: unknown[]): {
  nisIdx: number;
  nameIdx: number;
  classIdx: number;
  genderIdx: number;
} | null {
  let nisIdx = -1;
  let nameIdx = -1;
  let classIdx = -1;
  let genderIdx = -1;

  rowValues.forEach((cell, idx) => {
    const norm = normalizeHeader(String(cell ?? ''));
    if (!norm) return;
    if (nisIdx === -1 && NIS_HEADERS.includes(norm)) nisIdx = idx;
    else if (nameIdx === -1 && NAME_HEADERS.includes(norm)) nameIdx = idx;
    else if (classIdx === -1 && CLASS_HEADERS.includes(norm)) classIdx = idx;
    else if (genderIdx === -1 && GENDER_HEADERS.includes(norm)) genderIdx = idx;
  });

  if (nisIdx !== -1 && nameIdx !== -1 && classIdx !== -1) {
    return { nisIdx, nameIdx, classIdx, genderIdx };
  }
  return null;
}

export async function parseStudentsFile(file: File): Promise<ParsedImportResult> {
  const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  let workbook: XLSX.WorkBook;

  if (isCsv) {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    // Detect semicolon-delimited CSV (common from Indonesian Excel)
    const firstNonEmpty = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const semiCount = (firstNonEmpty.match(/;/g) || []).length;
    const commaCount = (firstNonEmpty.match(/,/g) || []).length;
    workbook =
      semiCount > commaCount
        ? XLSX.read(text, { type: 'string', raw: true, FS: ';' })
        : XLSX.read(text, { type: 'string', raw: true });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, { type: 'array' });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { valid: [], errors: ['File tidak memiliki lembar kerja (sheet).'] };
  }

  const worksheet = workbook.Sheets[firstSheetName];
  // Use matrix mode + raw:false so leading zeros in NIS/NISN are preserved and title rows can be skipped
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: false,
    blankrows: false,
  });

  if (matrix.length === 0) {
    return { valid: [], errors: ['File kosong atau tidak memiliki baris data siswa.'] };
  }

  let headerRowIdx = -1;
  let cols: ReturnType<typeof detectColumnIndexes> = null;
  const maxScan = Math.min(matrix.length, 15);
  for (let i = 0; i < maxScan; i++) {
    const found = detectColumnIndexes(matrix[i] || []);
    if (found) {
      headerRowIdx = i;
      cols = found;
      break;
    }
  }

  if (!cols || headerRowIdx === -1) {
    return {
      valid: [],
      errors: [
        'Kolom header wajib (NIS, Nama, Kelas) tidak ditemukan. Gunakan tombol Template untuk contoh format file yang benar.',
      ],
    };
  }

  const valid: StudentInput[] = [];
  const errors: string[] = [];
  const seenNis = new Set<string>();

  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i] || [];
    const lineNum = i + 1;

    const rawNis = String(row[cols.nisIdx] ?? '')
      .trim()
      .replace(/^'+/, '')
      .replace(/\s+/g, '');
    const rawName = String(row[cols.nameIdx] ?? '').trim();
    const rawClass = String(row[cols.classIdx] ?? '').trim();
    const rawGender =
      cols.genderIdx !== -1
        ? String(row[cols.genderIdx] ?? '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z]/g, '')
        : '';

    if (!rawNis && !rawName && !rawClass) {
      continue;
    }

    if (!rawNis || rawNis.length > LIMITS.NIS_MAX || !PATTERNS.NIS.test(rawNis)) {
      errors.push(
        `Baris ${lineNum}: NIS "${rawNis || '(kosong)'}" tidak valid (gunakan huruf, angka, titik, -, atau _, maks. ${LIMITS.NIS_MAX} karakter).`,
      );
      continue;
    }

    if (seenNis.has(rawNis.toLowerCase())) {
      errors.push(`Baris ${lineNum}: NIS "${rawNis}" duplikat di dalam file.`);
      continue;
    }

    if (!rawName || rawName.length > LIMITS.NAME_MAX) {
      errors.push(`Baris ${lineNum}: Nama siswa wajib diisi (maks. ${LIMITS.NAME_MAX} karakter).`);
      continue;
    }

    if (!rawClass || rawClass.length > LIMITS.CLASS_NAME_MAX) {
      errors.push(`Baris ${lineNum}: Kelas siswa wajib diisi (maks. ${LIMITS.CLASS_NAME_MAX} karakter).`);
      continue;
    }

    let gender: Gender | undefined;
    if (['L', 'LAKILAKI', 'LAKI', 'PRIA', 'M'].includes(rawGender)) {
      gender = 'L';
    } else if (['P', 'PEREMPUAN', 'WANITA', 'F'].includes(rawGender)) {
      gender = 'P';
    }

    seenNis.add(rawNis.toLowerCase());
    valid.push({
      nis: rawNis,
      name: rawName,
      className: rawClass,
      ...(gender ? { gender } : {}),
    });
  }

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
