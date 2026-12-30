import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ScanLine,
  Users,
  ClipboardList,
  CalendarRange,
  Building2,
  Settings,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { auth, formatUserFacingError, googleProvider } from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { ScannerPage } from './components/ScannerPage';
import { StudentsPage } from './components/StudentsPage';
import { DailyReportPage } from './components/DailyReportPage';
import { MonthlyReportPage } from './components/MonthlyReportPage';
import { SchoolProfilePage } from './components/SchoolProfilePage';
import { SettingsModal } from './components/SettingsModal';
import {
  AppTab,
  AttendanceRecord,
  AttendanceStatus,
  DEFAULT_SETTINGS,
  getMonthKey,
  getTodayDateKey,
  HomeroomTeacher,
  ReportSignatures,
  Student,
  StudentInput,
  TeacherSettings,
} from './types/attendance';
import {
  batchImportStudents,
  createStudent,
  deleteStudent,
  fetchAttendanceByDate,
  fetchAttendanceByMonth,
  fetchStudents,
  loadSettings,
  recordAttendance,
  recordCheckOut,
  removeAttendanceRecord,
  saveSettings,
  updateStudent,
} from './services/attendanceService';

const NAV_ITEMS: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof ScanLine }> = [
  { id: 'scanner', label: 'Scanner', shortLabel: 'Scanner', icon: ScanLine },
  { id: 'students', label: 'Data Siswa', shortLabel: 'Siswa', icon: Users },
  { id: 'daily', label: 'Rekap Harian', shortLabel: 'Harian', icon: ClipboardList },
  { id: 'monthly', label: 'Rekap Bulanan', shortLabel: 'Bulanan', icon: CalendarRange },
  { id: 'school', label: 'Data Sekolah', shortLabel: 'Sekolah', icon: Building2 },
];

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

function HadirQRApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('scanner');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [settings, setSettings] = useState<TeacherSettings>({
    ...DEFAULT_SETTINGS,
    ownerId: '',
  });
  const [beepEnabled, setBeepEnabled] = useState(true);

  const [students, setStudents] = useState<Student[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);

  const [todayRecords, setTodayRecords] = useState<AttendanceRecord[]>([]);
  const [dailyDate, setDailyDate] = useState(() => getTodayDateKey());
  const [dailyRecords, setDailyRecords] = useState<AttendanceRecord[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);

  const [reportMonth, setReportMonth] = useState(() => getMonthKey());
  const [monthlyRecords, setMonthlyRecords] = useState<AttendanceRecord[]>([]);
  const [monthlyLoading, setMonthlyLoading] = useState(false);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  // Load workspace settings, students, and today's attendance once signed in
  useEffect(() => {
    if (!authReady || !uid) {
      setStudents([]);
      setTodayRecords([]);
      setDailyRecords([]);
      setMonthlyRecords([]);
      return;
    }

    let cancelled = false;
    const bootstrap = async () => {
      setStudentsLoading(true);
      setDailyLoading(true);
      try {
        const today = getTodayDateKey();
        const [loadedSettings, loadedStudents, loadedToday] = await Promise.all([
          loadSettings(uid),
          fetchStudents(uid),
          fetchAttendanceByDate(uid, today),
        ]);
        if (cancelled) return;
        setSettings(loadedSettings);
        setBeepEnabled(loadedSettings.beepEnabled);
        setStudents(loadedStudents);
        setTodayRecords(loadedToday);
        if (dailyDate === today) {
          setDailyRecords(loadedToday);
        }
      } catch (err) {
        if (!cancelled) {
          notify(formatUserFacingError(err, 'Gagal memuat data sekolah.'), 'error');
        }
      } finally {
        if (!cancelled) {
          setStudentsLoading(false);
          setDailyLoading(false);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  const loadDailyData = useCallback(
    async (targetDate: string) => {
      if (!uid) return;
      setDailyLoading(true);
      try {
        const data = await fetchAttendanceByDate(uid, targetDate);
        setDailyRecords(data);
        if (targetDate === getTodayDateKey()) {
          setTodayRecords(data);
        }
      } catch (err) {
        notify(formatUserFacingError(err, 'Gagal memuat rekap harian.'), 'error');
      } finally {
        setDailyLoading(false);
      }
    },
    [uid, notify],
  );

  const loadMonthlyData = useCallback(
    async (targetMonth: string) => {
      if (!uid) return;
      setMonthlyLoading(true);
      try {
        const data = await fetchAttendanceByMonth(uid, targetMonth);
        setMonthlyRecords(data);
      } catch (err) {
        notify(formatUserFacingError(err, 'Gagal memuat rekap bulanan.'), 'error');
      } finally {
        setMonthlyLoading(false);
      }
    },
    [uid, notify],
  );

  useEffect(() => {
    if (!uid || activeTab !== 'daily') return;
    void loadDailyData(dailyDate);
  }, [uid, activeTab, dailyDate, loadDailyData]);

  useEffect(() => {
    if (!uid || activeTab !== 'monthly') return;
    void loadMonthlyData(reportMonth);
  }, [uid, activeTab, reportMonth, loadMonthlyData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) return;
      setAuthError('Gagal masuk dengan Google. Pastikan popup diizinkan lalu coba kembali.');
    }
  };

  const handleSignOut = async () => {
    setSettingsOpen(false);
    await signOut(auth);
  };

  const handleSaveScannerSettings = async (next: {
    lateThreshold: string;
    beepEnabled: boolean;
  }) => {
    if (!uid) return;
    const saved = await saveSettings(uid, {
      schoolName: settings.schoolName,
      academicYear: settings.academicYear,
      lateThreshold: next.lateThreshold,
      beepEnabled: next.beepEnabled,
      cityName: settings.cityName,
      reportDate: settings.reportDate,
      principalName: settings.principalName,
      principalNip: settings.principalNip,
      homeroomName: settings.homeroomName,
      homeroomNip: settings.homeroomNip,
      homeroomByClass: settings.homeroomByClass,
    });
    setSettings(saved);
    setBeepEnabled(saved.beepEnabled);
    notify('Pengaturan scanner disimpan.');
  };

  const handleSaveSchoolProfile = async (next: {
    schoolName: string;
    academicYear: string;
    cityName: string;
    reportDate: string;
    principalName: string;
    principalNip: string;
    homeroomName: string;
    homeroomNip: string;
    homeroomByClass: Record<string, HomeroomTeacher>;
  }) => {
    if (!uid) return;
    const saved = await saveSettings(uid, {
      ...next,
      lateThreshold: settings.lateThreshold,
      beepEnabled,
    });
    setSettings(saved);
  };

  const handleSaveSignatures = async (signatures: ReportSignatures, classKey?: string) => {
    if (!uid) return;
    const nextByClass: Record<string, HomeroomTeacher> = {
      ...(settings.homeroomByClass || {}),
    };
    let nextDefaultName = settings.homeroomName || '';
    let nextDefaultNip = settings.homeroomNip || '';

    if (classKey) {
      if (signatures.homeroomName.trim() || signatures.homeroomNip.trim()) {
        nextByClass[classKey] = {
          name: signatures.homeroomName.trim(),
          nip: signatures.homeroomNip.trim(),
        };
      } else {
        delete nextByClass[classKey];
      }
    } else {
      nextDefaultName = signatures.homeroomName.trim();
      nextDefaultNip = signatures.homeroomNip.trim();
    }

    const saved = await saveSettings(uid, {
      schoolName: settings.schoolName,
      academicYear: settings.academicYear,
      lateThreshold: settings.lateThreshold,
      beepEnabled,
      cityName: signatures.cityName.trim(),
      reportDate: signatures.reportDate?.trim() || '',
      principalName: signatures.principalName.trim(),
      principalNip: signatures.principalNip.trim(),
      homeroomName: nextDefaultName,
      homeroomNip: nextDefaultNip,
      homeroomByClass: nextByClass,
    });
    setSettings(saved);
  };

  const handleCreateStudent = async (input: StudentInput) => {
    if (!uid) return;
    const created = await createStudent(uid, input);
    setStudents((prev) =>
      [...prev, created].sort((a, b) => {
        const cls = a.className.localeCompare(b.className, 'id', { numeric: true });
        return cls !== 0 ? cls : a.name.localeCompare(b.name, 'id');
      }),
    );
  };

  const handleUpdateStudent = async (id: string, input: StudentInput) => {
    if (!uid) return;
    const updated = await updateStudent(uid, id, input);
    setStudents((prev) =>
      prev
        .map((s) => (s.id === id ? updated : s))
        .sort((a, b) => {
          const cls = a.className.localeCompare(b.className, 'id', { numeric: true });
          return cls !== 0 ? cls : a.name.localeCompare(b.name, 'id');
        }),
    );
  };

  const handleDeleteStudent = async (student: Student) => {
    if (!uid) return;
    await deleteStudent(uid, student.id);
    setStudents((prev) => prev.filter((s) => s.id !== student.id));
  };

  const handleBatchImport = async (inputs: StudentInput[]) => {
    if (!uid) return { added: 0, skipped: 0 };
    const existingIds = new Set(students.map((s) => s.id));
    const result = await batchImportStudents(uid, inputs, existingIds);
    const refreshed = await fetchStudents(uid);
    setStudents(refreshed);
    return result;
  };

  const handleScanCheckIn = async (params: {
    student: Student;
    date: string;
    checkInTime: string;
    status: 'Hadir' | 'Terlambat';
  }) => {
    if (!uid) throw new Error('Sesi login tidak ditemukan.');
    const result = await recordAttendance(uid, {
      ...params,
      source: 'qr',
      allowOverwrite: false,
    });
    if (!result.alreadyExists) {
      setTodayRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      if (dailyDate === params.date) {
        setDailyRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      }
      if (reportMonth === getMonthKey(params.date)) {
        setMonthlyRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      }
    }
    return result;
  };

  const handleScanCheckOut = async (params: {
    student: Student;
    date: string;
    checkOutTime: string;
  }) => {
    if (!uid) throw new Error('Sesi login tidak ditemukan.');
    const result = await recordCheckOut(uid, params);
    if (!result.alreadyCheckedOut) {
      setTodayRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      if (dailyDate === params.date) {
        setDailyRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      }
      if (reportMonth === getMonthKey(params.date)) {
        setMonthlyRecords((prev) => [result.record, ...prev.filter((r) => r.id !== result.record.id)]);
      }
    }
    return result;
  };

  const handleManualSave = async (params: {
    student: Student;
    date: string;
    checkInTime: string;
    checkOutTime?: string;
    status: AttendanceStatus;
    note?: string;
  }) => {
    if (!uid) return;
    const { record } = await recordAttendance(uid, {
      ...params,
      source: 'manual',
      allowOverwrite: true,
    });
    setDailyRecords((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
    if (params.date === getTodayDateKey()) {
      setTodayRecords((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
    }
    if (reportMonth === getMonthKey(params.date)) {
      setMonthlyRecords((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
    }
  };

  const handleDeleteAttendance = async (record: AttendanceRecord) => {
    if (!uid) return;
    await removeAttendanceRecord(uid, record.id);
    setDailyRecords((prev) => prev.filter((r) => r.id !== record.id));
    setTodayRecords((prev) => prev.filter((r) => r.id !== record.id));
    setMonthlyRecords((prev) => prev.filter((r) => r.id !== record.id));
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
        <div className="text-sm text-slate-500 font-medium">Memuat HadirQR...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen onSignIn={handleSignIn} error={authError} />;
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col">
      {/* Desktop & Mobile Top Header (3-zone contract) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 lg:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark only */}
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            HadirQR
          </button>

          {/* Zone 2: Clean single-line desktop nav links */}
          <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-teal-700' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-teal-700 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="min-h-[38px] px-3.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Pengaturan
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-12">
        {activeTab === 'scanner' && (
          <ScannerPage
            students={students}
            todayRecords={todayRecords}
            settings={settings}
            beepEnabled={beepEnabled}
            onToggleBeep={() => setBeepEnabled((v) => !v)}
            onScanCheckIn={handleScanCheckIn}
            onScanCheckOut={handleScanCheckOut}
            onOpenSettings={() => setSettingsOpen(true)}
            onGoToStudents={() => setActiveTab('students')}
          />
        )}

        {activeTab === 'students' && (
          <StudentsPage
            students={students}
            settings={settings}
            loading={studentsLoading}
            onCreateStudent={handleCreateStudent}
            onUpdateStudent={handleUpdateStudent}
            onDeleteStudent={handleDeleteStudent}
            onBatchImport={handleBatchImport}
            onNotify={notify}
          />
        )}

        {activeTab === 'daily' && (
          <DailyReportPage
            students={students}
            settings={settings}
            date={dailyDate}
            records={dailyRecords}
            loading={dailyLoading}
            onDateChange={setDailyDate}
            onRefresh={() => void loadDailyData(dailyDate)}
            onManualSave={handleManualSave}
            onDeleteRecord={handleDeleteAttendance}
            onSaveSignatures={handleSaveSignatures}
            onNotify={notify}
          />
        )}

        {activeTab === 'monthly' && (
          <MonthlyReportPage
            students={students}
            settings={settings}
            month={reportMonth}
            records={monthlyRecords}
            loading={monthlyLoading}
            onMonthChange={setReportMonth}
            onRefresh={() => void loadMonthlyData(reportMonth)}
            onSaveSignatures={handleSaveSignatures}
            onNotify={notify}
          />
        )}
        {activeTab === 'school' && (
          <SchoolProfilePage
            settings={settings}
            students={students}
            onSave={handleSaveSchoolProfile}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (keeps combined sticky height <= 15%) */}
      <nav
        aria-label="Navigasi bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 no-print"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-teal-700' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[11px] font-medium leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-lg border text-sm font-medium flex items-start gap-2 shadow-sm max-w-[92vw] sm:max-w-lg ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
          )}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={{ ...settings, beepEnabled }}
          userEmail={user.email}
          onSave={handleSaveScannerSettings}
          onOpenSchoolProfile={() => setActiveTab('school')}
          onSignOut={handleSignOut}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HadirQRApp />
    </ErrorBoundary>
  );
}
