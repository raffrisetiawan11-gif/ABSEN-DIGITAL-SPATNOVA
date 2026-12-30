import { useState } from 'react';
import { QrCode, FileSpreadsheet, CalendarCheck } from 'lucide-react';

interface LoginScreenProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export function LoginScreen({ onSignIn, error }: LoginScreenProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          HadirQR
        </span>
        <button
          type="button"
          onClick={handleClick}
          disabled={signingIn}
          className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {signingIn ? 'Memproses...' : 'Masuk'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-10 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Absensi siswa lebih cepat dengan pemindai QR Code.
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
              Pindai kartu siswa langsung dari kamera HP, catat jam hadir dan status otomatis dengan konfirmasi suara beep, lalu ekspor rekap harian maupun bulanan ke Excel.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                onClick={handleClick}
                disabled={signingIn}
                className="min-h-[48px] px-6 py-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {signingIn ? 'Menghubungkan akun...' : 'Masuk dengan Google'}
              </button>
              <span className="text-xs text-slate-500">
                Data siswa &amp; riwayat tersimpan aman di akun Anda.
              </span>
            </div>

            {error && (
              <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                {error}
              </p>
            )}

            <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <QrCode className="w-5 h-5 text-teal-700 mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-900">Pemindai Kamera</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Scan QR/Barcode dengan status Hadir atau Terlambat otomatis.
                </p>
              </div>
              <div>
                <FileSpreadsheet className="w-5 h-5 text-teal-700 mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-900">Impor &amp; Kartu QR</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Unggah Excel/CSV data siswa dan cetak kartu QR siap pakai.
                </p>
              </div>
              <div>
                <CalendarCheck className="w-5 h-5 text-teal-700 mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-900">Rekap ke Excel</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Filter harian dan bulanan per kelas lalu unduh file .xlsx.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 relative">
              <img
                src="/src/assets/images/school_qr_checkin_1797685566547.jpg"
                alt="Kartu identitas siswa dengan QR Code di meja masuk kelas"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
