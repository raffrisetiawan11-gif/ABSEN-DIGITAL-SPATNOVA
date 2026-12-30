import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
const firebaseConfig = {
  apiKey: 'AIzaSyDaTs2BXcPzH4wA8iBGhiDwzrb0beZeKTY',
  authDomain: 'absensi-digital-spatnova.firebaseapp.com',
  projectId: 'absensi-digital-spatnova',
  storageBucket: 'absensi-digital-spatnova.firebasestorage.app',
  messagingSenderId: '1003293545479',
  appId: '1:1003293545479:web:bef055298f4ce7780386a2',
};

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.toLowerCase().includes('quota exceeded');
}

export function getFirebaseProjectLinks(): { projectId: string; databaseId: string; upgradeUrl: string } {
  const projectId = firebaseConfig.projectId;
  const databaseId = '(default)';
  return {
    projectId,
    databaseId,
    upgradeUrl: `https://console.firebase.google.com/project/${projectId}/firestore/databases/-default-/data`,
  };
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const err = error as { code?: string; message?: string };
    // permission-denied means Firestore IS reachable and security rules are active
    if (err?.code === 'permission-denied') {
      return;
    }
    if (err?.code === 'not-found' || err?.message?.includes('does not exist')) {
      console.warn(
        `Database Firestore (default) belum dibuat pada proyek "${firebaseConfig.projectId}". Silakan aktifkan Firestore Database di Firebase Console.`,
      );
      return;
    }
    if (err?.code === 'unavailable' || err?.message?.includes('the client is offline')) {
      console.warn(
        `Tidak dapat terhubung ke Firestore proyek "${firebaseConfig.projectId}". Pastikan Firestore Database (default) sudah dibuat dan koneksi internet aktif.`,
      );
    }
  }
}

void testConnection();
