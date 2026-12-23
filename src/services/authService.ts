import { doc, setDoc } from 'firebase/firestore';
import type { Language, UserProfile } from '../types';
import { db } from '../lib/firebase';
import { detectDevice } from '../lib/device';
import {
  OWNER_EMAIL,
  OWNER_UID,
  OWNER_USERNAME,
  isOwnerUser,
  isPrimaryOwnerIdentity,
  normalizeUserRole,
} from '../lib/roles';

const USERS_STORAGE_KEY = 'solvereels_auth_users_v1';
const SESSION_STORAGE_KEY = 'solvereels_auth_session_v1';

interface StoredAuthUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

interface StoredSession {
  uid: string;
  username: string;
  signedInAt: number;
}

export type AuthErrorCode =
  | 'INVALID_USERNAME'
  | 'INVALID_PASSWORD'
  | 'INVALID_DISPLAY_NAME'
  | 'USERNAME_TAKEN'
  | 'USER_NOT_FOUND'
  | 'WRONG_PASSWORD'
  | 'USER_BANNED'
  | 'STORAGE_ERROR';

export interface AuthResult {
  ok: boolean;
  user?: UserProfile;
  errorCode?: AuthErrorCode;
  error?: string;
}

type AuthListener = (user: UserProfile | null) => void;
const listeners = new Set<AuthListener>();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateRandomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hashPasswordSha256(password: string, saltHex: string): Promise<string> {
  const payload = `${saltHex}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }
  throw new Error('Web Crypto API unavailable');
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

export function isValidUsername(raw: string): boolean {
  const clean = normalizeUsername(raw);
  return clean.length >= 3 && clean.length <= 24;
}

function stripSecrets(stored: StoredAuthUser): UserProfile {
  const { passwordHash: _hash, passwordSalt: _salt, ...safe } = stored;
  return normalizeUserRole(safe);
}

function readUsers(): StoredAuthUser[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAuthUser[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: StoredAuthUser[]): boolean {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    return true;
  } catch {
    return false;
  }
}

function readSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    return parsed && typeof parsed.uid === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Storage unavailable
  }
}

function emitAuth(user: UserProfile | null): void {
  listeners.forEach((cb) => cb(user));
}

export function isUsernameAvailable(rawUsername: string, excludeUid?: string): boolean {
  const normalized = normalizeUsername(rawUsername);
  if (normalized.length < 3) return false;
  const users = readUsers();
  return !users.some((u) => u.username.toLowerCase() === normalized && u.uid !== excludeUid);
}

export function getCurrentSessionUser(): UserProfile | null {
  const session = readSession();
  if (!session) return null;
  const users = readUsers();
  const matched = users.find((u) => u.uid === session.uid);
  if (!matched) {
    writeSession(null);
    return null;
  }
  return stripSecrets(matched);
}

export function subscribeAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === SESSION_STORAGE_KEY || e.key === USERS_STORAGE_KEY) {
      listener(getCurrentSessionUser());
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export async function registerUser(params: {
  username: string;
  password: string;
  displayName: string;
  lang: Language;
}): Promise<AuthResult> {
  const { lang } = params;
  const trimmedRaw = params.username.trim().replace(/^@+/, '');
  const username = normalizeUsername(trimmedRaw);
  const displayName = params.displayName.trim().slice(0, 50);
  const password = params.password;

  if (!displayName || displayName.length < 2) {
    return {
      ok: false,
      errorCode: 'INVALID_DISPLAY_NAME',
      error:
        lang === 'ar'
          ? 'يرجى إدخال اسم العرض (حرفان على الأقل).'
          : 'Please enter a display name (at least 2 characters).',
    };
  }

  if (username.length < 3 || username !== trimmedRaw.toLowerCase()) {
    return {
      ok: false,
      errorCode: 'INVALID_USERNAME',
      error:
        lang === 'ar'
          ? 'اسم المستخدم يجب أن يكون 3 إلى 24 حرفاً إنجليزياً أو رقماً أو شرطة سفلية (_) بدون مسافات.'
          : 'Username must be 3–24 characters using letters, numbers, or underscores only.',
    };
  }

  if (!password || password.length < 6) {
    return {
      ok: false,
      errorCode: 'INVALID_PASSWORD',
      error:
        lang === 'ar'
          ? 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.'
          : 'Password must be at least 6 characters.',
    };
  }

  if (username === OWNER_USERNAME) {
    return {
      ok: false,
      errorCode: 'USERNAME_TAKEN',
      error:
        lang === 'ar'
          ? 'اسم المستخدم محجوز للنظام، يرجى اختيار اسم آخر.'
          : 'This username is reserved. Please choose another.',
    };
  }

  const users = readUsers();
  if (users.some((u) => u.username.toLowerCase() === username)) {
    return {
      ok: false,
      errorCode: 'USERNAME_TAKEN',
      error:
        lang === 'ar'
          ? 'اسم المستخدم مستخدم بالفعل، يرجى اختيار اسم آخر.'
          : 'This username is already taken. Please choose another.',
    };
  }

  let passwordSalt = '';
  let passwordHash = '';
  try {
    passwordSalt = generateRandomHex(16);
    passwordHash = await hashPasswordSha256(password, passwordSalt);
  } catch {
    return {
      ok: false,
      errorCode: 'STORAGE_ERROR',
      error:
        lang === 'ar'
          ? 'المتصفح لا يدعم التشفير الآمن لكلمة المرور.'
          : 'Your browser does not support Web Crypto password hashing.',
    };
  }

  const now = Date.now();
  const deviceInfo = detectDevice(lang);
  const uid = `u_${generateRandomHex(8)}`;
  const newUser: StoredAuthUser = {
    uid,
    email: '',
    displayName,
    username,
    photoURL: '',
    bio: '',
    role: 'user',
    followersCount: 0,
    followingIds: [],
    savedReelIds: [],
    extraClickCredits: 0,
    totalWithdrawnUsd: 0,
    deviceInfo,
    lastLoginAt: now,
    createdAt: now,
    passwordSalt,
    passwordHash,
  };

  if (!writeUsers([newUser, ...users])) {
    return {
      ok: false,
      errorCode: 'STORAGE_ERROR',
      error:
        lang === 'ar'
          ? 'تعذر حفظ الحساب في تخزين المتصفح.'
          : 'Could not save account to browser storage.',
    };
  }

  writeSession({ uid, username, signedInAt: now });
  const safeUser = stripSecrets(newUser);
  // Best-effort sync to Firestore users/{uid} so Admin panel can manage users
  setDoc(doc(db, 'users', uid), safeUser, { merge: true }).catch(() => {});
  emitAuth(safeUser);
  return { ok: true, user: safeUser };
}

export async function loginUser(params: {
  username: string;
  password: string;
  lang: Language;
}): Promise<AuthResult> {
  const { lang } = params;
  const username = normalizeUsername(params.username);
  const password = params.password;

  if (!username || username.length < 3) {
    return {
      ok: false,
      errorCode: 'INVALID_USERNAME',
      error:
        lang === 'ar'
          ? 'يرجى إدخال اسم مستخدم صحيح.'
          : 'Please enter a valid username.',
    };
  }

  if (!password) {
    return {
      ok: false,
      errorCode: 'INVALID_PASSWORD',
      error:
        lang === 'ar'
          ? 'يرجى إدخال كلمة المرور.'
          : 'Please enter your password.',
    };
  }

  const users = readUsers();

  // Dedicated Owner / Super Admin login: Admin1 (case-insensitive) / 271292
  if (username === OWNER_USERNAME && password === '271292') {
    const now = Date.now();
    const deviceInfo = detectDevice(lang);
    const existingIdx = users.findIndex(
      (u) =>
        u.uid === OWNER_UID ||
        u.username.toLowerCase() === OWNER_USERNAME ||
        u.email?.toLowerCase() === OWNER_EMAIL
    );
    const salt = existingIdx >= 0 ? users[existingIdx].passwordSalt : generateRandomHex(16);
    let hash = existingIdx >= 0 ? users[existingIdx].passwordHash : '';
    try {
      hash = await hashPasswordSha256(password, salt);
    } catch {
      hash = 'admin_session';
    }

    const existing = existingIdx >= 0 ? users[existingIdx] : undefined;
    const ownerUser: StoredAuthUser = {
      uid: OWNER_UID,
      email: existing?.email || 'Admin1@darreels.app',
      displayName: existing?.displayName || 'Admin1',
      username: 'Admin1',
      photoURL: existing?.photoURL || '',
      bio: existing?.bio || '',
      role: 'owner',
      isSuperAdmin: true,
      isVerified: true,
      isBanned: false,
      followersCount: existing?.followersCount || 0,
      followingIds: existing?.followingIds || [],
      savedReelIds: existing?.savedReelIds || [],
      extraClickCredits: existing?.extraClickCredits || 0,
      totalWithdrawnUsd: existing?.totalWithdrawnUsd || 0,
      deviceInfo,
      lastLoginAt: now,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      passwordSalt: salt,
      passwordHash: hash,
    };

    if (existingIdx >= 0) {
      users[existingIdx] = ownerUser;
      writeUsers(users);
    } else {
      writeUsers([ownerUser, ...users]);
    }

    writeSession({ uid: ownerUser.uid, username: ownerUser.username, signedInAt: now });
    const safeOwner = stripSecrets(ownerUser);

    // Best-effort sync of protected Owner status to Firestore users/{uid}
    setDoc(
      doc(db, 'users', safeOwner.uid),
      {
        ...safeOwner,
        email: safeOwner.email || 'Admin1@darreels.app',
        username: 'Admin1',
        role: 'owner',
        isSuperAdmin: true,
        isVerified: true,
        isBanned: false,
        lastLoginAt: now,
      },
      { merge: true }
    ).catch(() => {});

    emitAuth(safeOwner);
    return { ok: true, user: safeOwner };
  }

  const idx = users.findIndex((u) => u.username.toLowerCase() === username);
  if (idx === -1) {
    return {
      ok: false,
      errorCode: 'USER_NOT_FOUND',
      error:
        lang === 'ar'
          ? 'اسم المستخدم غير موجود. يمكنك إنشاء حساب جديد.'
          : 'Username not found. Please create a new account.',
    };
  }

  const matched = users[idx];
  if (matched.isBanned && !isPrimaryOwnerIdentity(matched)) {
    return {
      ok: false,
      errorCode: 'USER_BANNED',
      error:
        lang === 'ar'
          ? 'تم حظر هذا الحساب من قبل الإدارة.'
          : 'This account has been banned by an administrator.',
    };
  }

  let candidateHash = '';
  try {
    candidateHash = await hashPasswordSha256(password, matched.passwordSalt);
  } catch {
    return {
      ok: false,
      errorCode: 'STORAGE_ERROR',
      error:
        lang === 'ar'
          ? 'تعذر التحقق من كلمة المرور.'
          : 'Could not verify password.',
    };
  }

  if (!timingSafeEqualHex(candidateHash, matched.passwordHash)) {
    return {
      ok: false,
      errorCode: 'WRONG_PASSWORD',
      error:
        lang === 'ar'
          ? 'كلمة المرور غير صحيحة.'
          : 'Incorrect password.',
    };
  }

  const now = Date.now();
  const updated: StoredAuthUser = {
    ...matched,
    deviceInfo: detectDevice(lang),
    lastLoginAt: now,
  };
  users[idx] = updated;
  writeUsers(users);
  writeSession({ uid: updated.uid, username: updated.username, signedInAt: now });

  const safeUser = stripSecrets(updated);
  setDoc(doc(db, 'users', safeUser.uid), { ...safeUser, lastLoginAt: now }, { merge: true }).catch(
    () => {}
  );
  emitAuth(safeUser);
  return { ok: true, user: safeUser };
}

export function logoutUser(): void {
  writeSession(null);
  emitAuth(null);
}

export function updateStoredUserProfile(
  uid: string,
  updates: Partial<UserProfile>,
  lang: Language = 'ar'
): { ok: boolean; user?: UserProfile; error?: string } {
  const users = readUsers();
  const idx = users.findIndex((u) => u.uid === uid);
  if (idx === -1) {
    return { ok: false, error: lang === 'ar' ? 'الحساب غير موجود.' : 'Account not found.' };
  }

  const current = users[idx];
  const nextUsername = updates.username ? normalizeUsername(updates.username) : current.username;

  if (nextUsername !== current.username) {
    if (nextUsername.length < 3) {
      return {
        ok: false,
        error:
          lang === 'ar'
            ? 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل.'
            : 'Username must be at least 3 characters.',
      };
    }
    if (users.some((u) => u.uid !== uid && u.username.toLowerCase() === nextUsername)) {
      return {
        ok: false,
        error:
          lang === 'ar'
            ? 'اسم المستخدم مستخدم بالفعل.'
            : 'Username is already taken.',
      };
    }
  }

  const updated: StoredAuthUser = {
    ...current,
    displayName:
      updates.displayName !== undefined
        ? updates.displayName.trim().slice(0, 50) || current.displayName
        : current.displayName,
    username: nextUsername,
    bio: updates.bio !== undefined ? updates.bio.trim().slice(0, 180) : current.bio,
    photoURL: updates.photoURL !== undefined ? updates.photoURL : current.photoURL,
    savedReelIds: updates.savedReelIds !== undefined ? updates.savedReelIds : current.savedReelIds,
    followingIds: updates.followingIds !== undefined ? updates.followingIds : current.followingIds,
    updatedAt: Date.now(),
  };

  users[idx] = updated;
  writeUsers(users);

  const session = readSession();
  if (session && session.uid === uid) {
    writeSession({ ...session, username: updated.username });
  }

  const safeUser = stripSecrets(updated);
  setDoc(doc(db, 'users', uid), { ...safeUser, updatedAt: updated.updatedAt }, { merge: true }).catch(
    () => {}
  );
  emitAuth(safeUser);
  return { ok: true, user: safeUser };
}

export function listStoredUsers(): UserProfile[] {
  return readUsers().map(stripSecrets);
}

export function updateStoredUserAdminFields(
  uid: string,
  updates: {
    isBanned?: boolean;
    isVerified?: boolean;
    role?: UserProfile['role'];
    isSuperAdmin?: boolean;
  }
): UserProfile | null {
  const users = readUsers();
  const idx = users.findIndex((u) => u.uid === uid);
  if (idx === -1) return null;
  const current = users[idx];
  const targetIsOwner = isOwnerUser(current);

  // Hard protection: never demote, change role of, or ban the Owner account.
  const nextRole: UserProfile['role'] = targetIsOwner
    ? 'owner'
    : updates.role !== undefined
    ? updates.role === 'owner'
      ? current.role
      : updates.role
    : current.role;
  const nextIsSuperAdmin = targetIsOwner ? true : false;
  const nextIsBanned = targetIsOwner
    ? false
    : updates.isBanned !== undefined
    ? updates.isBanned
    : current.isBanned;
  const nextIsVerified = targetIsOwner
    ? true
    : updates.isVerified !== undefined
    ? updates.isVerified
    : current.isVerified;

  const updated: StoredAuthUser = {
    ...current,
    role: nextRole,
    isSuperAdmin: nextIsSuperAdmin,
    isBanned: nextIsBanned,
    isVerified: nextIsVerified,
    updatedAt: Date.now(),
  };
  users[idx] = updated;
  writeUsers(users);
  const safe = stripSecrets(updated);
  const session = readSession();
  if (session && session.uid === uid) {
    emitAuth(safe);
  }
  return safe;
}

/**
 * Applies live Firestore snapshot updates (role, isSuperAdmin, isVerified, isBanned)
 * to the local cached session without writing back to Firestore.
 */
export function applyRemoteUserPatch(
  uid: string,
  patch: Partial<Pick<UserProfile, 'role' | 'isSuperAdmin' | 'isVerified' | 'isBanned' | 'email'>>
): UserProfile | null {
  const users = readUsers();
  const idx = users.findIndex((u) => u.uid === uid);
  if (idx === -1) return null;
  const current = users[idx];
  const targetIsOwner = isPrimaryOwnerIdentity(current) || isPrimaryOwnerIdentity(patch);

  const nextRole: UserProfile['role'] = targetIsOwner
    ? 'owner'
    : patch.role && patch.role !== 'owner'
    ? patch.role
    : current.role === 'owner'
    ? 'owner'
    : patch.role || 'user';
  const nextIsSuperAdmin = targetIsOwner ? true : false;
  const nextIsBanned = targetIsOwner ? false : Boolean(patch.isBanned);
  const nextIsVerified = targetIsOwner ? true : Boolean(patch.isVerified ?? current.isVerified);

  const changed =
    current.role !== nextRole ||
    Boolean(current.isSuperAdmin) !== nextIsSuperAdmin ||
    Boolean(current.isBanned) !== nextIsBanned ||
    Boolean(current.isVerified) !== nextIsVerified;

  if (!changed) return stripSecrets(current);

  const updated: StoredAuthUser = {
    ...current,
    role: nextRole,
    isSuperAdmin: nextIsSuperAdmin,
    isBanned: nextIsBanned,
    isVerified: nextIsVerified,
    updatedAt: Date.now(),
  };
  users[idx] = updated;
  writeUsers(users);
  return stripSecrets(updated);
}
