# Security Specification — HadirQR

## 1. Data Invariants
1. **Workspace Isolation**: Every document lives under `/teachers/{teacherId}/...` where `teacherId` must equal `request.auth.uid` AND `request.auth.token.email_verified == true`. No cross-teacher read or write is permitted.
2. **Relational Consistency**: Every `AttendanceRecord` created must reference an existing `Student` document at `/teachers/{teacherId}/students/$(incoming().studentId)` belonging to the same teacher workspace.
3. **Deterministic Attendance IDs**: `attendanceId` must strictly match `^[a-zA-Z0-9_\-]+$` (in practice `YYYY-MM-DD_studentId`) and `month` must equal `date[0:7]`.
4. **Immutable Ownership & Creation Timestamps**: `ownerId` and `createdAt` can never be changed on update. `studentId`, `date`, and `month` on attendance records are immutable after creation.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.
6. **Strict Schema Keys & Size Bounds**: Every create validates `hasAll` and `hasOnly`, rejects shadow/ghost fields, and enforces string `.size()` bounds synchronized verbatim with `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Payloads
1. **Cross-Tenant Student Read**: Authenticated teacher B attempts `get /teachers/{teacherA}/students/2026001` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create /teachers/{uid}/students/2026001` -> `PERMISSION_DENIED`.
3. **Shadow/Ghost Field Injection**: Create student payload includes extra `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Identity Spoofing**: Create student payload sets `ownerId: "other-uid"` -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Create student payload sets `createdAt` to a client `Timestamp` instead of `request.time` -> `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: Create student with 200-char or special-char `studentId` (`../../evil`) -> `PERMISSION_DENIED`.
7. **Orphaned Attendance Record**: Create attendance referencing non-existent `studentId: "ghost_999"` -> `PERMISSION_DENIED`.
8. **Invalid Status Enum**: Create attendance with `status: "Bolos"` -> `PERMISSION_DENIED`.
9. **Month/Date Mismatch**: Create attendance with `date: "2026-12-19"` and `month: "2026-01"` -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Update attendance attempting to change `ownerId`, `createdAt`, or `studentId` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Update student setting `name` to a 500-char string or boolean -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Teacher B attempts `list /teachers/{teacherA}/attendance` -> `PERMISSION_DENIED`.
