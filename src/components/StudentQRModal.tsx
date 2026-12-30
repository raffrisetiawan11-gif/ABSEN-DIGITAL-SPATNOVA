import { useEffect, useState } from 'react';
import { X, Download, Printer } from 'lucide-react';
import { Student } from '../types/attendance';
import { downloadStudentCardPng, generateQrDataUrl } from '../lib/qr';

interface StudentQRModalProps {
  student: Student;
  schoolName: string;
  academicYear?: string;
  onClose: () => void;
}

export function StudentQRModal({ student, schoolName, academicYear, onClose }: StudentQRModalProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let mounted = true;
    generateQrDataUrl(student.nis, 360)
      .then((url) => {
        if (mounted) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [student.nis]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadStudentCardPng(student, schoolName, academicYear);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 no-print">
          <h2 className="font-display text-base font-semibold text-slate-900">Kartu QR Siswa</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kartu QR"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="bg-teal-700 px-4 py-3.5 text-center">
              <p className="font-display text-sm font-bold text-white truncate">{schoolName}</p>
              <p className="text-[11px] text-teal-100 mt-0.5">
                Kartu Absensi Siswa{academicYear ? ` · ${academicYear}` : ''}
              </p>
            </div>
            <div className="p-5 flex flex-col items-center text-center">
              <div className="w-48 h-48 border border-slate-200 rounded-lg p-2 flex items-center justify-center bg-white">
                {qrUrl ? (
                  <img src={qrUrl} alt={`QR Code ${student.nis}`} className="w-full h-full object-contain" />
                ) : (
                  <div className="w-full h-full bg-slate-100 animate-pulse rounded" />
                )}
              </div>
              <p className="mt-4 font-display text-base font-bold text-slate-900 leading-snug">
                {student.name}
              </p>
              <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-teal-700">
                NIS {student.nis}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Kelas {student.className}
                {student.gender ? ` · ${student.gender === 'L' ? 'Laki-laki' : 'Perempuan'}` : ''}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 no-print">
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="min-h-[44px] px-3 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Mengunduh...' : 'Unduh PNG'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-3 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Cetak
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
