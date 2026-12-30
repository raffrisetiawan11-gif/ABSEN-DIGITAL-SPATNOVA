import { useState, FormEvent } from 'react';
import { X, Volume2, LogOut, Building2, ChevronRight } from 'lucide-react';
import { TeacherSettings, PATTERNS } from '../types/attendance';
import { playScanBeep, unlockAudio } from '../lib/audio';
import { formatUserFacingError } from '../lib/firebase';

interface SettingsModalProps {
  settings: TeacherSettings;
  userEmail?: string | null;
  onSave: (next: { lateThreshold: string; beepEnabled: boolean }) => Promise<void>;
  onOpenSchoolProfile: () => void;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  settings,
  userEmail,
  onSave,
  onOpenSchoolProfile,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const [lateThreshold, setLateThreshold] = useState(settings.lateThreshold);
  const [beepEnabled, setBeepEnabled] = useState(settings.beepEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!PATTERNS.TIME_HHMM.test(lateThreshold)) {
      setError('Format jam batas terlambat harus HH:mm.');
      return;
    }
    setSaving(true);
    try {
      await onSave({ lateThreshold, beepEnabled });
      onClose();
    } catch (err) {
      setError(formatUserFacingError(err, 'Gagal menyimpan pengaturan.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <h2 className="font-display text-lg font-semibold text-slate-900">Pengaturan Scanner</h2>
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
            <p className="mt-1.5 text-xs text-slate-500">
              Scan QR setelah pukul <span className="font-mono tabular-nums font-medium">{lateThreshold}</span> otomatis tercatat sebagai Terlambat.
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 py-3 border-y border-slate-100">
            <div>
              <p className="text-sm font-medium text-slate-800">Bunyi Beep saat Scan</p>
              <p className="text-xs text-slate-500">Konfirmasi suara otomatis setelah memindai</p>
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

          {/* Shortcut to Data Sekolah page */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSchoolProfile();
            }}
            className="w-full p-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">Data Sekolah &amp; Wali Kelas</p>
                <p className="text-xs text-slate-500 truncate">
                  Nama sekolah, kepala sekolah, tempat, tanggal &amp; wali kelas
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {error && <p className="text-xs text-red-700 leading-snug">{error}</p>}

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
              {saving ? 'Menyimpan...' : 'Simpan'}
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
