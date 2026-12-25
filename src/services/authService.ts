import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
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
const AUTH_CREDENTIALS_COLLECTION = 'authCredentials';
const ACCOUNT_RECOVERY_COLLECTION = 'accountRecoveryCodes';
const RECOVERY_CODE_TTL_MS = 24 * 60 * 60 * 1000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
  | 'LEGACY_CREDENTIAL_NOT_SYNCED'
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
    .replace(/[@\s]+/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

function isRawUsernameClean(raw: string): boolean {
  const stripped = raw.replace(/[@\s]+/g, '').toLowerCase();
  const normalized = normalizeUsername(raw);
  return normalized.length >= 3 && normalized.length <= 24 && normalized === stripped;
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

interface RemoteUsernameRecord {
  user?: UserProfile;
  reelAuthor?: {
    authorId: string;
    authorName: string;
    authorUsername: string;
    authorAvatar: string;
  };
}

export interface UsernameAvailabilityResult {
  available: boolean;
  normalized: string;
  reason?: 'invalid' | 'reserved' | 'local' | 'remote_user' | 'claimable_profile';
}

function upsertLocalUser(entry: StoredAuthUser): void {
  const users = readUsers();
  const norm = normalizeUsername(entry.username);
  const idx = users.findIndex(
    (u) => u.uid === entry.uid || (norm && normalizeUsername(u.username) === norm)
  );
  if (idx >= 0) {
    users[idx] = entry;
    writeUsers(users);
  } else {
    writeUsers([entry, ...users]);
  }
}

async function syncCredentialToFirestore(
  uid: string,
  username: string,
  passwordSalt: string,
  passwordHash: string
): Promise<{ synced: boolean; error?: string }> {
  if (!uid || !passwordSalt || !passwordHash) {
    return { synced: false, error: 'Missing credential fields' };
  }
  try {
    await setDoc(
      doc(db, AUTH_CREDENTIALS_COLLECTION, uid),
      {
        uid,
        username: normalizeUsername(username),
        passwordSalt,
        passwordHash,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Firestore write failed',
    };
  }
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12);
}

function generateOneTimeRecoveryCode(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export interface RecoveryCodeIssueResult {
  ok: boolean;
  code?: string;
  username?: string;
  expiresAt?: number;
  error?: string;
}

export async function createAdminRecoveryCode(params: {
  targetUid: string;
  targetUsername: string;
  targetDisplayName?: string;
  targetPhotoURL?: string;
  createdByUid: string;
  createdByName: string;
  lang: Language;
}): Promise<RecoveryCodeIssueResult> {
  const { lang } = params;
  const normalized = normalizeUsername(params.targetUsername);
  if (!normalized || normalized.length < 3) {
    return {
      ok: false,
      error: lang === 'ar' ? 'اسم المستخدم غير صالح.' : 'Invalid target username.',
    };
  }
  if (normalized === OWNER_USERNAME) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'لا يمكن إصدار رمز استرداد لحساب المالك المحمي.'
          : 'Cannot issue a recovery code for the protected Owner account.',
    };
  }

  let codeSalt = '';
  let codeHash = '';
  const plainCode = generateOneTimeRecoveryCode();
  try {
    codeSalt = generateRandomHex(16);
    codeHash = await hashPasswordSha256(normalizeRecoveryCode(plainCode), codeSalt);
  } catch {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'تعذر إنشاء رمز الاسترداد الآمن.'
          : 'Could not generate a secure recovery code.',
    };
  }

  const now = Date.now();
  const expiresAt = now + RECOVERY_CODE_TTL_MS;

  try {
    await setDoc(doc(db, ACCOUNT_RECOVERY_COLLECTION, normalized), {
      targetUid: params.targetUid || '',
      targetUsername: normalized,
      targetDisplayName: (params.targetDisplayName || normalized).slice(0, 50),
      targetPhotoURL: params.targetPhotoURL || '',
      codeSalt,
      codeHash,
      createdByUid: params.createdByUid,
      createdByName: params.createdByName,
      createdAt: now,
      expiresAt,
      used: false,
    });
  } catch (err) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? `تعذر حفظ رمز الاسترداد في قاعدة البيانات (${err instanceof Error ? err.message : 'خطأ صلاحيات'}).`
          : `Failed to store recovery code in database (${err instanceof Error ? err.message : 'permission error'}).`,
    };
  }

  return { ok: true, code: plainCode, username: normalized, expiresAt };
}

export async function recoverAccountWithCode(params: {
  username: string;
  recoveryCode: string;
  newPassword: string;
  lang: Language;
}): Promise<AuthResult> {
  const { lang } = params;
  const username = normalizeUsername(params.username);
  const codeClean = normalizeRecoveryCode(params.recoveryCode);
  const newPassword = params.newPassword;

  if (!username || username.length < 3) {
    return {
      ok: false,
      errorCode: 'INVALID_USERNAME',
      error: lang === 'ar' ? 'يرجى إدخال اسم مستخدم صحيح.' : 'Please enter a valid username.',
    };
  }
  if (username === OWNER_USERNAME) {
    return {
      ok: false,
      errorCode: 'USERNAME_TAKEN',
      error:
        lang === 'ar'
          ? 'حساب المالك محمي ولا يمكن استرداده برمز.'
          : 'The Owner account is protected and cannot be recovered with a code.',
    };
  }
  if (!codeClean || codeClean.length < 6) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'يرجى إدخال رمز الاسترداد الصحيح.'
          : 'Please enter a valid recovery code.',
    };
  }
  if (!newPassword || newPassword.length < 6) {
    return {
      ok: false,
      errorCode: 'INVALID_PASSWORD',
      error:
        lang === 'ar'
          ? 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.'
          : 'New password must be at least 6 characters.',
    };
  }

  interface StoredRecoveryCode {
    targetUid?: string;
    targetUsername?: string;
    targetDisplayName?: string;
    targetPhotoURL?: string;
    codeSalt?: string;
    codeHash?: string;
    expiresAt?: number;
    used?: boolean;
  }

  let rec: StoredRecoveryCode | null = null;

  try {
    const snap = await getDoc(doc(db, ACCOUNT_RECOVERY_COLLECTION, username));
    if (snap.exists()) {
      rec = snap.data() as StoredRecoveryCode;
    }
  } catch {
    return {
      ok: false,
      errorCode: 'STORAGE_ERROR',
      error:
        lang === 'ar'
          ? 'تعذر التحقق من رمز الاسترداد في قاعدة البيانات.'
          : 'Could not verify recovery code from database.',
    };
  }

  if (!rec || !rec.codeSalt || !rec.codeHash) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'لا يوجد رمز استرداد نشط لهذا الحساب. اطلب رمزاً من الأدمن.'
          : 'No active recovery code found for this account. Please request one from Admin.',
    };
  }
  if (rec.used) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'تم استخدام هذا الرمز مسبقاً. اطلب رمزاً جديداً من الأدمن.'
          : 'This recovery code has already been used. Request a new code from Admin.',
    };
  }
  if (typeof rec.expiresAt === 'number' && Date.now() > rec.expiresAt) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'انتهت صلاحية رمز الاسترداد. اطلب رمزاً جديداً من الأدمن.'
          : 'This recovery code has expired. Request a new code from Admin.',
    };
  }

  let candidateCodeHash = '';
  try {
    candidateCodeHash = await hashPasswordSha256(codeClean, rec.codeSalt);
  } catch {
    return {
      ok: false,
      errorCode: 'STORAGE_ERROR',
      error: lang === 'ar' ? 'تعذر التحقق من الرمز.' : 'Could not verify code.',
    };
  }
  if (!timingSafeEqualHex(candidateCodeHash, rec.codeHash)) {
    return {
      ok: false,
      error:
        lang === 'ar'
          ? 'رمز الاسترداد غير صحيح.'
          : 'Incorrect recovery code.',
    };
  }

  // Locate existing remote user/reel author so ALL existing posts & counters stay attached
  const remote = await findRemoteUsernameRecord(username);
  const resolvedUid =
    remote.user?.uid ||
    rec.targetUid ||
    remote.reelAuthor?.authorId ||
    `u_${generateRandomHex(8)}`;

  if (remote.user?.isBanned && !isPrimaryOwnerIdentity(remote.user)) {
    return {
      ok: false,
      errorCode: 'USER_BANNED',
      error:
        lang === 'ar'
          ? 'تم حظر هذا الحساب من قبل الإدارة.'
          : 'This account has been banned by an administrator.',
    };
  }

  let passwordSalt = '';
  let passwordHash = '';
  try {
    passwordSalt = generateRandomHex(16);
    passwordHash = await hashPasswordSha256(newPassword, passwordSalt);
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
  const baseUser = remote.user;
  const restored: StoredAuthUser = {
    uid: resolvedUid,
    email: baseUser?.email || '',
    displayName:
      baseUser?.displayName ||
      rec.targetDisplayName ||
      remote.reelAuthor?.authorName ||
      username,
    username,
    photoURL:
      baseUser?.photoURL ||
      rec.targetPhotoURL ||
      remote.reelAuthor?.authorAvatar ||
      '',
    bio: baseUser?.bio || '',
    role: baseUser?.role === 'owner' ? 'user' : baseUser?.role || 'user',
    isSuperAdmin: false,
    isVerified: Boolean(baseUser?.isVerified),
    isBanned: Boolean(baseUser?.isBanned),
    followersCount: baseUser?.followersCount || 0,
    followingIds: Array.isArray(baseUser?.followingIds) ? baseUser.followingIds : [],
    savedReelIds: Array.isArray(baseUser?.savedReelIds) ? baseUser.savedReelIds : [],
    extraClickCredits: baseUser?.extraClickCredits || 0,
    totalWithdrawnUsd: baseUser?.totalWithdrawnUsd || 0,
    deviceInfo: detectDevice(lang),
    lastLoginAt: now,
    createdAt: baseUser?.createdAt || now,
    updatedAt: now,
    passwordSalt,
    passwordHash,
  };

  // Persist public profile (no password secrets) under the exact same UID
  const safeUser = stripSecrets(restored);
  await setDoc(doc(db, 'users', resolvedUid), safeUser, { merge: true }).catch(() => {});

  // Persist salted password credential to shared Firestore authCredentials/{uid}
  const credSync = await syncCredentialToFirestore(
    resolvedUid,
    username,
    passwordSalt,
    passwordHash
  );
  if (!credSync.synced) {
    return {
      ok: false,
      errorCode: 'STORAGE_ERROR',
      error:
        lang === 'ar'
          ? 'تعذر مزامنة بيانات الدخول في قاعدة البيانات المشتركة. يرجى مراجعة صلاحيات Firestore.'
          : 'Could not sync login credentials to shared database. Please check Firestore rules.',
    };
  }

  // Consume recovery code so it cannot be reused
  await setDoc(
    doc(db, ACCOUNT_RECOVERY_COLLECTION, username),
    { used: true, usedAt: now },
    { merge: true }
  ).catch(() => {});

  upsertLocalUser(restored);
  writeSession({ uid: restored.uid, username: restored.username, signedInAt: now });
  emitAuth(safeUser);
  return { ok: true, user: safeUser };
}

async function findRemoteUsernameRecord(
  normalized: string,
  excludeUid?: string
): Promise<RemoteUsernameRecord> {
  const result: RemoteUsernameRecord = {};
  if (!normalized || normalized.length < 3) return result;

  // 1) Check Firestore users collection (exact lowercase match first)
  try {
    const exactQ = query(
      collection(db, 'users'),
      where('username', '==', normalized),
      limit(5)
    );
    const exactSnap = await getDocs(exactQ);
    const exactDoc = exactSnap.docs.find((d) => {
      const data = d.data() as Partial<UserProfile>;
      const docUid = data.uid || d.id;
      return docUid !== excludeUid;
    });
    if (exactDoc) {
      const data = exactDoc.data() as UserProfile;
      result.user = normalizeUserRole({
        ...data,
        uid: data.uid || exactDoc.id,
        username: normalizeUsername(data.username || normalized) || normalized,
      });
    } else {
      // Fallback scan for legacy unnormalized usernames (e.g. "@modi", "Modi", trailing spaces)
      const scanSnap = await getDocs(query(collection(db, 'users'), limit(200)));
      const fuzzyDoc = scanSnap.docs.find((d) => {
        const data = d.data() as Partial<UserProfile>;
        const docUid = data.uid || d.id;
        return docUid !== excludeUid && normalizeUsername(data.username || '') === normalized;
      });
      if (fuzzyDoc) {
        const data = fuzzyDoc.data() as UserProfile;
        result.user = normalizeUserRole({
          ...data,
          uid: data.uid || fuzzyDoc.id,
          username: normalizeUsername(data.username || normalized) || normalized,
        });
      }
    }
  } catch {
    // Firestore unavailable; continue to reels check / local fallback
  }

  // 2) Check Firestore reels collection for existing public author profiles (e.g. med @modi)
  if (!result.user) {
    try {
      const reelExactQ = query(
        collection(db, 'reels'),
        where('authorUsername', '==', normalized),
        limit(5)
      );
      const reelSnap = await getDocs(reelExactQ);
      const matchDoc = reelSnap.docs.find((d) => {
        const data = d.data() as { authorId?: string };
        return !excludeUid || data.authorId !== excludeUid;
      });
      if (matchDoc) {
        const data = matchDoc.data() as {
          authorId?: string;
          authorName?: string;
          authorUsername?: string;
          authorAvatar?: string;
        };
        result.reelAuthor = {
          authorId: data.authorId || '',
          authorName: data.authorName || normalized,
          authorUsername: normalizeUsername(data.authorUsername || normalized) || normalized,
          authorAvatar: data.authorAvatar || '',
        };
      } else {
        const reelScanSnap = await getDocs(query(collection(db, 'reels'), limit(200)));
        const fuzzyReel = reelScanSnap.docs.find((d) => {
          const data = d.data() as { authorId?: string; authorUsername?: string };
          return (
            (!excludeUid || data.authorId !== excludeUid) &&
            normalizeUsername(data.authorUsername || '') === normalized
          );
        });
        if (fuzzyReel) {
          const data = fuzzyReel.data() as {
            authorId?: string;
            authorName?: string;
            authorUsername?: string;
            authorAvatar?: string;
          };
          result.reelAuthor = {
            authorId: data.authorId || '',
            authorName: data.authorName || normalized,
            authorUsername: normalizeUsername(data.authorUsername || normalized) || normalized,
            authorAvatar: data.authorAvatar || '',
          };
        }
      }
    } catch {
      // Firestore unavailable
    }
  }

  return result;
}

export function isUsernameAvailable(rawUsername: string, excludeUid?: string): boolean {
  const normalized = normalizeUsername(rawUsername);
  if (normalized.length < 3 || normalized === OWNER_USERNAME) return false;
  const users = readUsers();
  return !users.some(
    (u) => normalizeUsername(u.username) === normalized && u.uid !== excludeUid
  );
}

async function readRemoteCredential(
  uid: string
): Promise<{ passwordSalt: string; passwordHash: string } | null> {
  if (!uid) return null;
  try {
    const credSnap = await getDoc(doc(db, AUTH_CREDENTIALS_COLLECTION, uid));
    if (credSnap.exists()) {
      const cred = credSnap.data() as { passwordSalt?: unknown; passwordHash?: unknown };
      if (
        typeof cred.passwordSalt === 'string' &&
        cred.passwordSalt &&
        typeof cred.passwordHash === 'string' &&
        cred.passwordHash
      ) {
        return { passwordSalt: cred.passwordSalt, passwordHash: cred.passwordHash };
      }
    }
  } catch {
    // Firestore credential doc unavailable
  }
  return null;
}

export async function checkUsernameAvailabilityRemote(
  rawUsername: string,
  excludeUid?: string
): Promise<UsernameAvailabilityResult> {
  const normalized = normalizeUsername(rawUsername);
  if (normalized.length < 3) {
    return { available: false, normalized, reason: 'invalid' };
  }
  if (normalized === OWNER_USERNAME) {
    return { available: false, normalized, reason: 'reserved' };
  }
  const localUsers = readUsers();
  if (
    localUsers.some(
      (u) => normalizeUsername(u.username) === normalized && u.uid !== excludeUid
    )
  ) {
    return { available: false, normalized, reason: 'local' };
  }

  const remote = await findRemoteUsernameRecord(normalized, excludeUid);
  if (remote.user) {
    const cred = await readRemoteCredential(remote.user.uid);
    if (cred) {
      return { available: false, normalized, reason: 'remote_user' };
    }
    return { available: true, normalized, reason: 'claimable_profile' };
  }
  if (remote.reelAuthor) {
    if (remote.reelAuthor.authorId) {
      const cred = await readRemoteCredential(remote.reelAuthor.authorId);
      if (cred) {
        return { available: false, normalized, reason: 'remote_user' };
      }
    }
    return { available: true, normalized, reason: 'claimable_profile' };
  }
  return { available: true, normalized };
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
  const username = normalizeUsername(params.username);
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

  if (!isRawUsernameClean(params.username)) {
    return {
      ok: false,
      errorCode: 'INVALID_USERNAME',
      error:
        lang === 'ar'
          ? 'اسم المستخدم يجب أن يكون 3 إلى 24 حرفاً إنجليزياً أو رقماً أو شرطة سفلية (_) بدون رموز خاصة.'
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
  if (users.some((u) => normalizeUsername(u.username) === username)) {
    return {
      ok: false,
      errorCode: 'USERNAME_TAKEN',
      error:
        lang === 'ar'
          ? 'اسم المستخدم مستخدم بالفعل، يرجى اختيار اسم آخر أو تسجيل الدخول.'
          : 'This username is already taken. Please sign in or choose another.',
    };
  }

  const remote = await findRemoteUsernameRecord(username);
  if (remote.user) {
    const existingCred = await readRemoteCredential(remote.user.uid);
    if (existingCred) {
      return {
        ok: false,
        errorCode: 'USERNAME_TAKEN',
        error:
          lang === 'ar'
            ? `اسم المستخدم (@${username}) مسجل بالفعل. يرجى تسجيل الدخول بكلمة المرور.`
            : `Username @${username} is already registered. Please sign in with your password.`,
      };
    }
    if (remote.user.isBanned && !isPrimaryOwnerIdentity(remote.user)) {
      return {
        ok: false,
        errorCode: 'USER_BANNED',
        error:
          lang === 'ar'
            ? 'تم حظر هذا الحساب من قبل الإدارة.'
            : 'This account has been banned by an administrator.',
      };
    }
  } else if (remote.reelAuthor?.authorId) {
    const existingCred = await readRemoteCredential(remote.reelAuthor.authorId);
    if (existingCred) {
      return {
        ok: false,
        errorCode: 'USERNAME_TAKEN',
        error:
          lang === 'ar'
            ? `اسم المستخدم (@${username}) مسجل بالفعل. يرجى تسجيل الدخول بكلمة المرور.`
            : `Username @${username} is already registered. Please sign in with your password.`,
      };
    }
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
  // Preserve existing public profile UID & metadata when linking a credential-less profile (e.g. @modi)
  const existingUser = remote.user;
  const uid =
    existingUser?.uid ||
    remote.reelAuthor?.authorId ||
    `u_${generateRandomHex(8)}`;
  const newUser: StoredAuthUser = {
    uid,
    email: existingUser?.email || '',
    displayName:
      existingUser?.displayName ||
      remote.reelAuthor?.authorName ||
      displayName,
    username,
    photoURL: existingUser?.photoURL || remote.reelAuthor?.authorAvatar || '',
    bio: existingUser?.bio || '',
    role: existingUser?.role === 'owner' ? 'user' : existingUser?.role || 'user',
    isSuperAdmin: false,
    isVerified: Boolean(existingUser?.isVerified),
    isBanned: Boolean(existingUser?.isBanned),
    followersCount: existingUser?.followersCount || 0,
    followingIds: Array.isArray(existingUser?.followingIds) ? existingUser.followingIds : [],
    savedReelIds: Array.isArray(existingUser?.savedReelIds) ? existingUser.savedReelIds : [],
    extraClickCredits: existingUser?.extraClickCredits || 0,
    totalWithdrawnUsd: existingUser?.totalWithdrawnUsd || 0,
    deviceInfo,
    lastLoginAt: now,
    createdAt: existingUser?.createdAt || now,
    updatedAt: now,
    passwordSalt,
    passwordHash,
  };

  upsertLocalUser(newUser);
  writeSession({ uid, username, signedInAt: now });
  const safeUser = stripSecrets(newUser);
  // Sync public profile to Firestore users/{uid} and salted credentials to authCredentials/{uid}
  await Promise.allSettled([
    setDoc(doc(db, 'users', uid), safeUser, { merge: true }),
    syncCredentialToFirestore(uid, username, passwordSalt, passwordHash),
  ]);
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

  const idx = users.findIndex((u) => normalizeUsername(u.username) === username);
  if (idx === -1) {
    // Check shared Firestore users & reels directly so existing profiles work on any device
    const remote = await findRemoteUsernameRecord(username);
    if (!remote.user && !remote.reelAuthor) {
      return {
        ok: false,
        errorCode: 'USER_NOT_FOUND',
        error:
          lang === 'ar'
            ? 'اسم المستخدم غير موجود. يمكنك إنشاء حساب جديد.'
            : 'Username not found. Please create a new account.',
      };
    }

    const targetUser = remote.user;
    if (targetUser?.isBanned && !isPrimaryOwnerIdentity(targetUser)) {
      return {
        ok: false,
        errorCode: 'USER_BANNED',
        error:
          lang === 'ar'
            ? 'تم حظر هذا الحساب من قبل الإدارة.'
            : 'This account has been banned by an administrator.',
      };
    }

    const resolvedUid =
      targetUser?.uid ||
      remote.reelAuthor?.authorId ||
      `u_${generateRandomHex(8)}`;
    const existingCred = await readRemoteCredential(resolvedUid);

    let passwordSalt = '';
    let passwordHash = '';

    if (existingCred) {
      // Credential record exists: verify password directly
      let candidateHash = '';
      try {
        candidateHash = await hashPasswordSha256(password, existingCred.passwordSalt);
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
      if (!timingSafeEqualHex(candidateHash, existingCred.passwordHash)) {
        return {
          ok: false,
          errorCode: 'WRONG_PASSWORD',
          error:
            lang === 'ar'
              ? 'كلمة المرور غير صحيحة.'
              : 'Incorrect password.',
        };
      }
      passwordSalt = existingCred.passwordSalt;
      passwordHash = existingCred.passwordHash;
    } else {
      // Existing public profile (e.g. @modi) has no credential record yet:
      // allow linking/saving password directly on first sign-in while keeping exact same UID & posts.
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
      try {
        passwordSalt = generateRandomHex(16);
        passwordHash = await hashPasswordSha256(password, passwordSalt);
      } catch {
        return {
          ok: false,
          errorCode: 'STORAGE_ERROR',
          error:
            lang === 'ar'
              ? 'تعذر تشفير كلمة المرور.'
              : 'Could not hash password.',
        };
      }
    }

    const now = Date.now();
    const hydrated: StoredAuthUser = {
      uid: resolvedUid,
      email: targetUser?.email || '',
      displayName:
        targetUser?.displayName ||
        remote.reelAuthor?.authorName ||
        username,
      username:
        normalizeUsername(targetUser?.username || remote.reelAuthor?.authorUsername || username) ||
        username,
      photoURL: targetUser?.photoURL || remote.reelAuthor?.authorAvatar || '',
      bio: targetUser?.bio || '',
      role: targetUser?.role === 'owner' ? 'user' : targetUser?.role || 'user',
      isSuperAdmin: Boolean(targetUser?.isSuperAdmin),
      isVerified: Boolean(targetUser?.isVerified),
      isBanned: Boolean(targetUser?.isBanned),
      followersCount: targetUser?.followersCount || 0,
      followingIds: Array.isArray(targetUser?.followingIds) ? targetUser.followingIds : [],
      savedReelIds: Array.isArray(targetUser?.savedReelIds) ? targetUser.savedReelIds : [],
      extraClickCredits: targetUser?.extraClickCredits || 0,
      totalWithdrawnUsd: targetUser?.totalWithdrawnUsd || 0,
      deviceInfo: detectDevice(lang),
      lastLoginAt: now,
      createdAt: targetUser?.createdAt || now,
      updatedAt: now,
      passwordSalt,
      passwordHash,
    };

    upsertLocalUser(hydrated);
    writeSession({ uid: hydrated.uid, username: hydrated.username, signedInAt: now });
    const safeUser = stripSecrets(hydrated);
    await Promise.allSettled([
      setDoc(
        doc(db, 'users', safeUser.uid),
        { ...safeUser, lastLoginAt: now },
        { merge: true }
      ),
      existingCred
        ? Promise.resolve({ synced: true })
        : syncCredentialToFirestore(safeUser.uid, safeUser.username, passwordSalt, passwordHash),
    ]);
    emitAuth(safeUser);
    return { ok: true, user: safeUser };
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

  // Merge latest public profile fields from Firestore so local session & remote stay unified
  let mergedRemote: Partial<UserProfile> = {};
  try {
    const remoteSnap = await getDoc(doc(db, 'users', matched.uid));
    if (remoteSnap.exists()) {
      mergedRemote = remoteSnap.data() as Partial<UserProfile>;
    }
  } catch {
    // Keep local copy if offline
  }

  const now = Date.now();
  const updated: StoredAuthUser = {
    ...matched,
    displayName: mergedRemote.displayName || matched.displayName,
    username: normalizeUsername(mergedRemote.username || matched.username) || username,
    photoURL: mergedRemote.photoURL !== undefined ? mergedRemote.photoURL : matched.photoURL,
    bio: mergedRemote.bio !== undefined ? mergedRemote.bio : matched.bio,
    followersCount:
      typeof mergedRemote.followersCount === 'number'
        ? mergedRemote.followersCount
        : matched.followersCount,
    followingIds: Array.isArray(mergedRemote.followingIds)
      ? mergedRemote.followingIds
      : matched.followingIds,
    savedReelIds: Array.isArray(mergedRemote.savedReelIds)
      ? mergedRemote.savedReelIds
      : matched.savedReelIds,
    extraClickCredits:
      typeof mergedRemote.extraClickCredits === 'number'
        ? mergedRemote.extraClickCredits
        : matched.extraClickCredits,
    totalWithdrawnUsd:
      typeof mergedRemote.totalWithdrawnUsd === 'number'
        ? mergedRemote.totalWithdrawnUsd
        : matched.totalWithdrawnUsd,
    deviceInfo: detectDevice(lang),
    lastLoginAt: now,
  };
  users[idx] = updated;
  writeUsers(users);
  writeSession({ uid: updated.uid, username: updated.username, signedInAt: now });

  const safeUser = stripSecrets(updated);
  await Promise.allSettled([
    setDoc(doc(db, 'users', safeUser.uid), { ...safeUser, lastLoginAt: now }, { merge: true }),
    syncCredentialToFirestore(
      safeUser.uid,
      safeUser.username,
      updated.passwordSalt,
      updated.passwordHash
    ),
  ]);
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
    if (users.some((u) => u.uid !== uid && normalizeUsername(u.username) === nextUsername)) {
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
