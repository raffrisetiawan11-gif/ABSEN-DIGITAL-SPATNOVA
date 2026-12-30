import { useMemo, useRef, useState, FormEvent, ChangeEvent } from 'react';
import {
  Plus,
  Upload,
  Download,
  QrCode,
  Pencil,
  Trash2,
  Search,
  Printer,
  X,
} from 'lucide-react';
import {
  extractUniqueClasses,
  Gender,
  LIMITS,
  PATTERNS,
  SAMPLE_STUDENTS,
  Student,
  StudentInput,
  TeacherSettings,
} from '../types/attendance';
import { downloadStudentTemplate, parseStudentsFile, ParsedImportResult } from '../lib/excel';
import { formatUserFacingError } from '../lib/firebase';
import { StudentQRModal } from './StudentQRModal';
import { BatchQRPrintView } from './BatchQRPrintView';

interface StudentsPageProps {
  students: Student[];
  settings: TeacherSettings;
  loading: boolean;
  onCreateStudent: (input: StudentInput) => Promise<void>;
  onUpdateStudent: (id: string, input: StudentInput) => Promise<void>;
  onDeleteStudent: (student: Student) => Promise<void>;
  onBatchImport: (inputs: StudentInput[]) => Promise<{ added: number; skipped: number }>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function StudentsPage({
  students,
  settings,
  loading,
  onCreateStudent,
  onUpdateStudent,
  onDeleteStudent,
  onBatchImport,
  onNotify,
}: StudentsPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [qrStudent, setQrStudent] = useState<Student | null>(null);
  const [batchPrintOpen, setBatchPrintOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ParsedImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Form state
  const [nis, setNis] = useState('');
  const [name, setName] = useState('');
  const [className, setClassName] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const classes = useMemo(() => extractUniqueClasses(students), [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (!q) return true;
      return (
        s.nis.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
      );
    });
  }, [students, classFilter, search]);

  const openAddForm = () => {
    setEditing(null);
    setNis('');
    setName('');
    setClassName(classFilter !== 'ALL' ? classFilter : '');
    setGender('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (student: Student) => {
    setEditing(student);
    setNis(student.nis);
    setName(student.name);
    setClassName(student.className);
    setGender(student.gender || '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanNis = nis.trim();
    const cleanName = name.trim();
    const cleanClass = className.trim();

    if (!cleanNis || !PATTERNS.NIS.test(cleanNis) || cleanNis.length > LIMITS.NIS_MAX) {
      setFormError('NIS hanya boleh berisi huruf, angka, titik, tanda hubung (-), atau garis bawah (_).');
      return;
    }
    if (!cleanName) {
      setFormError('Nama siswa wajib diisi.');
      return;
    }
    if (!cleanClass) {
      setFormError('Kelas wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: StudentInput = {
        nis: cleanNis,
        name: cleanName,
        className: cleanClass,
        ...(gender === 'L' || gender === 'P' ? { gender } : {}),
      };
      if (editing) {
        await onUpdateStudent(editing.id, payload);
        onNotify(`Data ${cleanName} diperbarui.`);
      } else {
        await onCreateStudent(payload);
        onNotify(`Siswa ${cleanName} berhasil ditambahkan.`);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(formatUserFacingError(err, 'Gagal menyimpan data siswa.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const result = await parseStudentsFile(file);
      setImportPreview(result);
    } catch (err) {
      onNotify(
        formatUserFacingError(err, 'Gagal membaca file Excel/CSV. Pastikan format file valid.'),
        'error',
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.valid.length === 0) return;
    setImporting(true);
    setImportError(null);
    try {
      const { added, skipped } = await onBatchImport(importPreview.valid);
      if (added === 0 && skipped > 0) {
        onNotify(`Semua ${skipped} siswa sudah terdaftar sebelumnya.`);
      } else {
        onNotify(
          skipped > 0
            ? `${added} siswa diimpor (${skipped} duplikat dilewati).`
            : `${added} siswa berhasil diimpor.`,
        );
      }
      setImportPreview(null);
    } catch (err) {
      const friendly = formatUserFacingError(err, 'Gagal mengimpor data siswa.');
      setImportError(friendly);
      onNotify(friendly, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleLoadSamples = async () => {
    setSeeding(true);
    try {
      const { added } = await onBatchImport(SAMPLE_STUDENTS);
      onNotify(`${added} data contoh siswa berhasil ditambahkan.`);
    } catch (err) {
      onNotify(formatUserFacingError(err, 'Gagal memuat contoh siswa.'), 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await onDeleteStudent(deleteTarget);
      onNotify(`Data ${deleteTarget.name} dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify(formatUserFacingError(err, 'Gagal menghapus data siswa.'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page header & actions */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Data Siswa
          </h1>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            {students.length} siswa terdaftar
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            {classes.length} kelas
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            QR otomatis dari NIS
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={downloadStudentTemplate}
            className="min-h-[42px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Template
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-slate-500" />
            Impor Excel/CSV
          </button>
          <button
            type="button"
            disabled={filteredStudents.length === 0}
            onClick={() => setBatchPrintOpen(true)}
            className="min-h-[42px] px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            Cetak QR
          </button>
          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[42px] px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Siswa
          </button>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIS, nama siswa, atau kelas..."
            className="w-full min-h-[42px] pl-10 pr-4 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          aria-label="Filter kelas"
          className="min-h-[42px] px-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 sm:w-44"
        >
          <option value="ALL">Semua Kelas</option>
          {classes.map((cls) => (
            <option key={cls} value={cls}>
              Kelas {cls}
            </option>
          ))}
        </select>
      </div>

      {/* Table / List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <QrCode className="w-10 h-10 text-slate-300 mx-auto" />
            <h2 className="mt-4 font-display text-base font-semibold text-slate-900">
              Belum ada data siswa
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
              Tambahkan siswa satu per satu, impor dari file Excel/CSV, atau muat 8 data contoh untuk langsung mencoba pemindai QR.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={openAddForm}
                className="min-h-[44px] px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                Tambah Siswa Pertama
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={handleLoadSamples}
                className="min-h-[44px] px-4 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {seeding ? 'Memuat...' : 'Muat Contoh Siswa'}
              </button>
            </div>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Tidak ada siswa yang cocok dengan pencarian atau filter kelas ini.
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-4 w-12">No</th>
                    <th className="py-3 px-4 w-40">NIS</th>
                    <th className="py-3 px-4">Nama Siswa</th>
                    <th className="py-3 px-4 w-28">Kelas</th>
                    <th className="py-3 px-4 w-20">JK</th>
                    <th className="py-3 px-4 w-52 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredStudents.map((student, index) => (
                    <tr key={student.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 text-slate-400 font-mono tabular-nums text-xs">
                        {index + 1}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-800">
                        {student.nis}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{student.name}</td>
                      <td className="py-3 px-4 text-slate-600">{student.className}</td>
                      <td className="py-3 px-4 text-slate-500">{student.gender || '-'}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setQrStudent(student)}
                            className="min-h-[34px] px-2.5 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Kartu QR
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(student)}
                            aria-label={`Ubah ${student.name}`}
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(student)}
                            aria-label={`Hapus ${student.name}`}
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile touch list */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredStudents.map((student) => (
                <div key={student.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{student.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                      {student.nis}
                      <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                      Kelas {student.className}
                      {student.gender ? ` · ${student.gender}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setQrStudent(student)}
                      aria-label={`Kartu QR ${student.name}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-teal-700 hover:bg-teal-50 rounded-lg cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(student)}
                      aria-label={`Ubah ${student.name}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(student)}
                      aria-label={`Hapus ${student.name}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editing ? 'Ubah Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup form"
                className="min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="mt-5 space-y-4">
              <div>
                <label htmlFor="nis" className="block text-sm font-medium text-slate-700 mb-1.5">
                  NIS (encoded pada QR Code)
                </label>
                <input
                  id="nis"
                  type="text"
                  maxLength={LIMITS.NIS_MAX}
                  value={nis}
                  onChange={(e) => setNis(e.target.value)}
                  placeholder="Contoh: 2026001"
                  className="w-full min-h-[44px] px-3.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label htmlFor="studentName" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  id="studentName"
                  type="text"
                  maxLength={LIMITS.NAME_MAX}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama lengkap siswa"
                  className="w-full min-h-[44px] px-3.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="className" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Kelas
                  </label>
                  <input
                    id="className"
                    type="text"
                    maxLength={LIMITS.CLASS_NAME_MAX}
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Contoh: 7A"
                    className="w-full min-h-[44px] px-3.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label htmlFor="gender" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Jenis Kelamin
                  </label>
                  <select
                    id="gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender | '')}
                    className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  >
                    <option value="">Opsional</option>
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>

              {formError && <p className="text-xs text-red-700">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Excel/CSV Preview Modal */}
      {importPreview && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl p-6 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Pratinjau Impor Siswa
              </h2>
              <button
                type="button"
                onClick={() => {
                  setImportPreview(null);
                  setImportError(null);
                }}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 overflow-y-auto flex-1 space-y-4">
              {importError && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 leading-relaxed">
                  {importError}
                </div>
              )}

              <p className="text-sm text-slate-600 tabular-nums">
                Ditemukan <strong className="text-slate-900">{importPreview.valid.length} baris valid</strong>
                {importPreview.errors.length > 0 && (
                  <>
                    {' '}dan <strong className="text-red-700">{importPreview.errors.length} baris bermasalah</strong>
                  </>
                )}
                .
              </p>

              {importPreview.errors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 space-y-1 max-h-28 overflow-y-auto">
                  {importPreview.errors.map((err, i) => (
                    <p key={i}>{err}</p>
                  ))}
                </div>
              )}

              {importPreview.valid.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 px-3">NIS</th>
                        <th className="py-2 px-3">Nama</th>
                        <th className="py-2 px-3">Kelas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importPreview.valid.slice(0, 8).map((row) => (
                        <tr key={row.nis}>
                          <td className="py-2 px-3 font-mono tabular-nums">{row.nis}</td>
                          <td className="py-2 px-3 text-slate-900">{row.name}</td>
                          <td className="py-2 px-3 text-slate-600">{row.className}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {importPreview.valid.length > 8 && (
                    <p className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border-t border-slate-100">
                      Dan {importPreview.valid.length - 8} siswa lainnya...
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportPreview(null);
                  setImportError(null);
                }}
                className="min-h-[44px] px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || importPreview.valid.length === 0}
                onClick={handleConfirmImport}
                className="min-h-[44px] px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {importing ? 'Mengimpor...' : `Impor ${importPreview.valid.length} Siswa`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">Hapus Data Siswa?</h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Siswa <strong>{deleteTarget.name}</strong> (NIS {deleteTarget.nis}) akan dihapus dari daftar. Riwayat absensi lama tetap tersimpan.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[42px] px-4 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single QR Card Modal */}
      {qrStudent && (
        <StudentQRModal
          student={qrStudent}
          schoolName={settings.schoolName}
          academicYear={settings.academicYear}
          onClose={() => setQrStudent(null)}
        />
      )}

      {/* Batch Printable QR Grid */}
      {batchPrintOpen && (
        <BatchQRPrintView
          students={filteredStudents}
          schoolName={settings.schoolName}
          academicYear={settings.academicYear}
          classLabel={classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`}
          onClose={() => setBatchPrintOpen(false)}
        />
      )}
    </div>
  );
}
