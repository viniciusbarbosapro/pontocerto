import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  limit,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { TimeEntry, WorkSettings } from '../types/work';
import { isValidDateKey, sanitizeNote, sanitizeSettings } from '../utils/timeCalc';

const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId
);

export const auth = getAuth(app);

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
  path: string | null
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

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function fetchUserEntries(uid: string): Promise<Record<string, TimeEntry>> {
  const colPath = `users/${uid}/entries`;
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(400)
    );
    const snapshot = await getDocs(q);
    const map: Record<string, TimeEntry> = {};
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const dateKey = typeof data.date === 'string' ? data.date : docSnap.id;
      if (!isValidDateKey(dateKey)) return;
      map[dateKey] = {
        date: dateKey,
        clockIn: typeof data.clockIn === 'string' ? data.clockIn : null,
        lunchStart: typeof data.lunchStart === 'string' ? data.lunchStart : null,
        lunchEnd: typeof data.lunchEnd === 'string' ? data.lunchEnd : null,
        clockOut: typeof data.clockOut === 'string' ? data.clockOut : null,
        note: typeof data.note === 'string' ? sanitizeNote(data.note) : '',
        updatedAtMs:
          data.updatedAt && typeof data.updatedAt.toMillis === 'function'
            ? data.updatedAt.toMillis()
            : Date.now(),
        pendingSync: false,
      };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function upsertRemoteEntry(uid: string, entry: TimeEntry): Promise<void> {
  if (!isValidDateKey(entry.date)) return;
  const docPath = `users/${uid}/entries/${entry.date}`;
  const ref = doc(db, 'users', uid, 'entries', entry.date);
  try {
    const existing = await getDoc(ref);
    const note = sanitizeNote(entry.note);
    if (existing.exists()) {
      await updateDoc(ref, {
        clockIn: entry.clockIn ?? null,
        lunchStart: entry.lunchStart ?? null,
        lunchEnd: entry.lunchEnd ?? null,
        clockOut: entry.clockOut ?? null,
        note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        date: entry.date,
        clockIn: entry.clockIn ?? null,
        lunchStart: entry.lunchStart ?? null,
        lunchEnd: entry.lunchEnd ?? null,
        clockOut: entry.clockOut ?? null,
        note,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteRemoteEntry(uid: string, dateKey: string): Promise<void> {
  if (!isValidDateKey(dateKey)) return;
  const docPath = `users/${uid}/entries/${dateKey}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'entries', dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchUserSettings(uid: string): Promise<WorkSettings | null> {
  const docPath = `users/${uid}/settings/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'profile'));
    if (!snap.exists()) return null;
    return sanitizeSettings(snap.data() as Partial<WorkSettings>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function upsertRemoteSettings(
  uid: string,
  settings: WorkSettings
): Promise<void> {
  const docPath = `users/${uid}/settings/profile`;
  const ref = doc(db, 'users', uid, 'settings', 'profile');
  const clean = sanitizeSettings(settings);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
