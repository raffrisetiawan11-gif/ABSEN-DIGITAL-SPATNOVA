import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AttendanceRecord,
  AttendanceSource,
  AttendanceStatus,
  DEFAULT_SETTINGS,
  getMonthKey,
  HomeroomTeacher,
  LIMITS,
  PATTERNS,
  sanitizeStudentId,
  Student,
  StudentInput,
  TeacherSettings,
} from '../types/attendance';

function settingsDocRef(uid: string) {
  return doc(db, 'teachers', uid, 'settings', 'config');
}

function studentsColPath(uid: string) {
  return `teachers/${uid}/students`;
}

function attendanceColPath(uid: string) {
  return `teachers/${uid}/attendance`;
}

function sanitizeHomeroomByClass(raw: unknown): Record<string, HomeroomTeacher> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, HomeroomTeacher> = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  for (const [key, val] of entries.slice(0, 100)) {
    const cleanKey = key.trim().slice(0, LIMITS.CLASS_NAME_MAX);
    if (!cleanKey || !val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    const name = String(obj.name ?? '').trim().slice(0, LIMITS.HOMEROOM_NAME_MAX);
    const nip = String(obj.nip ?? '').trim().slice(0, LIMITS.NIP_MAX);
    if (name || nip) {
      result[cleanKey] = { name, nip };
    }
  }
  return result;
}

export async function loadSettings(uid: string): Promise<TeacherSettings> {
  const path = `teachers/${uid}/settings/config`;
  try {
    const snap = await getDoc(settingsDocRef(uid));
    if (snap.exists()) {
      const data = snap.data() as TeacherSettings;
      return {
        schoolName: data.schoolName || DEFAULT_SETTINGS.schoolName,
        academicYear: data.academicYear || DEFAULT_SETTINGS.academicYear,
        lateThreshold: data.lateThreshold || DEFAULT_SETTINGS.lateThreshold,
        beepEnabled: typeof data.beepEnabled === 'boolean' ? data.beepEnabled : true,
        cityName: data.cityName || '',
        reportDate: typeof data.reportDate === 'string' && PATTERNS.DATE.test(data.reportDate) ? data.reportDate : '',
        principalName: data.principalName || '',
        principalNip: data.principalNip || '',
        homeroomName: data.homeroomName || '',
        homeroomNip: data.homeroomNip || '',
        homeroomByClass: sanitizeHomeroomByClass(data.homeroomByClass),
        ownerId: data.ownerId,
      };
    }
    return {
      ...DEFAULT_SETTINGS,
      ownerId: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSettings(
  uid: string,
  input: {
    schoolName: string;
    academicYear?: string;
    lateThreshold: string;
    beepEnabled: boolean;
    cityName?: string;
    reportDate?: string;
    principalName?: string;
    principalNip?: string;
    homeroomName?: string;
    homeroomNip?: string;
    homeroomByClass?: Record<string, HomeroomTeacher>;
  },
): Promise<TeacherSettings> {
  const path = `teachers/${uid}/settings/config`;
  const schoolName = input.schoolName.trim().slice(0, LIMITS.SCHOOL_NAME_MAX);
  const academicYear = (input.academicYear ?? '').trim().slice(0, LIMITS.ACADEMIC_YEAR_MAX);
  const cityName = (input.cityName ?? '').trim().slice(0, LIMITS.CITY_NAME_MAX);
  const rawReportDate = (input.reportDate ?? '').trim();
  const reportDate = PATTERNS.DATE.test(rawReportDate) ? rawReportDate : '';
  const principalName = (input.principalName ?? '').trim().slice(0, LIMITS.PRINCIPAL_NAME_MAX);
  const principalNip = (input.principalNip ?? '').trim().slice(0, LIMITS.NIP_MAX);
  const homeroomName = (input.homeroomName ?? '').trim().slice(0, LIMITS.HOMEROOM_NAME_MAX);
  const homeroomNip = (input.homeroomNip ?? '').trim().slice(0, LIMITS.NIP_MAX);
  const homeroomByClass = sanitizeHomeroomByClass(input.homeroomByClass);
  const lateThreshold = PATTERNS.TIME_HHMM.test(input.lateThreshold)
    ? input.lateThreshold
    : DEFAULT_SETTINGS.lateThreshold;

  if (!schoolName) {
    throw new Error('Nama sekolah wajib diisi.');
  }

  try {
    const ref = settingsDocRef(uid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        schoolName,
        academicYear,
        lateThreshold,
        beepEnabled: Boolean(input.beepEnabled),
        cityName,
        reportDate,
        principalName,
        principalNip,
        homeroomName,
        homeroomNip,
        homeroomByClass,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        schoolName,
        academicYear,
        lateThreshold,
        beepEnabled: Boolean(input.beepEnabled),
        cityName,
        reportDate,
        principalName,
        principalNip,
        homeroomName,
        homeroomNip,
        homeroomByClass,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      schoolName,
      academicYear,
      lateThreshold,
      beepEnabled: Boolean(input.beepEnabled),
      cityName,
      reportDate,
      principalName,
      principalNip,
      homeroomName,
      homeroomNip,
      homeroomByClass,
      ownerId: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchStudents(uid: string): Promise<Student[]> {
  const path = studentsColPath(uid);
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(1000),
    );
    const snap = await getDocs(q);
    const list: Student[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        nis: String(data.nis ?? ''),
        name: String(data.name ?? ''),
        className: String(data.className ?? ''),
        ...(data.gender === 'L' || data.gender === 'P' ? { gender: data.gender } : {}),
        ownerId: String(data.ownerId ?? uid),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
    return list.sort((a, b) => {
      const cls = a.className.localeCompare(b.className, 'id', { numeric: true });
      if (cls !== 0) return cls;
      return a.name.localeCompare(b.name, 'id');
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function validateStudentInput(input: StudentInput): {
  nis: string;
  name: string;
  className: string;
  gender?: 'L' | 'P';
} {
  const nis = input.nis.trim();
  const name = input.name.trim();
  const className = input.className.trim();

  if (!nis || nis.length > LIMITS.NIS_MAX || !PATTERNS.NIS.test(nis)) {
    throw new Error(`NIS tidak valid (maks. ${LIMITS.NIS_MAX} karakter, gunakan huruf/angka/./-/_).`);
  }
  if (!name || name.length > LIMITS.NAME_MAX) {
    throw new Error(`Nama siswa wajib diisi (maks. ${LIMITS.NAME_MAX} karakter).`);
  }
  if (!className || className.length > LIMITS.CLASS_NAME_MAX) {
    throw new Error(`Kelas wajib diisi (maks. ${LIMITS.CLASS_NAME_MAX} karakter).`);
  }
  return {
    nis,
    name,
    className,
    ...(input.gender === 'L' || input.gender === 'P' ? { gender: input.gender } : {}),
  };
}

export async function createStudent(uid: string, input: StudentInput): Promise<Student> {
  const clean = validateStudentInput(input);
  const studentId = sanitizeStudentId(clean.nis);
  const path = `${studentsColPath(uid)}/${studentId}`;
  try {
    const ref = doc(db, studentsColPath(uid), studentId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error(`Siswa dengan NIS "${clean.nis}" sudah terdaftar.`);
    }
    const payload: Record<string, unknown> = {
      nis: clean.nis,
      name: clean.name,
      className: clean.className,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (clean.gender) {
      payload.gender = clean.gender;
    }
    await setDoc(ref, payload);
    return {
      id: studentId,
      ...clean,
      ownerId: uid,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('sudah terdaftar')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudent(uid: string, studentId: string, input: StudentInput): Promise<Student> {
  const clean = validateStudentInput(input);
  const path = `${studentsColPath(uid)}/${studentId}`;
  try {
    const ref = doc(db, studentsColPath(uid), studentId);
    const payload: Record<string, unknown> = {
      nis: clean.nis,
      name: clean.name,
      className: clean.className,
      updatedAt: serverTimestamp(),
    };
    if (clean.gender) {
      payload.gender = clean.gender;
    }
    await updateDoc(ref, payload);
    return {
      id: studentId,
      ...clean,
      ownerId: uid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudent(uid: string, studentId: string): Promise<void> {
  const path = `${studentsColPath(uid)}/${studentId}`;
  try {
    await deleteDoc(doc(db, studentsColPath(uid), studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchImportStudents(
  uid: string,
  inputs: StudentInput[],
  existingIds: Set<string>,
): Promise<{ added: number; skipped: number }> {
  const path = studentsColPath(uid);
  const seen = new Set<string>(existingIds);

  // Sync authoritative existing IDs from Firestore so a duplicate across devices/tabs
  // never turns a batch create into an accidental overwrite (which violates createdAt immutability).
  try {
    const existingSnap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(1000)),
    );
    existingSnap.forEach((d) => seen.add(d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  const toCreate: Array<{ id: string; data: Record<string, unknown> }> = [];
  let skipped = 0;

  for (const raw of inputs) {
    const clean = validateStudentInput(raw);
    const studentId = sanitizeStudentId(clean.nis);
    if (seen.has(studentId)) {
      skipped++;
      continue;
    }
    seen.add(studentId);
    const data: Record<string, unknown> = {
      nis: clean.nis,
      name: clean.name,
      className: clean.className,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (clean.gender) {
      data.gender = clean.gender;
    }
    toCreate.push({ id: studentId, data });
  }

  if (toCreate.length === 0) {
    return { added: 0, skipped };
  }

  try {
    const chunkSize = 250;
    for (let i = 0; i < toCreate.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = toCreate.slice(i, i + chunkSize);
      for (const item of chunk) {
        batch.set(doc(db, path, item.id), item.data);
      }
      await batch.commit();
    }
    return { added: toCreate.length, skipped };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAttendanceByDate(uid: string, date: string): Promise<AttendanceRecord[]> {
  const path = attendanceColPath(uid);
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('date', '==', date),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          studentId: String(data.studentId ?? ''),
          nis: String(data.nis ?? ''),
          name: String(data.name ?? ''),
          className: String(data.className ?? ''),
          date: String(data.date ?? date),
          month: String(data.month ?? getMonthKey(date)),
          checkInTime: String(data.checkInTime ?? ''),
          ...(typeof data.checkOutTime === 'string' && data.checkOutTime
            ? { checkOutTime: data.checkOutTime }
            : {}),
          status: data.status as AttendanceStatus,
          ...(typeof data.note === 'string' && data.note ? { note: data.note } : {}),
          source: (data.source === 'manual' ? 'manual' : 'qr') as AttendanceSource,
          ownerId: String(data.ownerId ?? uid),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      })
      .sort((a, b) => {
        const aTime = a.checkOutTime || a.checkInTime || '00:00:00';
        const bTime = b.checkOutTime || b.checkInTime || '00:00:00';
        return bTime.localeCompare(aTime);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAttendanceByMonth(uid: string, month: string): Promise<AttendanceRecord[]> {
  const path = attendanceColPath(uid);
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('month', '==', month),
      limit(2000),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        studentId: String(data.studentId ?? ''),
        nis: String(data.nis ?? ''),
        name: String(data.name ?? ''),
        className: String(data.className ?? ''),
        date: String(data.date ?? ''),
        month: String(data.month ?? month),
        checkInTime: String(data.checkInTime ?? ''),
        ...(typeof data.checkOutTime === 'string' && data.checkOutTime
          ? { checkOutTime: data.checkOutTime }
          : {}),
        status: data.status as AttendanceStatus,
        ...(typeof data.note === 'string' && data.note ? { note: data.note } : {}),
        source: (data.source === 'manual' ? 'manual' : 'qr') as AttendanceSource,
        ownerId: String(data.ownerId ?? uid),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapDocToRecord(attendanceId: string, uid: string, d: Record<string, unknown>): AttendanceRecord {
  return {
    id: attendanceId,
    studentId: String(d.studentId ?? ''),
    nis: String(d.nis ?? ''),
    name: String(d.name ?? ''),
    className: String(d.className ?? ''),
    date: String(d.date ?? ''),
    month: String(d.month ?? ''),
    checkInTime: String(d.checkInTime ?? ''),
    ...(typeof d.checkOutTime === 'string' && d.checkOutTime ? { checkOutTime: d.checkOutTime } : {}),
    status: d.status as AttendanceStatus,
    ...(typeof d.note === 'string' && d.note ? { note: d.note } : {}),
    source: (d.source === 'manual' ? 'manual' : 'qr') as AttendanceSource,
    ownerId: uid,
  };
}

export async function recordAttendance(
  uid: string,
  params: {
    student: Student;
    date: string;
    checkInTime: string;
    checkOutTime?: string;
    status: AttendanceStatus;
    source: AttendanceSource;
    note?: string;
    allowOverwrite?: boolean;
  },
): Promise<{ record: AttendanceRecord; alreadyExists: boolean }> {
  const { student, date, checkInTime, checkOutTime, status, source, note, allowOverwrite = false } = params;
  const attendanceId = `${date}_${student.id}`;
  const path = `${attendanceColPath(uid)}/${attendanceId}`;
  const cleanNote = (note ?? '').trim().slice(0, LIMITS.NOTE_MAX);
  const cleanCheckIn = checkInTime.trim().slice(0, 8);
  const cleanCheckOut = (checkOutTime ?? '').trim().slice(0, 8);
  const month = getMonthKey(date);

  try {
    const ref = doc(db, attendanceColPath(uid), attendanceId);
    const existingSnap = await getDoc(ref);

    if (existingSnap.exists() && !allowOverwrite) {
      return {
        alreadyExists: true,
        record: mapDocToRecord(attendanceId, uid, existingSnap.data()),
      };
    }

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      const updatePayload: Record<string, unknown> = {
        nis: student.nis,
        name: student.name,
        className: student.className,
        checkInTime: cleanCheckIn,
        status,
        source,
        updatedAt: serverTimestamp(),
      };
      if (checkOutTime !== undefined) {
        updatePayload.checkOutTime = cleanCheckOut;
      }
      if (cleanNote || typeof existingData.note === 'string') {
        updatePayload.note = cleanNote;
      }
      await updateDoc(ref, updatePayload);
      const finalCheckOut =
        checkOutTime !== undefined
          ? cleanCheckOut
          : typeof existingData.checkOutTime === 'string'
            ? existingData.checkOutTime
            : '';
      return {
        alreadyExists: false,
        record: {
          id: attendanceId,
          studentId: student.id,
          nis: student.nis,
          name: student.name,
          className: student.className,
          date,
          month,
          checkInTime: cleanCheckIn,
          ...(finalCheckOut ? { checkOutTime: finalCheckOut } : {}),
          status,
          ...(cleanNote ? { note: cleanNote } : {}),
          source,
          ownerId: uid,
        },
      };
    }

    const createPayload: Record<string, unknown> = {
      studentId: student.id,
      nis: student.nis,
      name: student.name,
      className: student.className,
      date,
      month,
      checkInTime: cleanCheckIn,
      status,
      source,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanCheckOut) {
      createPayload.checkOutTime = cleanCheckOut;
    }
    if (cleanNote) {
      createPayload.note = cleanNote;
    }
    await setDoc(ref, createPayload);

    return {
      alreadyExists: false,
      record: {
        id: attendanceId,
        studentId: student.id,
        nis: student.nis,
        name: student.name,
        className: student.className,
        date,
        month,
        checkInTime: cleanCheckIn,
        ...(cleanCheckOut ? { checkOutTime: cleanCheckOut } : {}),
        status,
        ...(cleanNote ? { note: cleanNote } : {}),
        source,
        ownerId: uid,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordCheckOut(
  uid: string,
  params: {
    student: Student;
    date: string;
    checkOutTime: string;
  },
): Promise<{
  record: AttendanceRecord;
  alreadyCheckedOut: boolean;
  withoutCheckIn: boolean;
}> {
  const { student, date, checkOutTime } = params;
  const attendanceId = `${date}_${student.id}`;
  const path = `${attendanceColPath(uid)}/${attendanceId}`;
  const month = getMonthKey(date);

  try {
    const ref = doc(db, attendanceColPath(uid), attendanceId);
    const existingSnap = await getDoc(ref);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (typeof existingData.checkOutTime === 'string' && existingData.checkOutTime) {
        return {
          alreadyCheckedOut: true,
          withoutCheckIn: !existingData.checkInTime,
          record: mapDocToRecord(attendanceId, uid, existingData),
        };
      }
      await updateDoc(ref, {
        checkOutTime,
        updatedAt: serverTimestamp(),
      });
      return {
        alreadyCheckedOut: false,
        withoutCheckIn: !existingData.checkInTime,
        record: {
          ...mapDocToRecord(attendanceId, uid, existingData),
          checkOutTime,
        },
      };
    }

    // Student scanned pulang without scanning masuk first: still record check-out cleanly
    const note = 'Scan pulang tanpa scan masuk';
    await setDoc(ref, {
      studentId: student.id,
      nis: student.nis,
      name: student.name,
      className: student.className,
      date,
      month,
      checkInTime: '',
      checkOutTime,
      status: 'Hadir',
      note,
      source: 'qr',
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      alreadyCheckedOut: false,
      withoutCheckIn: true,
      record: {
        id: attendanceId,
        studentId: student.id,
        nis: student.nis,
        name: student.name,
        className: student.className,
        date,
        month,
        checkInTime: '',
        checkOutTime,
        status: 'Hadir',
        note,
        source: 'qr',
        ownerId: uid,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAttendanceRecord(uid: string, attendanceId: string): Promise<void> {
  const path = `${attendanceColPath(uid)}/${attendanceId}`;
  try {
    await deleteDoc(doc(db, attendanceColPath(uid), attendanceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
