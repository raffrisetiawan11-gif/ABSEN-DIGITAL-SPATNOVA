import { useCallback, useEffect, useMemo, useRef, useState, FormEvent } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  AlertCircle,
  Volume2,
  VolumeX,
  RefreshCw,
  Keyboard,
  LogIn,
  LogOut,
} from 'lucide-react';
import {
  AttendanceRecord,
  determineStatus,
  formatIndonesianDate,
  getCurrentTimeString,
  getTodayDateKey,
  sanitizeStudentId,
  ScanMode,
  statusColorClass,
  statusDisplayLabel,
  Student,
  TeacherSettings,
} from '../types/attendance';
import { playScanBeep, unlockAudio } from '../lib/audio';

interface ScanFeedback {
  kind: 'success' | 'late' | 'checkout' | 'duplicate' | 'error';
  title: string;
  subtitle: string;
  time?: string;
}

interface ScannerPageProps {
  students: Student[];
  todayRecords: AttendanceRecord[];
  settings: TeacherSettings;
  beepEnabled: boolean;
  onToggleBeep: () => void;
  onScanCheckIn: (params: {
    student: Student;
    date: string;
    checkInTime: string;
    status: 'Hadir' | 'Terlambat';
  }) => Promise<{ record: AttendanceRecord; alreadyExists: boolean }>;
  onScanCheckOut: (params: {
    student: Student;
    date: string;
    checkOutTime: string;
  }) => Promise<{ record: AttendanceRecord; alreadyCheckedOut: boolean; withoutCheckIn: boolean }>;
  onOpenSettings: () => void;
  onGoToStudents: () => void;
}

interface CameraDevice {
  id: string;
  label: string;
}

export function ScannerPage({
  students,
  todayRecords,
  settings,
  beepEnabled,
  onToggleBeep,
  onScanCheckIn,
  onScanCheckOut,
  onOpenSettings,
  onGoToStudents,
}: ScannerPageProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const processingRef = useRef(false);

  const [scanMode, setScanMode] = useState<ScanMode>('in');
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [manualNis, setManualNis] = useState('');
  const [clockText, setClockText] = useState(() => getCurrentTimeString());

  const todayDate = getTodayDateKey();

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(getCurrentTimeString());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const studentLookup = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) {
      map.set(s.nis.toLowerCase(), s);
      map.set(s.id.toLowerCase(), s);
      map.set(sanitizeStudentId(s.nis).toLowerCase(), s);
    }
    return map;
  }, [students]);

  const stats = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let sudahPulang = 0;
    let izinSakit = 0;
    const absentIds = new Set<string>();
    const activeIds = new Set<string>();

    for (const rec of todayRecords) {
      if (rec.status === 'Hadir') {
        hadir++;
        activeIds.add(rec.studentId);
      } else if (rec.status === 'Terlambat') {
        terlambat++;
        activeIds.add(rec.studentId);
      } else if (rec.status === 'Izin' || rec.status === 'Sakit') {
        izinSakit++;
        activeIds.add(rec.studentId);
      } else if (rec.status === 'Alpha') {
        absentIds.add(rec.studentId);
      }
      if (rec.checkOutTime) {
        sudahPulang++;
      }
    }

    const tidakMasuk = students.filter((s) => absentIds.has(s.id) || !activeIds.has(s.id)).length;
    return { hadir, terlambat, sudahPulang, izinSakit, tidakMasuk };
  }, [todayRecords, students]);

  const handleDecodedCode = useCallback(
    async (rawCode: string, fromManual = false) => {
      const code = rawCode.trim();
      if (!code) return;

      const scanKey = `${scanMode}:${code.toLowerCase()}`;
      const now = Date.now();
      if (!fromManual && lastScannedRef.current.key === scanKey && now - lastScannedRef.current.at < 3500) {
        return;
      }
      if (processingRef.current) return;

      processingRef.current = true;
      lastScannedRef.current = { key: scanKey, at: now };

      try {
        const student =
          studentLookup.get(code.toLowerCase()) ||
          studentLookup.get(sanitizeStudentId(code).toLowerCase());

        if (!student) {
          if (beepEnabled) playScanBeep('error');
          setFeedback({
            kind: 'error',
            title: 'NIS Tidak Ditemukan',
            subtitle: `Kode "${code}" belum terdaftar di Data Siswa.`,
            time: getCurrentTimeString(),
          });
          return;
        }

        const timeNow = getCurrentTimeString();

        if (scanMode === 'out') {
          const result = await onScanCheckOut({
            student,
            date: todayDate,
            checkOutTime: timeNow,
          });

          if (result.alreadyCheckedOut) {
            if (beepEnabled) playScanBeep('duplicate');
            setFeedback({
              kind: 'duplicate',
              title: `${student.name} Sudah Scan Pulang`,
              subtitle: `Masuk ${result.record.checkInTime || '-'} · Pulang ${result.record.checkOutTime || '-'}`,
              time: result.record.checkOutTime,
            });
            return;
          }

          if (navigator.vibrate) navigator.vibrate([50, 30, 50]);
          if (beepEnabled) playScanBeep('checkout');
          setFeedback({
            kind: 'checkout',
            title: `${student.name} — Pulang`,
            subtitle: result.withoutCheckIn
              ? `NIS ${student.nis} · Kelas ${student.className} · Dicatat tanpa scan masuk`
              : `NIS ${student.nis} · Kelas ${student.className} · Masuk ${result.record.checkInTime}`,
            time: result.record.checkOutTime,
          });
          return;
        }

        // Mode Masuk (check-in)
        const status = determineStatus(timeNow, settings.lateThreshold);
        const result = await onScanCheckIn({
          student,
          date: todayDate,
          checkInTime: timeNow,
          status,
        });

        if (result.alreadyExists) {
          if (beepEnabled) playScanBeep('duplicate');
          setFeedback({
            kind: 'duplicate',
            title: `${student.name} Sudah Tercatat`,
            subtitle: `Masuk ${result.record.checkInTime || '-'} (${statusDisplayLabel(result.record.status)}). Ubah ke mode Scan Pulang untuk mencatat jam pulang.`,
            time: result.record.checkInTime || undefined,
          });
          return;
        }

        if (navigator.vibrate) {
          navigator.vibrate(status === 'Hadir' ? 70 : [60, 40, 60]);
        }
        if (beepEnabled) {
          playScanBeep(status === 'Hadir' ? 'success' : 'late');
        }
        setFeedback({
          kind: status === 'Hadir' ? 'success' : 'late',
          title: `${student.name} — ${status}`,
          subtitle: `NIS ${student.nis} · Kelas ${student.className}`,
          time: result.record.checkInTime,
        });
      } catch (err) {
        if (beepEnabled) playScanBeep('error');
        setFeedback({
          kind: 'error',
          title: 'Gagal Mencatat Absensi',
          subtitle: err instanceof Error ? err.message : 'Periksa koneksi internet Anda.',
        });
      } finally {
        processingRef.current = false;
      }
    },
    [scanMode, studentLookup, beepEnabled, settings.lateThreshold, onScanCheckIn, onScanCheckOut, todayDate],
  );

  // Keep latest callback ref for html5-qrcode listener
  const callbackRef = useRef(handleDecodedCode);
  callbackRef.current = handleDecodedCode;

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore teardown errors when switching tabs
      }
    }
    setIsScanning(false);
  }, []);

  const startCamera = useCallback(
    async (explicitCameraId?: string) => {
      unlockAudio();
      setCameraError(null);
      setStarting(true);

      await stopCamera();

      try {
        const instance = new Html5Qrcode('qr-reader', {
          verbose: false,
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
          ],
        });
        scannerRef.current = instance;

        let target: string | MediaTrackConstraints = explicitCameraId || { facingMode: 'environment' };
        if (!explicitCameraId && cameras.length === 0) {
          try {
            const devices = await Html5Qrcode.getCameras();
            setCameras(devices);
            const backCam = devices.find((d) =>
              /back|rear|belakang|environment/i.test(d.label),
            );
            if (backCam) {
              target = backCam.id;
              setSelectedCameraId(backCam.id);
            } else if (devices[0]) {
              target = devices[0].id;
              setSelectedCameraId(devices[0].id);
            }
          } catch {
            // Fall back to facingMode environment
          }
        }

        await instance.start(
          target,
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const size = Math.max(180, Math.min(260, Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72)));
              return { width: size, height: size };
            },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            void callbackRef.current(decodedText, false);
          },
          () => {
            // Frame decode miss - ignore silently
          },
        );
        setIsScanning(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/permission|denied|NotAllowed/i.test(msg)) {
          setCameraError(
            'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser Anda lalu tekan Mulai Kamera lagi.',
          );
        } else if (/NotFound|no camera/i.test(msg)) {
          setCameraError('Tidak ada kamera yang terdeteksi pada perangkat ini. Gunakan input NIS manual di bawah.');
        } else {
          setCameraError('Kamera tidak dapat dimulai saat ini. Pastikan tidak sedang dipakai aplikasi lain, atau gunakan input NIS manual.');
        }
        setIsScanning(false);
      } finally {
        setStarting(false);
      }
    },
    [stopCamera, cameras.length],
  );

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    const code = manualNis.trim();
    if (!code) return;
    setManualNis('');
    await handleDecodedCode(code, true);
  };

  const handleCameraSwitch = async () => {
    if (cameras.length < 2) return;
    const currentIdx = cameras.findIndex((c) => c.id === selectedCameraId);
    const nextCam = cameras[(currentIdx + 1) % cameras.length];
    setSelectedCameraId(nextCam.id);
    if (isScanning) {
      await startCamera(nextCam.id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Pemindai Absensi
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatIndonesianDate(todayDate)}
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-medium text-slate-700">{clockText}</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="hover:text-teal-700 underline underline-offset-2 cursor-pointer"
            >
              Batas tepat waktu {settings.lateThreshold}
            </button>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            unlockAudio();
            onToggleBeep();
          }}
          className="self-start sm:self-auto min-h-[40px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          {beepEnabled ? (
            <>
              <Volume2 className="w-4 h-4 text-teal-700" />
              Suara Beep Aktif
            </>
          ) : (
            <>
              <VolumeX className="w-4 h-4 text-slate-400" />
              Suara Beep Mati
            </>
          )}
        </button>
      </div>

      {/* Warning if no students yet */}
      {students.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm text-amber-900">
            Belum ada data siswa terdaftar. Tambahkan atau impor data siswa terlebih dahulu agar pemindaian QR bisa mencocokkan NIS.
          </p>
          <button
            type="button"
            onClick={onGoToStudents}
            className="min-h-[40px] px-4 text-sm font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Buka Data Siswa
          </button>
        </div>
      )}

      {/* Main 2-column split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Camera scanner card */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5">
            {/* Scan Mode Switch: Masuk vs Pulang */}
            <div className="mb-4 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setScanMode('in');
                  setFeedback(null);
                }}
                className={`min-h-[44px] px-3 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  scanMode === 'in'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="w-4 h-4" />
                Scan Masuk
              </button>
              <button
                type="button"
                onClick={() => {
                  setScanMode('out');
                  setFeedback(null);
                }}
                className={`min-h-[44px] px-3 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  scanMode === 'out'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogOut className="w-4 h-4" />
                Scan Pulang
              </button>
            </div>

            <div className="relative w-full aspect-square max-h-[360px] mx-auto rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">
              <div id="qr-reader" className="w-full h-full" />

              {!isScanning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 bg-slate-900/95 text-white">
                  <Camera className="w-10 h-10 text-teal-400" />
                  <p className="mt-3 font-display text-base font-semibold">
                    {scanMode === 'in' ? 'Siap Scan Kehadiran Masuk' : 'Siap Scan Jam Pulang'}
                  </p>
                  <p className="mt-1 text-xs text-slate-300 max-w-xs leading-relaxed">
                    {scanMode === 'in'
                      ? 'Arahkan kamera ke kartu siswa untuk mencatat jam masuk serta status Hadir atau Terlambat.'
                      : 'Arahkan kamera ke kartu siswa saat pulang untuk melengkapi jam pulang di rekap.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void startCamera(selectedCameraId || undefined)}
                    disabled={starting}
                    className="mt-5 min-h-[46px] px-6 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {starting ? 'Membuka Kamera...' : 'Mulai Kamera'}
                  </button>
                </div>
              )}
            </div>

            {cameraError && (
              <div className="mt-3 flex items-start gap-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cameraError}</span>
              </div>
            )}

            {/* Camera controls */}
            {isScanning && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {cameras.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleCameraSwitch()}
                      className="min-h-[42px] px-3.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Ganti Kamera
                    </button>
                  )}
                  <span className="text-xs text-slate-500 truncate max-w-[180px]">
                    Mode: {scanMode === 'in' ? 'Masuk' : 'Pulang'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="min-h-[42px] px-3.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Hentikan
                </button>
              </div>
            )}

            {/* Scan feedback banner */}
            {feedback && (
              <div
                role="status"
                aria-live="polite"
                className={`mt-4 p-4 rounded-xl border flex items-start gap-3 transition-all ${
                  feedback.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : feedback.kind === 'checkout'
                      ? 'bg-slate-100 border-slate-300 text-slate-900'
                      : feedback.kind === 'late'
                        ? 'bg-amber-50 border-amber-200 text-amber-950'
                        : feedback.kind === 'duplicate'
                          ? 'bg-sky-50 border-sky-200 text-sky-950'
                          : 'bg-red-50 border-red-200 text-red-950'
                }`}
              >
                {feedback.kind === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                ) : feedback.kind === 'checkout' ? (
                  <LogOut className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                ) : feedback.kind === 'late' ? (
                  <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      feedback.kind === 'duplicate' ? 'text-sky-700' : 'text-red-700'
                    }`}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-snug">{feedback.title}</p>
                  <p className="mt-0.5 text-xs opacity-85">{feedback.subtitle}</p>
                </div>
                {feedback.time && (
                  <span className="font-mono tabular-nums text-xs font-semibold shrink-0">
                    {feedback.time}
                  </span>
                )}
              </div>
            )}

            {/* Manual NIS / USB Barcode scanner fallback */}
            <form onSubmit={handleManualSubmit} className="mt-5 pt-4 border-t border-slate-100">
              <label htmlFor="manualNis" className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-2">
                <Keyboard className="w-3.5 h-3.5 text-slate-400" />
                Input Manual NIS ({scanMode === 'in' ? 'Catat Masuk' : 'Catat Pulang'})
              </label>
              <div className="flex gap-2">
                <input
                  id="manualNis"
                  type="text"
                  value={manualNis}
                  onChange={(e) => setManualNis(e.target.value)}
                  placeholder="Ketik NIS lalu tekan Catat..."
                  className="flex-1 min-h-[44px] px-3.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {scanMode === 'in' ? 'Masuk' : 'Pulang'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right: Today's summary & live check-in/out feed */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Ringkasan Hari Ini
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div className="border-b border-slate-100 pb-3">
                <p className="text-xs text-slate-500">Hadir / Terlambat</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-700">
                  {stats.hadir}
                  <span className="text-base font-medium text-amber-700"> / {stats.terlambat}</span>
                </p>
              </div>
              <div className="border-b border-slate-100 pb-3">
                <p className="text-xs text-slate-500">Sudah Pulang</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900">
                  {stats.sudahPulang}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Sakit / Izin</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-sky-700">
                  {stats.izinSakit}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Tidak Masuk</p>
                <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-red-700">
                  {stats.tidakMasuk}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Scan Terbaru
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {todayRecords.length} tercatat
              </span>
            </div>

            {todayRecords.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-slate-500">
                Belum ada siswa yang tercatat hari ini.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                {todayRecords.slice(0, 20).map((rec) => (
                  <li key={rec.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{rec.name}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {rec.nis}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        {rec.className}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-xs font-semibold ${statusColorClass(rec.status)}`}>
                        {statusDisplayLabel(rec.status)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {rec.checkInTime ? `M ${rec.checkInTime.slice(0, 5)}` : 'M -'}
                        <span className="mx-1 text-slate-300">·</span>
                        {rec.checkOutTime ? `P ${rec.checkOutTime.slice(0, 5)}` : 'P -'}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
