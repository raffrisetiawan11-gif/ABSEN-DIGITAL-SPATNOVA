import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2, CheckCircle2 } from 'lucide-react';
import {
  extractUniqueClasses,
  formatIndonesianDateLong,
  HomeroomTeacher,
  LIMITS,
  Student,
  TeacherSettings,
} from '../types/attendance';
import { formatUserFacingError } from '../lib/firebase';

interface SchoolProfilePageProps {
  settings: TeacherSettings;
  students: Student[];
  onSave: (next: {
    schoolName: string;
    academicYear: string;
    cityName: string;
    reportDate: string;
    principalName: string;
    principalNip: string;
    homeroomName: string;
    homeroomNip: string;
    homeroomByClass: Record<string, HomeroomTeacher>;
  }) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function SchoolProfilePage({ settings, students, onSave, onNotify }: SchoolProfilePageProps) {
  const [schoolName, setSchoolName] = useState(settings.schoolName);
  const [academicYear, setAcademicYear] = useState(settings.academicYear || '');
  const [cityName, setCityName] = useState(settings.cityName || '');
  const [dateMode, setDateMode] = useState<'auto' | 'manual'>(
    settings.reportDate ? 'manual' : 'auto',
  );
  const [reportDate, setReportDate] = useState(settings.reportDate || '');
  const [principalName, setPrincipalName] = useState(settings.principalName || '');
  const [principalNip, setPrincipalNip] = useState(settings.principalNip || '');
  const [homeroomName, setHomeroomName] = useState(settings.homeroomName || '');
  const [homeroomNip, setHomeroomNip] = useState(settings.homeroomNip || '');
  const [homeroomByClass, setHomeroomByClass] = useState<Record<string, HomeroomTeacher>>(
    () => ({ ...(settings.homeroomByClass || {}) }),
  );
  const [manualClasses, setManualClasses] = useState<string[]>([]);
  const [newClassInput, setNewClassInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync state when settings load from Firestore
  useEffect(() => {
    setSchoolName(settings.schoolName);
    setAcademicYear(settings.academicYear || '');
    setCityName(settings.cityName || '');
    setReportDate(settings.reportDate || '');
    setDateMode(settings.reportDate ? 'manual' : 'auto');
    setPrincipalName(settings.principalName || '');
    setPrincipalNip(settings.principalNip || '');
    setHomeroomName(settings.homeroomName || '');
    setHomeroomNip(settings.homeroomNip || '');
    setHomeroomByClass({ ...(settings.homeroomByClass || {}) });
  }, [settings]);

  const studentCountsByClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of students) {
      const key = s.className.trim();
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [students]);

  const allClasses = useMemo(() => {
    const set = new Set<string>([
      ...extractUniqueClasses(students),
      ...Object.keys(homeroomByClass),
      ...manualClasses,
    ]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students, homeroomByClass, manualClasses]);

  const handleClassFieldChange = (cls: string, field: 'name' | 'nip', value: string) => {
    setSavedNotice(false);
    setHomeroomByClass((prev) => ({
      ...prev,
      [cls]: {
        name: field === 'name' ? value : prev[cls]?.name || '',
        nip: field === 'nip' ? value : prev[cls]?.nip || '',
      },
    }));
  };

  const handleAddClass = () => {
    const cleaned = newClassInput.trim().slice(0, LIMITS.CLASS_NAME_MAX);
    if (!cleaned) return;
    if (allClasses.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      onNotify(`Kelas "${cleaned}" sudah ada di daftar.`, 'error');
      return;
    }
    setManualClasses((prev) => [...prev, cleaned]);
    setHomeroomByClass((prev) => ({
      ...prev,
      [cleaned]: prev[cleaned] || { name: '', nip: '' },
    }));
    setNewClassInput('');
    setSavedNotice(false);
  };

  const handleRemoveManualClass = (cls: string) => {
    setManualClasses((prev) => prev.filter((c) => c !== cls));
    setHomeroomByClass((prev) => {
      const next = { ...prev };
      delete next[cls];
      return next;
    });
    setSavedNotice(false);
  };

  const previewDateText =
    dateMode === 'manual' && reportDate
      ? formatIndonesianDateLong(reportDate)
      : formatIndonesianDateLong();
  const previewSignatureLine = cityName.trim()
    ? `${cityName.trim()}, ${previewDateText}`
    : previewDateText;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);

    if (!schoolName.trim()) {
      setError('Nama sekolah wajib diisi.');
      return;
    }

    const finalReportDate = dateMode === 'manual' ? reportDate.trim() : '';
    const cleanedMap: Record<string, HomeroomTeacher> = {};
    for (const [cls, entry] of Object.entries(homeroomByClass)) {
      const name = entry.name.trim().slice(0, LIMITS.HOMEROOM_NAME_MAX);
      const nip = entry.nip.trim().slice(0, LIMITS.NIP_MAX);
      if (name || nip) {
        cleanedMap[cls] = { name, nip };
      }
    }

    setSaving(true);
    try {
      await onSave({
        schoolName: schoolName.trim(),
        academicYear: academicYear.trim(),
        cityName: cityName.trim(),
        reportDate: finalReportDate,
        principalName: principalName.trim(),
        principalNip: principalNip.trim(),
        homeroomName: homeroomName.trim(),
        homeroomNip: homeroomNip.trim(),
        homeroomByClass: cleanedMap,
      });
      setSavedNotice(true);
      onNotify('Data sekolah & wali kelas berhasil disimpan.');
    } catch (err) {
      const msg = formatUserFacingError(err, 'Gagal menyimpan data sekolah.');
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Data Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Atur identitas sekolah, kepala sekolah, tempat &amp; tanggal rekap, serta wali kelas per kelas.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[42px] px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Data Sekolah'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800 leading-snug"
        >
          {error}
        </div>
      )}

      {savedNotice && !error && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Data sekolah berhasil disimpan dan otomatis digunakan pada pratinjau cetak &amp; PDF rekap.
        </div>
      )}

      {/* Section 1: School Identity & Principal */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Identitas Sekolah &amp; Kepala Sekolah
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ditampilkan di kop laporan, kartu QR siswa, dan bagian tanda tangan &ldquo;Mengetahui&rdquo;.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-8">
            <label htmlFor="sp-schoolName" className="block text-sm font-medium text-slate-700 mb-1.5">
              Nama Sekolah
            </label>
            <input
              id="sp-schoolName"
              type="text"
              maxLength={LIMITS.SCHOOL_NAME_MAX}
              value={schoolName}
              onChange={(e) => {
                setSchoolName(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="Contoh: SMP Negeri 1 Nusantara"
              className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="sp-academicYear" className="block text-sm font-medium text-slate-700 mb-1.5">
              Tahun Ajaran
            </label>
            <input
              id="sp-academicYear"
              type="text"
              maxLength={LIMITS.ACADEMIC_YEAR_MAX}
              value={academicYear}
              onChange={(e) => {
                setAcademicYear(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="2026/2027"
              className="w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-7">
            <label htmlFor="sp-principalName" className="block text-sm font-medium text-slate-700 mb-1.5">
              Nama Kepala Sekolah
            </label>
            <input
              id="sp-principalName"
              type="text"
              maxLength={LIMITS.PRINCIPAL_NAME_MAX}
              value={principalName}
              onChange={(e) => {
                setPrincipalName(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="Drs. H. Ahmad, M.Pd."
              className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="sm:col-span-5">
            <label htmlFor="sp-principalNip" className="block text-sm font-medium text-slate-700 mb-1.5">
              NIP Kepala Sekolah <span className="text-slate-400 font-normal">(opsional)</span>
            </label>
            <input
              id="sp-principalNip"
              type="text"
              maxLength={LIMITS.NIP_MAX}
              value={principalNip}
              onChange={(e) => {
                setPrincipalNip(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="19680101 199503 1 001"
              className="w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>
      </section>

      {/* Section 2: Report Place & Date */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Tempat &amp; Tanggal Rekap Absen
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Dicetak di atas tanda tangan Wali Kelas pada rekap harian dan bulanan.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
          <div className="sm:col-span-5">
            <label htmlFor="sp-cityName" className="block text-sm font-medium text-slate-700 mb-1.5">
              Tempat (Kota / Kabupaten)
            </label>
            <input
              id="sp-cityName"
              type="text"
              maxLength={LIMITS.CITY_NAME_MAX}
              value={cityName}
              onChange={(e) => {
                setCityName(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="Contoh: Bandung"
              className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div className="sm:col-span-7 space-y-2.5">
            <span className="block text-sm font-medium text-slate-700">Tanggal Tanda Tangan Rekap</span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setDateMode('auto');
                  setSavedNotice(false);
                }}
                className={`min-h-[36px] px-3.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  dateMode === 'auto'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Otomatis
              </button>
              <button
                type="button"
                onClick={() => {
                  setDateMode('manual');
                  if (!reportDate) {
                    const now = new Date();
                    const yyyy = now.getFullYear();
                    const mm = String(now.getMonth() + 1).padStart(2, '0');
                    const dd = String(now.getDate()).padStart(2, '0');
                    setReportDate(`${yyyy}-${mm}-${dd}`);
                  }
                  setSavedNotice(false);
                }}
                className={`min-h-[36px] px-3.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  dateMode === 'manual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tanggal Manual
              </button>
            </div>

            {dateMode === 'manual' ? (
              <input
                type="date"
                aria-label="Tanggal tanda tangan rekap"
                value={reportDate}
                onChange={(e) => {
                  setReportDate(e.target.value);
                  setSavedNotice(false);
                }}
                className="block w-full sm:w-56 min-h-[42px] px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            ) : (
              <p className="text-xs text-slate-500">
                Rekap harian mengikuti tanggal absensi yang dipilih; rekap bulanan mengikuti tanggal hari ini.
              </p>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 text-xs text-slate-600">
          Pratinjau baris tempat &amp; tanggal:{' '}
          <span className="font-semibold text-slate-900">{previewSignatureLine}</span>
        </div>
      </section>

      {/* Section 3: Homeroom Teachers Per Class */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Wali Kelas Masing-Masing Kelas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saat filter kelas dipilih di Rekap Harian atau Bulanan, nama &amp; NIP wali kelas otomatis menyesuaikan.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              maxLength={LIMITS.CLASS_NAME_MAX}
              value={newClassInput}
              onChange={(e) => setNewClassInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddClass();
                }
              }}
              placeholder="Cth: 7A"
              aria-label="Nama kelas baru"
              className="w-28 min-h-[38px] px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <button
              type="button"
              onClick={handleAddClass}
              className="min-h-[38px] px-3.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Kelas
            </button>
          </div>
        </div>

        {allClasses.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
            Belum ada kelas terdaftar. Tambahkan siswa di menu Data Siswa atau klik <strong>Tambah Kelas</strong> di atas.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {allClasses.map((cls) => {
              const studentCount = studentCountsByClass.get(cls) || 0;
              const entry = homeroomByClass[cls] || { name: '', nip: '' };
              return (
                <div
                  key={cls}
                  className="py-4 first:pt-1 last:pb-1 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                >
                  <div className="sm:col-span-3 flex items-center justify-between sm:block">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Kelas {cls}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {studentCount > 0 ? `${studentCount} siswa` : 'Kelas manual'}
                      </p>
                    </div>
                    {studentCount === 0 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveManualClass(cls)}
                        aria-label={`Hapus kelas ${cls}`}
                        className="sm:hidden min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      maxLength={LIMITS.HOMEROOM_NAME_MAX}
                      value={entry.name}
                      onChange={(e) => handleClassFieldChange(cls, 'name', e.target.value)}
                      placeholder={`Nama wali kelas ${cls}`}
                      aria-label={`Nama wali kelas ${cls}`}
                      className="w-full min-h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>

                  <div className={studentCount === 0 ? 'sm:col-span-3' : 'sm:col-span-4'}>
                    <input
                      type="text"
                      maxLength={LIMITS.NIP_MAX}
                      value={entry.nip}
                      onChange={(e) => handleClassFieldChange(cls, 'nip', e.target.value)}
                      placeholder="NIP (opsional)"
                      aria-label={`NIP wali kelas ${cls}`}
                      className="w-full min-h-[42px] px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>

                  {studentCount === 0 && (
                    <div className="hidden sm:flex sm:col-span-1 justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveManualClass(cls)}
                        aria-label={`Hapus kelas ${cls}`}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Default fallback for "Semua Kelas" report */}
        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <p className="text-xs font-medium text-slate-600">
            Wali Kelas Default <span className="text-slate-400 font-normal">(opsional, dipakai saat mencetak filter &ldquo;Semua Kelas&rdquo;)</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7">
              <input
                type="text"
                maxLength={LIMITS.HOMEROOM_NAME_MAX}
                value={homeroomName}
                onChange={(e) => {
                  setHomeroomName(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder="Nama wali kelas default"
                aria-label="Nama wali kelas default"
                className="w-full min-h-[42px] px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
              />
            </div>
            <div className="sm:col-span-5">
              <input
                type="text"
                maxLength={LIMITS.NIP_MAX}
                value={homeroomNip}
                onChange={(e) => {
                  setHomeroomNip(e.target.value);
                  setSavedNotice(false);
                }}
                placeholder="NIP (opsional)"
                aria-label="NIP wali kelas default"
                className="w-full min-h-[42px] px-3 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Save Button (convenient on mobile after scrolling homeroom list) */}
      <div className="flex items-center justify-end pb-2">
        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto min-h-[44px] px-6 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Data Sekolah'}
        </button>
      </div>
    </form>
  );
}
