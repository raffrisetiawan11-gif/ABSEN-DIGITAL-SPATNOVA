import { useMemo, useState } from 'react';
import { Download, RefreshCw, Search, Printer } from 'lucide-react';
import {
  AttendanceRecord,
  extractUniqueClasses,
  formatIndonesianMonth,
  getDaysInMonth,
  ReportSignatures,
  statusShortCode,
  Student,
  TeacherSettings,
} from '../types/attendance';
import { exportMonthlyReportToExcel } from '../lib/excel';
import { ReportPrintPreview } from './ReportPrintPreview';

interface MonthlyReportPageProps {
  students: Student[];
  settings: TeacherSettings;
  month: string;
  records: AttendanceRecord[];
  loading: boolean;
  onMonthChange: (nextMonth: string) => void;
  onRefresh: () => void;
  onSaveSignatures: (signatures: ReportSignatures, classKey?: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function MonthlyReportPage({
  students,
  settings,
  month,
  records,
  loading,
  onMonthChange,
  onRefresh,
  onSaveSignatures,
  onNotify,
}: MonthlyReportPageProps) {
  const [classFilter, setClassFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const classes = useMemo(() => extractUniqueClasses(students), [students]);
  const days = useMemo(() => getDaysInMonth(month), [month]);

  const classStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (!q) return true;
      return s.nis.toLowerCase().includes(q) || s.name.toLowerCase().includes(q);
    });
  }, [students, classFilter, search]);

  const matrix = useMemo(() => {
    const byStudent = new Map<string, Map<number, AttendanceRecord>>();
    const activeDaySet = new Set<number>();

    for (const r of records) {
      if (r.month !== month) continue;
      const dayNum = Number(r.date.slice(8, 10));
      activeDaySet.add(dayNum);
      let m = byStudent.get(r.studentId);
      if (!m) {
        m = new Map<number, AttendanceRecord>();
        byStudent.set(r.studentId, m);
      }
      m.set(dayNum, r);
    }

    return classStudents.map((student) => {
      const dayMap = byStudent.get(student.id);
      let h = 0;
      let t = 0;
      let i = 0;
      let s = 0;
      let a = 0;
      const cells = days.map((d) => {
        const rec = dayMap?.get(d);
        if (rec) {
          if (rec.status === 'Hadir') h++;
          else if (rec.status === 'Terlambat') t++;
          else if (rec.status === 'Izin') i++;
          else if (rec.status === 'Sakit') s++;
          else if (rec.status === 'Alpha') a++;
          return { rec, code: statusShortCode(rec.status), autoAbsent: false };
        }
        if (activeDaySet.has(d)) {
          a++;
          return { rec: null, code: 'A', autoAbsent: true };
        }
        return { rec: null, code: '', autoAbsent: false };
      });
      const logged = h + t + i + s + a;
      const pct = logged > 0 ? Math.round(((h + t) / logged) * 100) : null;
      return { student, cells, h, t, i, s, a, pct };
    });
  }, [records, month, classStudents, days]);

  const totals = useMemo(() => {
    return matrix.reduce(
      (acc, row) => ({
        h: acc.h + row.h,
        t: acc.t + row.t,
        i: acc.i + row.i,
        s: acc.s + row.s,
        a: acc.a + row.a,
      }),
      { h: 0, t: 0, i: 0, s: 0, a: 0 },
    );
  }, [matrix]);

  const handleExport = () => {
    const exportList =
      classFilter === 'ALL' ? students : students.filter((s) => s.className === classFilter);
    if (exportList.length === 0) {
      onNotify('Tidak ada data siswa untuk diekspor.', 'error');
      return;
    }
    exportMonthlyReportToExcel({
      schoolName: settings.schoolName,
      month,
      classFilter,
      students: exportList,
      records,
    });
    onNotify('Rekap bulanan & jam pulang berhasil diekspor ke Excel.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Rekap Bulanan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatIndonesianMonth(month)}
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            {classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="min-h-[42px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            disabled={students.length === 0}
            className="min-h-[42px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            Pratinjau &amp; PDF
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={students.length === 0}
            className="min-h-[42px] px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* Filters & summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="month"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            aria-label="Pilih bulan"
            className="sm:col-span-3 min-h-[42px] px-3.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
          />
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter kelas"
            className="sm:col-span-3 min-h-[42px] px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
          >
            <option value="ALL">Semua Kelas</option>
            {classes.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls}
              </option>
            ))}
          </select>
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIS atau nama siswa..."
              className="w-full min-h-[42px] pl-10 pr-4 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
            <span>
              <strong className="text-emerald-700">H</strong> Hadir ({totals.h})
            </span>
            <span>
              <strong className="text-amber-700">T</strong> Terlambat ({totals.t})
            </span>
            <span>
              <strong className="text-sky-700">S</strong> Sakit ({totals.s})
            </span>
            <span>
              <strong className="text-sky-700">I</strong> Izin ({totals.i})
            </span>
            <span>
              <strong className="text-red-700">A</strong> Tidak Masuk ({totals.a})
            </span>
          </div>
          <span className="text-slate-400">
            File Excel memuat lembar matriks &amp; detail jam masuk/pulang
          </span>
        </div>
      </div>

      {/* Monthly Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : matrix.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-slate-500">
            Belum ada data siswa yang cocok untuk periode ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold">
                  <th className="sticky left-0 z-10 bg-slate-50 py-2.5 px-3 min-w-[180px] border-r border-slate-200">
                    Siswa
                  </th>
                  <th className="py-2.5 px-2 w-14 border-r border-slate-100">Kelas</th>
                  {days.map((d) => (
                    <th
                      key={d}
                      className="py-2.5 px-1 text-center font-mono tabular-nums min-w-[26px]"
                    >
                      {d}
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-center text-emerald-700 border-l border-slate-200 w-9">
                    H
                  </th>
                  <th className="py-2.5 px-2 text-center text-amber-700 w-9">T</th>
                  <th className="py-2.5 px-2 text-center text-sky-700 w-9">S</th>
                  <th className="py-2.5 px-2 text-center text-sky-700 w-9">I</th>
                  <th className="py-2.5 px-2 text-center text-red-700 w-9">A</th>
                  <th className="py-2.5 px-3 text-right w-16">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrix.map(({ student, cells, h, t, i, s, a, pct }) => (
                  <tr key={student.id} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-3 border-r border-slate-200">
                      <p className="font-medium text-slate-900 truncate max-w-[190px]">
                        {student.name}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {student.nis}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-slate-600 border-r border-slate-100 whitespace-nowrap">
                      {student.className}
                    </td>
                    {cells.map(({ rec, code, autoAbsent }, idx) => {
                      const color =
                        code === 'H'
                          ? 'text-emerald-700 font-semibold'
                          : code === 'T'
                            ? 'text-amber-700 font-semibold'
                            : code === 'I' || code === 'S'
                              ? 'text-sky-700 font-semibold'
                              : code === 'A'
                                ? 'text-red-700 font-semibold'
                                : 'text-slate-300';
                      const tooltip = rec
                        ? `${rec.date} · ${rec.status === 'Alpha' ? 'Tidak Masuk' : rec.status} · Masuk ${rec.checkInTime || '-'} · Pulang ${rec.checkOutTime || '-'}`
                        : autoAbsent
                          ? `${month}-${String(days[idx]).padStart(2, '0')} · Tidak Masuk (tidak scan)`
                          : undefined;
                      return (
                        <td
                          key={idx}
                          title={tooltip}
                          className={`py-2.5 px-1 text-center font-mono ${color}`}
                        >
                          {code || '·'}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums font-medium text-emerald-700 border-l border-slate-200">
                      {h}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums font-medium text-amber-700">
                      {t}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums font-medium text-sky-700">
                      {s}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums font-medium text-sky-700">
                      {i}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums font-medium text-red-700">
                      {a}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {pct === null ? '-' : `${pct}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewOpen && (
        <ReportPrintPreview
          mode="monthly"
          schoolName={settings.schoolName}
          academicYear={settings.academicYear}
          month={month}
          classFilter={classFilter}
          students={
            classFilter === 'ALL' ? students : students.filter((s) => s.className === classFilter)
          }
          records={records}
          settings={settings}
          onSaveSignatures={onSaveSignatures}
          onClose={() => setPreviewOpen(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
