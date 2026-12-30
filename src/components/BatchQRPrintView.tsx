import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { Student } from '../types/attendance';
import { generateQrDataUrl } from '../lib/qr';

interface BatchQRPrintViewProps {
  students: Student[];
  schoolName: string;
  academicYear?: string;
  classLabel: string;
  onClose: () => void;
}

export function BatchQRPrintView({
  students,
  schoolName,
  academicYear,
  classLabel,
  onClose,
}: BatchQRPrintViewProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const generateAll = async () => {
      setLoading(true);
      const next: Record<string, string> = {};
      await Promise.all(
        students.map(async (student) => {
          try {
            next[student.id] = await generateQrDataUrl(student.nis, 240);
          } catch {
            // Skip failed item gracefully
          }
        }),
      );
      if (active) {
        setQrMap(next);
        setLoading(false);
      }
    };
    void generateAll();
    return () => {
      active = false;
    };
  }, [students]);

  return (
    <div className="fixed inset-0 z-50 bg-[#F7F8FA] overflow-y-auto print:static print:bg-white print:overflow-visible">
      <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 sm:px-8 h-16 flex items-center justify-between gap-4 no-print">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-slate-900 truncate">
            Cetak Kartu QR · {classLabel}
          </h2>
          <p className="text-xs text-slate-500">
            {students.length} kartu siswa siap dicetak (ukuran A4, 3 kolom)
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || students.length === 0}
            onClick={() => window.print()}
            className="min-h-[40px] px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Cetak Sekarang
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup tampilan cetak"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto p-6 sm:p-8 print:max-w-none print:p-0">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {students.slice(0, 6).map((s) => (
              <div key={s.id} className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 print-only-grid">
            {students.map((student) => (
              <div
                key={student.id}
                className="qr-card-print bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="bg-teal-700 px-3 py-2.5 text-center">
                  <p className="font-display text-xs font-bold text-white truncate">{schoolName}</p>
                  <p className="text-[10px] text-teal-100">
                    Kartu Absensi{academicYear ? ` · ${academicYear}` : ''}
                  </p>
                </div>
                <div className="p-4 flex flex-col items-center text-center">
                  <div className="w-36 h-36 border border-slate-200 rounded-lg p-1.5 bg-white flex items-center justify-center">
                    {qrMap[student.id] ? (
                      <img
                        src={qrMap[student.id]}
                        alt={`QR ${student.nis}`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-slate-400">QR</span>
                    )}
                  </div>
                  <p className="mt-3 font-display text-sm font-bold text-slate-900 leading-tight line-clamp-1">
                    {student.name}
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-xs font-semibold text-teal-700">
                    NIS {student.nis}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Kelas {student.className}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
