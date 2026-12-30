/**
 * Security Rules Specification Verification Tests (Dirty Dozen)
 * Run against the Firestore emulator when testing rules locally.
 *
 * All 12 adversarial payloads listed in security_spec.md must resolve to PERMISSION_DENIED.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Cross-Tenant Student Read', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified Email Write', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow Field Injection (isAdmin: true)', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Identity Spoofing (ownerId mismatch)', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Client Timestamp Forgery', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'ID Poisoning Attack', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Orphaned Attendance Record (missing student)', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Invalid Status Enum (Bolos)', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Month/Date Mismatch', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Immutable Field Mutation (ownerId/createdAt/studentId)', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Value Poisoning on Update (oversized string/wrong type)', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Blanket List Scraping across teachers', expected: 'PERMISSION_DENIED' },
] as const;
