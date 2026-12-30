import { useState, FormEvent } from 'react';
import { X, Volume2, LogOut } from 'lucide-react';
import { TeacherSettings, LIMITS, PATTERNS } from '../types/attendance';
import { playScanBeep, unlockAudio } from '../lib/audio';

interface SettingsModalProps {
  settings: TeacherSettings;
  userEmail?: string | null;
  onSave: (next: {
    schoolName: string;
    academicYear?: string;
    lateThreshold: string;
    beepEnabled: boolean;
    cityName?: string;
    principalName?: string;
    principalNip?: string;
    homeroomName?: string;
    homeroomNip?: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({ settings, userEmail, onSave, onSignOut, onClose }: SettingsModalProps) {
  const [schoolName, setSchoolName] = useState(settings.schoolName);
  const [academicYear, setAcademicYear] = useState(settings.academicYear || '');
  const [lateThreshold, setLateThreshold] = useState(settings.lateThreshold);
  const [beepEnabled, setBeepEnabled] = useState(settings.beepEnabled);
  const [cityName, setCityName] = useState(settings.cityName || '');
  const [principalName, setPrincipalName] = useState(settings.principalName || '');
  const [principalNip, setPrincipalNip] = useState(settings.principalNip || '');
  const [homeroomName, setHomeroomName] = useState(settings.homeroomName || '');
  const [homeroomNip, setHomeroomNip] = useState(settings.homeroomNip || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!schoolName.trim()) {
      setError('Nama sekolah wajib diisi.');
      return;
    }
    if (!PATTERNS.TIME_HHMM.test(lateThreshold)) {
      setError('Format jam batas terlambat harus HH:mm.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        schoolName: schoolName.trim(),
        academicYear: academicYear.trim(),
        lateThreshold,
        beepEnabled,
        cityName: cityName.trim(),
        principalName: principalName.trim(),
        principalNip: principalNip.trim(),
        homeroomName: homeroomName.trim(),
        homeroomNip: homeroomNip.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h2 className="font-display text-lg font-semibold text-slate-900">Pengaturan Sekolah</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="schoolName" className="block text-sm font-medium text-slate-700 mb-1.5">
              Nama Sekolah
            </label>
            <input
              id="schoolName"
              type="text"
              maxLength={LIMITS.SCHOOL_NAME_MAX}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="Contoh: SMP Negeri 1 Nusantara"
              className="w-full min-h-[44px] px-3.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="academicYear" className="block text-sm font-medium text-slate-700 mb-1.5">
                Tahun Ajaran
              </label>
              <input
                id="academicYear"
                type="text"
                maxLength={LIMITS.ACADEMIC_YEAR_MAX}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026/2027"
                className="w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label htmlFor="lateThreshold" className="block text-sm font-medium text-slate-700 mb-1.5">
                Batas Tepat Waktu
              </label>
              <input
                id="lateThreshold"
                type="time"
                value={lateThreshold}
                onChange={(e) => setLateThreshold(e.target.value)}
                className="w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>
          <p className="text-xs text-slate-500 -mt-2">
            Scan QR setelah pukul <span className="font-mono tabular-nums font-medium">{lateThreshold}</span> otomatis tercatat sebagai Terlambat.
          </p>

          <div className="flex items-center justify-between gap-4 py-3 border-y border-slate-100">
            <div>
              <p className="text-sm font-medium text-slate-800">Bunyi Beep saat Scan</p>
              <p className="text-xs text-slate-500">Konfirmasi suara otomatis setelah berhasil memindai</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  playScanBeep('success');
                }}
                className="min-h-[38px] px-3 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Tes
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={beepEnabled}
                onClick={() => setBeepEnabled((v) => !v)}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                  beepEnabled ? 'bg-teal-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    beepEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Signature section for PDF & Print reports */}
          <div className="space-y-3 pt-1">
            <p className="text-sm font-semibold text-slate-900">Tanda Tangan Laporan (PDF &amp; Cetak)</p>
            <div>
              <label htmlFor="cityName" className="block text-xs font-medium text-slate-600 mb-1">
                Kota / Kabupaten
              </label>
              <input
                id="cityName"
                type="text"
                maxLength={LIMITS.CITY_NAME_MAX}
                value={cityName}
                onChange={(e) => setCityName(e.target.value)}
                placeholder="Contoh: Bandung"
                className="w-full min-h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="principalName" className="block text-xs font-medium text-slate-600 mb-1">
                  Nama Kepala Sekolah
                </label>
                <input
                  id="principalName"
                  type="text"
                  maxLength={LIMITS.PRINCIPAL_NAME_MAX}
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  placeholder="Drs. H. Ahmad, M.Pd."
                  className="w-full min-h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label htmlFor="principalNip" className="block text-xs font-medium text-slate-600 mb-1">
                  NIP Kepala Sekolah
                </label>
                <input
                  id="principalNip"
                  type="text"
                  maxLength={LIMITS.NIP_MAX}
                  value={principalNip}
                  onChange={(e) => setPrincipalNip(e.target.value)}
                  placeholder="19680101 199503 1 001"
                  className="w-full min-h-[42px] px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="homeroomName" className="block text-xs font-medium text-slate-600 mb-1">
                  Nama Wali Kelas
                </label>
                <input
                  id="homeroomName"
                  type="text"
                  maxLength={LIMITS.HOMEROOM_NAME_MAX}
                  value={homeroomName}
                  onChange={(e) => setHomeroomName(e.target.value)}
                  placeholder="Siti Rahma, S.Pd."
                  className="w-full min-h-[42px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label htmlFor="homeroomNip" className="block text-xs font-medium text-slate-600 mb-1">
                  NIP Wali Kelas
                </label>
                <input
                  id="homeroomNip"
                  type="text"
                  maxLength={LIMITS.NIP_MAX}
                  value={homeroomNip}
                  onChange={(e) => setHomeroomNip(e.target.value)}
                  placeholder="19890512 201502 2 003"
                  className="w-full min-h-[42px] px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-red-700">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 truncate">{userEmail || 'Akun Google'}</span>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] px-3 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
}
