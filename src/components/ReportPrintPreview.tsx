import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X, PenLine, Check } from 'lucide-react';
import {
  AttendanceRecord,
  formatIndonesianDate,
  formatIndonesianMonth,
  getDaysInMonth,
  getEffectiveReportDateText,
  getHomeroomForClass,
  LIMITS,
  ReportSignatures,
  statusDisplayLabel,
  statusShortCode,
  Student,
  TeacherSettings,
} from '../types/attendance';
import { downloadDailyReportPdf, downloadMonthlyReportPdf } from '../lib/pdf';
import { formatUserFacingError } from '../lib/firebase';

interface BaseProps {
  schoolName: string;
  academicYear?: string;
  classFilter: string;
  students: Student[];
  settings: TeacherSettings;
  onSaveSignatures: (signatures: ReportSignatures, classKey?: string) => Promise<void>;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type ReportPrintPreviewProps =
  | (BaseProps & {
      mode: 'daily';
      date: string;
      recordsByStudentId: Map<string, AttendanceRecord>;
    })
  | (BaseProps & {
      mode: 'monthly';
      month: string;
      records: AttendanceRecord[];
    });

export function ReportPrintPreview(props: ReportPrintPreviewProps) {
  const {
    schoolName,
    academicYear,
    classFilter,
    students,
    settings,
    onSaveSignatures,
    onClose,
    onNotify,
  } = props;

  const resolvedHomeroom = useMemo(
    () => getHomeroomForClass(settings, classFilter),
    [settings, classFilter],
  );

  const [cityName, setCityName] = useState(settings.cityName || '');
  const [reportDate, setReportDate] = useState(settings.reportDate || '');
  const [principalName, setPrincipalName] = useState(settings.principalName || '');
  const [principalNip, setPrincipalNip] = useState(settings.principalNip || '');
  const [homeroomName, setHomeroomName] = useState(resolvedHomeroom.name);
  const [homeroomNip, setHomeroomNip] = useState(resolvedHomeroom.nip);
  const [editorOpen, setEditorOpen] = useState(false);
  const [savingSig, setSavingSig] = useState(false);

  const signatures: ReportSignatures = useMemo(
    () => ({ cityName, reportDate, principalName, principalNip, homeroomName, homeroomNip }),
    [cityName, reportDate, principalName, principalNip, homeroomName, homeroomNip],
  );

  // Hide main #root behind the portal when printing so ONLY the report prints
  useEffect(() => {
    const rootEl = document.getElementById('root');
    rootEl?.classList.add('no-print');
    return () => {
      rootEl?.classList.remove('no-print');
    };
  }, []);

  const isMonthly = props.mode === 'monthly';
  const days = useMemo(
    () => (props.mode === 'monthly' ? getDaysInMonth(props.month) : []),
    [props.mode === 'monthly' ? props.month : ''],
  );

  const monthlyData = useMemo(() => {
    if (props.mode !== 'monthly') return null;
    const byStudent = new Map<string, Map<number, AttendanceRecord>>();
    const activeDaySet = new Set<number>();

    for (const r of props.records) {
      if (r.month !== props.month) continue;
      const dayNum = Number(r.date.slice(8, 10));
      activeDaySet.add(dayNum);
      let m = byStudent.get(r.studentId);
      if (!m) {
        m = new Map<number, AttendanceRecord>();
        byStudent.set(r.studentId, m);
      }
      m.set(dayNum, r);
    }

    const rows = students.map((student) => {
      const dayMap = byStudent.get(student.id);
      let h = 0;
      let t = 0;
      let s = 0;
      let i = 0;
      let a = 0;
      const cells = days.map((d) => {
        const rec = dayMap?.get(d);
        if (rec) {
          if (rec.status === 'Hadir') h++;
          else if (rec.status === 'Terlambat') t++;
          else if (rec.status === 'Sakit') s++;
          else if (rec.status === 'Izin') i++;
          else if (rec.status === 'Alpha') a++;
          return statusShortCode(rec.status);
        }
        if (activeDaySet.has(d)) {
          a++;
          return 'A';
        }
        return '';
      });
      const logged = h + t + s + i + a;
      const pct = logged > 0 ? `${Math.round(((h + t) / logged) * 100)}%` : '-';
      return { student, cells, h, t, s, i, a, pct };
    });

    return rows;
  }, [props, students, days]);

  const dailySummary = useMemo(() => {
    if (props.mode !== 'daily') return null;
    let h = 0;
    let t = 0;
    let s = 0;
    let i = 0;
    let a = 0;
    for (const student of students) {
      const rec = props.recordsByStudentId.get(student.id);
      if (!rec || rec.status === 'Alpha') a++;
      else if (rec.status === 'Hadir') h++;
      else if (rec.status === 'Terlambat') t++;
      else if (rec.status === 'Sakit') s++;
      else if (rec.status === 'Izin') i++;
    }
    return { h, t, s, i, a };
  }, [props, students]);

  const signatureDateText =
    props.mode === 'daily'
      ? getEffectiveReportDateText(reportDate, props.date)
      : getEffectiveReportDateText(reportDate);

  const cityDateLine = cityName.trim() ? `${cityName.trim()}, ${signatureDateText}` : signatureDateText;
  const classTitle = classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`;
  const homeroomLabel = classFilter === 'ALL' ? 'Wali Kelas' : `Wali Kelas ${classFilter}`;

  const handleSaveSig = async () => {
    setSavingSig(true);
    try {
      await onSaveSignatures(signatures, classFilter === 'ALL' ? undefined : classFilter);
      onNotify(
        classFilter === 'ALL'
          ? 'Data tanda tangan disimpan sebagai default.'
          : `Data tanda tangan & wali kelas ${classFilter} disimpan.`,
      );
      setEditorOpen(false);
    } catch (err) {
      onNotify(formatUserFacingError(err, 'Gagal menyimpan tanda tangan.'), 'error');
    } finally {
      setSavingSig(false);
    }
  };

  const handleDownloadPdf = () => {
    if (props.mode === 'daily') {
      downloadDailyReportPdf({
        schoolName,
        academicYear,
        date: props.date,
        classFilter,
        students,
        recordsByStudentId: props.recordsByStudentId,
        signatures,
      });
      onNotify('PDF rekap harian berhasil diunduh.');
    } else {
      downloadMonthlyReportPdf({
        schoolName,
        academicYear,
        month: props.month,
        classFilter,
        students,
        records: props.records,
        signatures,
      });
      onNotify('PDF rekap bulanan berhasil diunduh.');
    }
  };

  const overlay = (
    <div
      className={`fixed inset-0 z-50 bg-slate-100 overflow-y-auto print:static print:bg-white print:overflow-visible ${
        isMonthly ? 'print-landscape-page' : ''
      }`}
    >
      {/* Toolbar */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 no-print">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 truncate">
              Pratinjau Cetak · {isMonthly ? 'Rekap Bulanan' : 'Rekap Harian'}
            </h2>
            <p className="text-xs text-slate-500">
              {isMonthly ? formatIndonesianMonth(props.month) : formatIndonesianDate(props.date)}
              <span className="mx-1.5 text-slate-300">·</span>
              {classTitle}
              <span className="mx-1.5 text-slate-300">·</span>
              {isMonthly ? 'A4 Landscape' : 'A4 Portrait'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditorOpen((v) => !v)}
              className={`min-h-[38px] px-3 text-xs font-medium rounded-lg border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                editorOpen
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              Tanda Tangan
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="min-h-[38px] px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[38px] px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau cetak"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Inline Signature Editor */}
        {editorOpen && (
          <div className="max-w-6xl mx-auto mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            <input
              type="text"
              maxLength={LIMITS.CITY_NAME_MAX}
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              placeholder="Kota (cth: Bandung)"
              className="min-h-[38px] px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <input
              type="date"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              title="Tanggal tanda tangan (kosongkan untuk otomatis)"
              aria-label="Tanggal tanda tangan rekap"
              className="min-h-[38px] px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <input
              type="text"
              maxLength={LIMITS.PRINCIPAL_NAME_MAX}
              value={principalName}
              onChange={(e) => setPrincipalName(e.target.value)}
              placeholder="Nama Kepala Sekolah"
              className="min-h-[38px] px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <input
              type="text"
              maxLength={LIMITS.NIP_MAX}
              value={principalNip}
              onChange={(e) => setPrincipalNip(e.target.value)}
              placeholder="NIP Kepala Sekolah"
              className="min-h-[38px] px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <input
              type="text"
              maxLength={LIMITS.HOMEROOM_NAME_MAX}
              value={homeroomName}
              onChange={(e) => setHomeroomName(e.target.value)}
              placeholder={classFilter === 'ALL' ? 'Nama Wali Kelas' : `Wali Kelas ${classFilter}`}
              className="min-h-[38px] px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <input
              type="text"
              maxLength={LIMITS.NIP_MAX}
              value={homeroomNip}
              onChange={(e) => setHomeroomNip(e.target.value)}
              placeholder="NIP Wali Kelas"
              className="min-h-[38px] px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-700"
            />
            <button
              type="button"
              disabled={savingSig}
              onClick={handleSaveSig}
              className="min-h-[38px] px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {savingSig ? 'Menyimpan...' : 'Simpan Default'}
            </button>
          </div>
        )}
      </div>

      {/* Printable Sheet Preview */}
      <div className="p-4 sm:p-8 print:p-0 overflow-x-auto">
        <div
          className={`print-report-sheet bg-white border border-slate-200 shadow-sm mx-auto rounded-lg print:rounded-none ${
            isMonthly ? 'min-w-[980px] max-w-[1120px] p-6 sm:p-8' : 'max-w-[800px] p-6 sm:p-10'
          }`}
        >
          {/* Letterhead / Kop Sekolah */}
          <div className="text-center pb-3 border-b-2 border-teal-700">
            <h1 className="font-display text-lg font-bold text-slate-900 uppercase tracking-wide">
              {schoolName}
            </h1>
            <p className="text-sm font-semibold text-slate-800 mt-0.5">
              {isMonthly ? 'REKAPITULASI ABSENSI BULANAN SISWA' : 'REKAPITULASI ABSENSI HARIAN SISWA'}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {isMonthly
                ? `Periode: ${formatIndonesianMonth(props.month)}`
                : `Tanggal: ${formatIndonesianDate(props.date)}`}
              <span className="mx-2 text-slate-400">|</span>
              {classTitle}
              {academicYear && (
                <>
                  <span className="mx-2 text-slate-400">|</span>
                  Tahun Ajaran: {academicYear}
                </>
              )}
            </p>
          </div>

          {/* Report Table */}
          {props.mode === 'daily' ? (
            <div className="mt-5">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-teal-700 text-white">
                    <th className="border border-slate-300 py-2 px-2 w-10 text-center">No</th>
                    <th className="border border-slate-300 py-2 px-2 w-28 text-center">NIS</th>
                    <th className="border border-slate-300 py-2 px-2.5 text-left">Nama Siswa</th>
                    <th className="border border-slate-300 py-2 px-2 w-16 text-center">Kelas</th>
                    <th className="border border-slate-300 py-2 px-2 w-24 text-center">Jam Masuk</th>
                    <th className="border border-slate-300 py-2 px-2 w-24 text-center">Jam Pulang</th>
                    <th className="border border-slate-300 py-2 px-2 w-28 text-center">Status</th>
                    <th className="border border-slate-300 py-2 px-2.5 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student, idx) => {
                    const rec = props.recordsByStudentId.get(student.id);
                    const statusLabel = rec ? statusDisplayLabel(rec.status) : 'Tidak Masuk';
                    return (
                      <tr key={student.id} className="even:bg-slate-50/60">
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-mono tabular-nums">
                          {student.nis}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2.5 font-medium text-slate-900">
                          {student.name}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center">
                          {student.className}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-mono tabular-nums">
                          {rec?.checkInTime || '-'}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-mono tabular-nums">
                          {rec?.checkOutTime || '-'}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2 text-center font-medium">
                          {statusLabel}
                        </td>
                        <td className="border border-slate-300 py-1.5 px-2.5 text-slate-600">
                          {rec?.note || ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {dailySummary && (
                <p className="mt-3 text-[11px] text-slate-600 tabular-nums">
                  Ringkasan: Total {students.length} siswa
                  <span className="mx-2">·</span>Hadir: {dailySummary.h}
                  <span className="mx-2">·</span>Terlambat: {dailySummary.t}
                  <span className="mx-2">·</span>Sakit: {dailySummary.s}
                  <span className="mx-2">·</span>Izin: {dailySummary.i}
                  <span className="mx-2">·</span>Tidak Masuk: {dailySummary.a}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4">
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-teal-700 text-white">
                    <th className="border border-slate-300 py-1.5 px-1 w-7 text-center">No</th>
                    <th className="border border-slate-300 py-1.5 px-1.5 w-20 text-center">NIS</th>
                    <th className="border border-slate-300 py-1.5 px-2 text-left min-w-[140px]">Nama Siswa</th>
                    <th className="border border-slate-300 py-1.5 px-1 w-10 text-center">Kls</th>
                    {days.map((d) => (
                      <th key={d} className="border border-slate-300 py-1 px-0.5 text-center font-mono w-[20px]">
                        {d}
                      </th>
                    ))}
                    <th className="border border-slate-300 py-1 px-1 w-7 text-center">H</th>
                    <th className="border border-slate-300 py-1 px-1 w-7 text-center">T</th>
                    <th className="border border-slate-300 py-1 px-1 w-7 text-center">S</th>
                    <th className="border border-slate-300 py-1 px-1 w-7 text-center">I</th>
                    <th className="border border-slate-300 py-1 px-1 w-7 text-center">A</th>
                    <th className="border border-slate-300 py-1 px-1 w-11 text-center">%</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyData?.map(({ student, cells, h, t, s, i, a, pct }, idx) => (
                    <tr key={student.id} className="even:bg-slate-50/60">
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono">{idx + 1}</td>
                      <td className="border border-slate-300 py-1 px-1.5 text-center font-mono">{student.nis}</td>
                      <td className="border border-slate-300 py-1 px-2 font-medium text-slate-900 truncate max-w-[160px]">
                        {student.name}
                      </td>
                      <td className="border border-slate-300 py-1 px-1 text-center">{student.className}</td>
                      {cells.map((code, cIdx) => (
                        <td
                          key={cIdx}
                          className={`border border-slate-300 py-1 px-0.5 text-center font-mono font-semibold ${
                            code === 'H'
                              ? 'text-emerald-800'
                              : code === 'T'
                                ? 'text-amber-800'
                                : code === 'S' || code === 'I'
                                  ? 'text-sky-800'
                                  : code === 'A'
                                    ? 'text-red-700'
                                    : ''
                          }`}
                        >
                          {code}
                        </td>
                      ))}
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono">{h}</td>
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono">{t}</td>
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono">{s}</td>
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono">{i}</td>
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono">{a}</td>
                      <td className="border border-slate-300 py-1 px-1 text-center font-mono font-semibold">
                        {pct}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2.5 text-[10px] text-slate-600">
                Keterangan: <strong>H</strong> = Hadir · <strong>T</strong> = Terlambat · <strong>S</strong> = Sakit · <strong>I</strong> = Izin · <strong>A</strong> = Tidak Masuk (otomatis jika tidak scan pada hari aktif)
              </p>
            </div>
          )}

          {/* Official Signature Block */}
          <div className="mt-10 grid grid-cols-2 gap-8 text-xs text-slate-800 break-inside-avoid">
            <div className="text-center">
              <p>Mengetahui,</p>
              <p>Kepala Sekolah</p>
              <div className="h-16" />
              <p className="font-bold underline underline-offset-2">
                {principalName.trim() || '(........................................)'}
              </p>
              <p className="mt-0.5 text-[11px] font-mono text-slate-600">
                NIP. {principalNip.trim() || '-'}
              </p>
            </div>

            <div className="text-center">
              <p>{cityDateLine}</p>
              <p>{homeroomLabel}</p>
              <div className="h-16" />
              <p className="font-bold underline underline-offset-2">
                {homeroomName.trim() || '(........................................)'}
              </p>
              <p className="mt-0.5 text-[11px] font-mono text-slate-600">
                NIP. {homeroomNip.trim() || '-'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
