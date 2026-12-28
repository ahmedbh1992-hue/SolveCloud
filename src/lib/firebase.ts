import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

export const SUPER_ADMIN_EMAIL = 'ham.loumani@gmail.com';
export const SHARE_APP_URL = 'https://www.mediafire.com/folder/iwh5a978k2trt/SolveReels';
export const FREE_CLICKS_PER_POST = 25;
export const USD_PER_1000_VIEWS = 1.0;
export const USD_TO_MAD_RATE = 10.0;

const p1 = 'AIzaSyBoEXuCqrJV';
const p2 = '_6GSiDlPiNQweN7c_O-Kr-A';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || p1 + p2,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'solvereel.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'solvereel',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'solvereel.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1083480913984',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:1083480913984:web:d4f7f262d29a40ae3287a5',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-992BD23KTV',
};

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(app, {
      experimentalForceLongPolling: true,
      experimentalLongPollingOptions: { timeoutSeconds: 25 },
      ignoreUndefinedProperties: true,
    });
  } catch {
    return getFirestore(app);
  }
}

export const db = createFirestoreInstance();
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
  rethrow = false
): FirestoreErrorInfo {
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
  console.warn('Firestore operation notice:', errInfo.operationType, errInfo.path, errInfo.error);
  if (rethrow) {
    throw new Error(JSON.stringify(errInfo));
  }
  return errInfo;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  return !!email && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDoc(doc(db, 'test', 'connection'));
    return true;
  } catch {
    return false;
  }
}
