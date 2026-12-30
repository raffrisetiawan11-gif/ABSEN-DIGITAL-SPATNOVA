import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search, Trash2, Edit3, X, Printer } from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  extractUniqueClasses,
  formatIndonesianDate,
  getCurrentTimeString,
  LIMITS,
  ReportSignatures,
  statusColorClass,
  statusDisplayLabel,
  Student,
  TeacherSettings,
} from '../types/attendance';
import { exportDailyReportToExcel } from '../lib/excel';
import { ReportPrintPreview } from './ReportPrintPreview';

interface DailyReportPageProps {
  students: Student[];
  settings: TeacherSettings;
  date: string;
  records: AttendanceRecord[];
  loading: boolean;
  onDateChange: (nextDate: string) => void;
  onRefresh: () => void;
  onManualSave: (params: {
    student: Student;
    date: string;
    checkInTime: string;
    checkOutTime?: string;
    status: AttendanceStatus;
    note?: string;
  }) => Promise<void>;
  onDeleteRecord: (record: AttendanceRecord) => Promise<void>;
  onSaveSignatures: (signatures: ReportSignatures, classKey?: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type StatusFilter = 'ALL' | 'Hadir' | 'Terlambat' | 'Sakit' | 'Izin' | 'TIDAK_MASUK';

export function DailyReportPage({
  students,
  settings,
  date,
  records,
  loading,
  onDateChange,
  onRefresh,
  onManualSave,
  onDeleteRecord,
  onSaveSignatures,
  onNotify,
}: DailyReportPageProps) {
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  // Manual edit modal
  const [editTarget, setEditTarget] = useState<{
    student: Student;
    record?: AttendanceRecord;
  } | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('Hadir');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editNote, setEditNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatusFilter('ALL');
  }, [date]);

  const classes = useMemo(() => extractUniqueClasses(students), [students]);

  const recordsByStudentId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      map.set(r.studentId, r);
    }
    return map;
  }, [records]);

  const classStudents = useMemo(() => {
    if (classFilter === 'ALL') return students;
    return students.filter((s) => s.className === classFilter);
  }, [students, classFilter]);

  const summary = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let sakit = 0;
    let izin = 0;
    let tidakMasuk = 0;
    for (const s of classStudents) {
      const rec = recordsByStudentId.get(s.id);
      if (!rec || rec.status === 'Alpha') tidakMasuk++;
      else if (rec.status === 'Hadir') hadir++;
      else if (rec.status === 'Terlambat') terlambat++;
      else if (rec.status === 'Sakit') sakit++;
      else if (rec.status === 'Izin') izin++;
    }
    return { total: classStudents.length, hadir, terlambat, sakit, izin, tidakMasuk };
  }, [classStudents, recordsByStudentId]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classStudents
      .map((student) => ({ student, record: recordsByStudentId.get(student.id) }))
      .filter(({ student, record }) => {
        if (q) {
          const match =
            student.nis.toLowerCase().includes(q) ||
            student.name.toLowerCase().includes(q) ||
            student.className.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (statusFilter === 'ALL') return true;
        if (statusFilter === 'TIDAK_MASUK') return !record || record.status === 'Alpha';
        return record?.status === statusFilter;
      });
  }, [classStudents, recordsByStudentId, search, statusFilter]);

  const openEditor = (student: Student, record?: AttendanceRecord) => {
    setEditTarget({ student, record });
    setEditStatus(record?.status || 'Sakit');
    setEditCheckIn(record?.checkInTime || '');
    setEditCheckOut(record?.checkOutTime || '');
    setEditNote(record?.note || '');
  };

  const handleQuickStatus = async (student: Student, nextStatus: 'Sakit' | 'Izin') => {
    try {
      await onManualSave({
        student,
        date,
        checkInTime: '',
        checkOutTime: '',
        status: nextStatus,
        note: `Input manual ${nextStatus}`,
      });
      onNotify(`${student.name} ditandai ${nextStatus}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'error');
    }
  };

  const handleSaveManual = async () => {
    if (!editTarget) return;
    setSaving(true);
    try {
      const normalizedIn =
        editStatus === 'Sakit' || editStatus === 'Izin' || editStatus === 'Alpha'
          ? ''
          : editCheckIn
            ? editCheckIn.length === 5
              ? `${editCheckIn}:00`
              : editCheckIn
            : getCurrentTimeString();
      const normalizedOut =
        editStatus === 'Sakit' || editStatus === 'Izin' || editStatus === 'Alpha'
          ? ''
          : editCheckOut
            ? editCheckOut.length === 5
              ? `${editCheckOut}:00`
              : editCheckOut
            : '';

      await onManualSave({
        student: editTarget.student,
        date,
        checkInTime: normalizedIn,
        checkOutTime: normalizedOut,
        status: editStatus,
        note: editNote,
      });
      onNotify(`Status ${editTarget.student.name} disimpan (${statusDisplayLabel(editStatus)}).`);
      setEditTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    if (classStudents.length === 0) {
      onNotify('Tidak ada data siswa untuk diekspor.', 'error');
      return;
    }
    exportDailyReportToExcel({
      schoolName: settings.schoolName,
      date,
      classFilter,
      students: classStudents,
      recordsByStudentId,
    });
    onNotify('Rekap harian berhasil diekspor ke Excel.');
  };

  const showTimeInputs = editStatus === 'Hadir' || editStatus === 'Terlambat';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Rekap Harian
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatIndonesianDate(date)}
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
            disabled={classStudents.length === 0}
            className="min-h-[42px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            Pratinjau &amp; PDF
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={classStudents.length === 0}
            className="min-h-[42px] px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            type="date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            aria-label="Pilih tanggal"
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

        {/* Interactive status filter tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { key: 'ALL', label: `Semua (${summary.total})` },
                { key: 'Hadir', label: `Hadir (${summary.hadir})` },
                { key: 'Terlambat', label: `Terlambat (${summary.terlambat})` },
                { key: 'Sakit', label: `Sakit (${summary.sakit})` },
                { key: 'Izin', label: `Izin (${summary.izin})` },
                { key: 'TIDAK_MASUK', label: `Tidak Masuk (${summary.tidakMasuk})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Siswa yang tidak scan barcode otomatis tercatat <strong>Tidak Masuk</strong>. Gunakan tombol <strong>Sakit</strong> / <strong>Izin</strong> untuk input manual.
        </p>
      </div>

      {/* Attendance table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : classStudents.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-slate-500">
            Belum ada data siswa untuk ditampilkan. Tambahkan siswa di menu Data Siswa.
          </p>
        ) : filteredRows.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500">
            Tidak ada siswa yang sesuai dengan filter ini.
          </p>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4 w-32">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4 w-20">Kelas</th>
                    <th className="py-3 px-4 w-28">Jam Masuk</th>
                    <th className="py-3 px-4 w-28">Jam Pulang</th>
                    <th className="py-3 px-4 w-32">Status</th>
                    <th className="py-3 px-4 w-48 text-right">Aksi / Input Manual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRows.map(({ student, record }, index) => {
                    const displayStatus = record ? statusDisplayLabel(record.status) : 'Tidak Masuk';
                    const isUnscanned = !record || record.status === 'Alpha';
                    return (
                      <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-400">
                          {index + 1}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                          {student.nis}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{student.name}</p>
                          {record?.note && (
                            <p className="text-xs text-slate-500 truncate max-w-[240px]">
                              {record.note}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{student.className}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                          {record?.checkInTime || '-'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                          {record?.checkOutTime || '-'}
                        </td>
                        <td className={`py-3 px-4 font-semibold ${statusColorClass(record?.status || 'Tidak Masuk')}`}>
                          {displayStatus}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {isUnscanned && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleQuickStatus(student, 'Sakit')}
                                  className="min-h-[32px] px-2.5 text-xs font-medium text-sky-700 hover:bg-sky-50 border border-sky-200 rounded-md cursor-pointer"
                                >
                                  Sakit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleQuickStatus(student, 'Izin')}
                                  className="min-h-[32px] px-2.5 text-xs font-medium text-sky-700 hover:bg-sky-50 border border-sky-200 rounded-md cursor-pointer"
                                >
                                  Izin
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditor(student, record)}
                              aria-label={`Ubah status ${student.name}`}
                              className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-md cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {record && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteRecord(record);
                                  onNotify(`Catatan absensi ${student.name} dihapus.`);
                                }}
                                aria-label={`Hapus catatan ${student.name}`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRows.map(({ student, record }) => {
                const displayStatus = record ? statusDisplayLabel(record.status) : 'Tidak Masuk';
                return (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => openEditor(student, record)}
                    className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{student.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        {student.nis}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        Kelas {student.className}
                      </p>
                      {(record?.checkInTime || record?.checkOutTime) && (
                        <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                          Masuk {record.checkInTime || '-'}
                          <span className="mx-1.5 text-slate-300">·</span>
                          Pulang {record.checkOutTime || '-'}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`text-xs font-semibold ${statusColorClass(record?.status || 'Tidak Masuk')}`}>
                        {displayStatus}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">Ketuk untuk ubah</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Manual Attendance Edit Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
          <div className="w-full sm:max-w-sm bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Input / Ubah Kehadiran
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editTarget.student.name} · Kelas {editTarget.student.className}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">Pilih Status</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: 'Hadir', label: 'Hadir' },
                      { value: 'Terlambat', label: 'Terlambat' },
                      { value: 'Sakit', label: 'Sakit' },
                      { value: 'Izin', label: 'Izin' },
                      { value: 'Alpha', label: 'Tidak Masuk' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setEditStatus(item.value)}
                      className={`min-h-[40px] px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        editStatus === item.value
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {showTimeInputs && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="editCheckIn" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Jam Masuk
                    </label>
                    <input
                      id="editCheckIn"
                      type="time"
                      step="1"
                      value={editCheckIn}
                      onChange={(e) => setEditCheckIn(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="editCheckOut" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Jam Pulang
                    </label>
                    <input
                      id="editCheckOut"
                      type="time"
                      step="1"
                      value={editCheckOut}
                      onChange={(e) => setEditCheckOut(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="editNote" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Keterangan (opsional)
                </label>
                <input
                  id="editNote"
                  type="text"
                  maxLength={LIMITS.NOTE_MAX}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Contoh: Surat dokter, izin keluarga..."
                  className="w-full min-h-[42px] px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="min-h-[42px] px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveManual}
                  className="min-h-[42px] px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewOpen && (
        <ReportPrintPreview
          mode="daily"
          schoolName={settings.schoolName}
          academicYear={settings.academicYear}
          date={date}
          classFilter={classFilter}
          students={classStudents}
          recordsByStudentId={recordsByStudentId}
          settings={settings}
          onSaveSignatures={onSaveSignatures}
          onClose={() => setPreviewOpen(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
