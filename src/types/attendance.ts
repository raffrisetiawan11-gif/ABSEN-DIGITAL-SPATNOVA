export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpha';
export type AttendanceSource = 'qr' | 'manual';
export type ScanMode = 'in' | 'out';
export type Gender = 'L' | 'P';
export type AppTab = 'scanner' | 'students' | 'daily' | 'monthly' | 'school';

export const LIMITS = {
  SCHOOL_NAME_MAX: 120,
  ACADEMIC_YEAR_MAX: 20,
  CITY_NAME_MAX: 80,
  PRINCIPAL_NAME_MAX: 120,
  NIP_MAX: 40,
  HOMEROOM_NAME_MAX: 120,
  NIS_MAX: 32,
  NAME_MAX: 120,
  CLASS_NAME_MAX: 40,
  NOTE_MAX: 200,
  STUDENT_ID_MAX: 64,
  UID_MAX: 128,
} as const;

export const PATTERNS = {
  NIS: /^[a-zA-Z0-9.\-_]+$/,
  SAFE_ID: /^[a-zA-Z0-9_\-]+$/,
  TIME_HHMM: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  TIME_HHMMSS: /^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/,
  TIME_HHMMSS_OR_EMPTY: /^$|^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/,
  DATE: /^\d{4}-\d{2}-\d{2}$/,
  MONTH: /^\d{4}-\d{2}$/,
} as const;

export interface HomeroomTeacher {
  name: string;
  nip: string;
}

export interface ReportSignatures {
  cityName: string;
  reportDate?: string; // YYYY-MM-DD optional manual signature date
  principalName: string;
  principalNip: string;
  homeroomName: string;
  homeroomNip: string;
}

export interface TeacherSettings {
  schoolName: string;
  academicYear?: string;
  lateThreshold: string; // HH:mm
  beepEnabled: boolean;
  cityName?: string;
  reportDate?: string; // YYYY-MM-DD optional manual signature date
  principalName?: string;
  principalNip?: string;
  homeroomName?: string;
  homeroomNip?: string;
  homeroomByClass?: Record<string, HomeroomTeacher>;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  nis: string;
  name: string;
  className: string;
  gender?: Gender;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentInput {
  nis: string;
  name: string;
  className: string;
  gender?: Gender;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  nis: string;
  name: string;
  className: string;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  checkInTime: string; // HH:mm:ss or ''
  checkOutTime?: string; // HH:mm:ss or ''
  status: AttendanceStatus;
  note?: string;
  source: AttendanceSource;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const DEFAULT_SETTINGS: Omit<TeacherSettings, 'ownerId'> = {
  schoolName: 'SMP Negeri 1 Nusantara',
  academicYear: '2026/2027',
  lateThreshold: '07:15',
  beepEnabled: true,
  cityName: '',
  reportDate: '',
  principalName: '',
  principalNip: '',
  homeroomName: '',
  homeroomNip: '',
  homeroomByClass: {},
};

export const SAMPLE_STUDENTS: StudentInput[] = [
  { nis: '2026001', name: 'Ahmad Fauzi Pratama', className: '7A', gender: 'L' },
  { nis: '2026002', name: 'Siti Aisyah Rahma', className: '7A', gender: 'P' },
  { nis: '2026003', name: 'Budi Santoso', className: '7A', gender: 'L' },
  { nis: '2026004', name: 'Dewi Lestari Putri', className: '7B', gender: 'P' },
  { nis: '2026005', name: 'Rizky Ramadhan', className: '7B', gender: 'L' },
  { nis: '2026006', name: 'Nadia Safitri', className: '8A', gender: 'P' },
  { nis: '2026007', name: 'Fajar Hidayat', className: '8A', gender: 'L' },
  { nis: '2026008', name: 'Intan Permata Sari', className: '8B', gender: 'P' },
];

export function sanitizeStudentId(nis: string): string {
  const cleaned = nis
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, LIMITS.STUDENT_ID_MAX) || `s_${Date.now()}`;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(dateStr?: string): string {
  if (dateStr && PATTERNS.DATE.test(dateStr)) {
    return dateStr.slice(0, 7);
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getCurrentTimeString(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function determineStatus(timeStr: string, lateThreshold: string): 'Hadir' | 'Terlambat' {
  const hhmm = timeStr.slice(0, 5);
  return hhmm > lateThreshold ? 'Terlambat' : 'Hadir';
}

export function formatIndonesianDate(dateStr: string): string {
  if (!PATTERNS.DATE.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatIndonesianMonth(monthStr: string): string {
  if (!PATTERNS.MONTH.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

export function formatIndonesianDateLong(dateStr?: string): string {
  if (dateStr && PATTERNS.DATE.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(y, m - 1, d));
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

export function getEffectiveReportDateText(reportDate?: string, fallbackDate?: string): string {
  if (reportDate && PATTERNS.DATE.test(reportDate)) {
    return formatIndonesianDateLong(reportDate);
  }
  if (fallbackDate && PATTERNS.DATE.test(fallbackDate)) {
    return formatIndonesianDateLong(fallbackDate);
  }
  return formatIndonesianDateLong();
}

export function getHomeroomForClass(
  settings: TeacherSettings,
  classFilter: string,
): HomeroomTeacher {
  if (classFilter && classFilter !== 'ALL') {
    const entry = settings.homeroomByClass?.[classFilter];
    if (entry && (entry.name?.trim() || entry.nip?.trim())) {
      return {
        name: entry.name?.trim() || '',
        nip: entry.nip?.trim() || '',
      };
    }
  }
  return {
    name: settings.homeroomName?.trim() || '',
    nip: settings.homeroomNip?.trim() || '',
  };
}

export function getDaysInMonth(monthStr: string): number[] {
  const [y, m] = monthStr.split('-').map(Number);
  const total = new Date(y, m, 0).getDate();
  return Array.from({ length: total }, (_, i) => i + 1);
}

export function statusDisplayLabel(status?: AttendanceStatus): string {
  if (!status || status === 'Alpha') return 'Tidak Masuk';
  return status;
}

export function statusColorClass(status: AttendanceStatus | 'Tidak Masuk'): string {
  switch (status) {
    case 'Hadir':
      return 'text-emerald-700';
    case 'Terlambat':
      return 'text-amber-700';
    case 'Izin':
    case 'Sakit':
      return 'text-sky-700';
    case 'Alpha':
    case 'Tidak Masuk':
      return 'text-red-700';
    default:
      return 'text-slate-600';
  }
}

export function statusShortCode(status?: AttendanceStatus): string {
  switch (status) {
    case 'Hadir':
      return 'H';
    case 'Terlambat':
      return 'T';
    case 'Izin':
      return 'I';
    case 'Sakit':
      return 'S';
    case 'Alpha':
      return 'A';
    default:
      return '-';
  }
}

export function extractUniqueClasses(students: Student[]): string[] {
  return Array.from(new Set(students.map((s) => s.className.trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true }),
  );
}
