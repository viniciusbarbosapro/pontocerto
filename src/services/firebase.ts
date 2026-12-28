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
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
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

export interface RemoteSettingsSnapshot {
  settings: WorkSettings;
  updatedAtMs: number;
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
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
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirestoreErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('quota exceeded') || lower.includes('resource-exhausted')) {
    return 'Limite diário gratuito do banco de dados atingido. A cota reinicia à meia-noite (Horário do Pacífico).';
  }
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Sem permissão para salvar na nuvem. Verifique se entrou com uma conta Google verificada.';
  }
  if (lower.includes('unavailable') || lower.includes('offline')) {
    return 'Sem conexão estável com a nuvem agora. Os registros serão enviados assim que conectar.';
  }
  return 'Falha ao sincronizar com a nuvem. Os registros estão salvos neste dispositivo.';
}

function getFirestoreErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '');
  }
  return '';
}

function parseEntryDoc(uid: string, docId: string, data: DocumentData): TimeEntry | null {
  const dateKey = typeof data.date === 'string' ? data.date : docId;
  if (!isValidDateKey(dateKey)) return null;
  return {
    date: dateKey,
    clockIn: typeof data.clockIn === 'string' ? data.clockIn : null,
    lunchStart: typeof data.lunchStart === 'string' ? data.lunchStart : null,
    lunchEnd: typeof data.lunchEnd === 'string' ? data.lunchEnd : null,
    clockOut: typeof data.clockOut === 'string' ? data.clockOut : null,
    note: typeof data.note === 'string' ? sanitizeNote(data.note) : '',
    updatedAtMs:
      data.updatedAt && typeof data.updatedAt.toMillis === 'function'
        ? data.updatedAt.toMillis()
        : 0,
    pendingSync: false,
    syncedToUid: uid,
  };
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

export function subscribeUserEntries(
  uid: string,
  onData: (entries: Record<string, TimeEntry>, fromCache: boolean) => void,
  onError: (message: string) => void
): Unsubscribe {
  const colPath = `users/${uid}/entries`;
  const q = query(
    collection(db, colPath),
    where('ownerId', '==', uid),
    limit(400)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, TimeEntry> = {};
      snapshot.forEach((docSnap) => {
        const parsed = parseEntryDoc(uid, docSnap.id, docSnap.data());
        if (parsed) map[parsed.date] = parsed;
      });
      onData(map, snapshot.metadata.fromCache);
    },
    (error) => {
      const errInfo = buildFirestoreErrorInfo(error, OperationType.LIST, colPath);
      console.error('Firestore Subscription Error: ', JSON.stringify(errInfo));
      onError(formatFirestoreErrorMessage(error));
    }
  );
}

export function subscribeUserSettings(
  uid: string,
  onData: (snapshot: RemoteSettingsSnapshot | null, fromCache: boolean) => void,
  onError: (message: string) => void
): Unsubscribe {
  const docPath = `users/${uid}/settings/profile`;
  return onSnapshot(
    doc(db, 'users', uid, 'settings', 'profile'),
    (snap) => {
      if (!snap.exists()) {
        onData(null, snap.metadata.fromCache);
        return;
      }
      const data = snap.data();
      const updatedAtMs =
        data.updatedAt && typeof data.updatedAt.toMillis === 'function'
          ? data.updatedAt.toMillis()
          : 0;
      onData(
        {
          settings: sanitizeSettings(data as Partial<WorkSettings>),
          updatedAtMs,
        },
        snap.metadata.fromCache
      );
    },
    (error) => {
      const errInfo = buildFirestoreErrorInfo(error, OperationType.GET, docPath);
      console.error('Firestore Settings Subscription Error: ', JSON.stringify(errInfo));
      onError(formatFirestoreErrorMessage(error));
    }
  );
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
      const parsed = parseEntryDoc(uid, docSnap.id, docSnap.data());
      if (parsed) map[parsed.date] = parsed;
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function upsertRemoteEntry(
  uid: string,
  entry: TimeEntry,
  knownExists?: boolean
): Promise<void> {
  if (!isValidDateKey(entry.date)) return;
  const docPath = `users/${uid}/entries/${entry.date}`;
  const ref = doc(db, 'users', uid, 'entries', entry.date);
  const note = sanitizeNote(entry.note);

  const doUpdate = () =>
    updateDoc(ref, {
      clockIn: entry.clockIn ?? null,
      lunchStart: entry.lunchStart ?? null,
      lunchEnd: entry.lunchEnd ?? null,
      clockOut: entry.clockOut ?? null,
      note,
      updatedAt: serverTimestamp(),
    });

  const doCreate = () =>
    setDoc(ref, {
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

  try {
    if (knownExists === true) {
      try {
        await doUpdate();
      } catch (err) {
        if (getFirestoreErrorCode(err) === 'not-found') {
          await doCreate();
        } else {
          throw err;
        }
      }
      return;
    }

    const existing = await getDoc(ref);
    if (existing.exists()) {
      await doUpdate();
    } else {
      try {
        await doCreate();
      } catch (err) {
        // Concurrent create from another device or stale local cache:
        // firestore.rules rejects setDoc updates that replace createdAt.
        const code = getFirestoreErrorCode(err);
        if (code === 'permission-denied' || code === 'already-exists') {
          await doUpdate();
        } else {
          throw err;
        }
      }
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

export async function fetchUserSettings(uid: string): Promise<RemoteSettingsSnapshot | null> {
  const docPath = `users/${uid}/settings/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'profile'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      settings: sanitizeSettings(data as Partial<WorkSettings>),
      updatedAtMs:
        data.updatedAt && typeof data.updatedAt.toMillis === 'function'
          ? data.updatedAt.toMillis()
          : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function upsertRemoteSettings(
  uid: string,
  settings: WorkSettings,
  knownExists?: boolean
): Promise<void> {
  const docPath = `users/${uid}/settings/profile`;
  const ref = doc(db, 'users', uid, 'settings', 'profile');
  const clean = sanitizeSettings(settings);

  const doUpdate = () =>
    updateDoc(ref, {
      ...clean,
      updatedAt: serverTimestamp(),
    });

  const doCreate = () =>
    setDoc(ref, {
      ownerId: uid,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

  try {
    if (knownExists === true) {
      try {
        await doUpdate();
      } catch (err) {
        if (getFirestoreErrorCode(err) === 'not-found') {
          await doCreate();
        } else {
          throw err;
        }
      }
      return;
    }

    const existing = await getDoc(ref);
    if (existing.exists()) {
      await doUpdate();
    } else {
      try {
        await doCreate();
      } catch (err) {
        const code = getFirestoreErrorCode(err);
        if (code === 'permission-denied' || code === 'already-exists') {
          await doUpdate();
        } else {
          throw err;
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
