import type { Language, UserProfile } from '../types';

export const OWNER_UID = 'admin_admin1';
export const OWNER_USERNAME = 'admin1';
export const OWNER_EMAIL = 'admin1@darreels.app';

type RoleSubject =
  | Partial<Pick<UserProfile, 'uid' | 'username' | 'email' | 'role' | 'isSuperAdmin' | 'isBanned'>>
  | null
  | undefined;

/**
 * Matches the immutable primary Owner account identity (`Admin1` / `Admin1@darreels.app`).
 */
export function isPrimaryOwnerIdentity(user: RoleSubject): boolean {
  if (!user) return false;
  if (user.uid === OWNER_UID) return true;
  if (typeof user.username === 'string' && user.username.trim().toLowerCase() === OWNER_USERNAME) {
    return true;
  }
  if (typeof user.email === 'string' && user.email.trim().toLowerCase() === OWNER_EMAIL) {
    return true;
  }
  return false;
}

/**
 * True for the protected Owner / Super Admin account.
 */
export function isOwnerUser(user: RoleSubject): boolean {
  if (!user) return false;
  if (isPrimaryOwnerIdentity(user)) return true;
  return user.role === 'owner' || user.isSuperAdmin === true;
}

/**
 * True for a promoted (secondary) Admin who is NOT the Owner.
 */
export function isSecondaryAdmin(user: RoleSubject): boolean {
  if (!user) return false;
  return !isOwnerUser(user) && user.role === 'admin';
}

/**
 * True for anyone allowed to open the Admin Panel (Owner or promoted Admin).
 */
export function hasAdminAccess(user: RoleSubject): boolean {
  if (!user) return false;
  if (user.isBanned && !isPrimaryOwnerIdentity(user)) return false;
  return isOwnerUser(user) || user.role === 'admin';
}

/**
 * Only the Owner can promote/demote other non-owner accounts to/from Admin.
 */
export function canManageAdminRole(actor: RoleSubject, target: RoleSubject): boolean {
  if (!actor || !target) return false;
  if (!isOwnerUser(actor)) return false;
  if (isOwnerUser(target)) return false;
  if (actor.uid && target.uid && actor.uid === target.uid) return false;
  return true;
}

/**
 * Owner cannot be banned by anyone. Secondary Admins can only ban regular users
 * (never the Owner and never another Admin).
 */
export function canBanTarget(actor: RoleSubject, target: RoleSubject): boolean {
  if (!actor || !target) return false;
  if (!hasAdminAccess(actor)) return false;
  if (isOwnerUser(target)) return false;
  if (actor.uid && target.uid && actor.uid === target.uid) return false;
  if (isOwnerUser(actor)) return true;
  // Secondary admin cannot ban another admin
  return !hasAdminAccess(target);
}

/**
 * Non-owners cannot modify verification or delete content belonging to the Owner.
 */
export function canModifyOwnerProtectedItem(actor: RoleSubject, targetOwner: RoleSubject): boolean {
  if (!targetOwner) return true;
  if (!isOwnerUser(targetOwner)) return true;
  return isOwnerUser(actor);
}

/**
 * Ensures the primary Owner account always keeps `role: 'owner'`, `isSuperAdmin: true`,
 * and `isBanned: false` regardless of stale or tampered fields.
 */
export function normalizeUserRole<T extends UserProfile>(user: T): T {
  if (isPrimaryOwnerIdentity(user)) {
    return {
      ...user,
      email: user.email || 'Admin1@darreels.app',
      role: 'owner',
      isSuperAdmin: true,
      isVerified: true,
      isBanned: false,
    };
  }
  if (user.role === 'owner' || user.isSuperAdmin === true) {
    return {
      ...user,
      role: 'owner',
      isSuperAdmin: true,
      isBanned: false,
    };
  }
  return {
    ...user,
    role: user.role || 'user',
    isSuperAdmin: false,
  };
}

export function getRoleBadgeLabel(user: RoleSubject, lang: Language): string | null {
  if (isOwnerUser(user)) return lang === 'ar' ? 'مالك' : 'Owner';
  if (isSecondaryAdmin(user)) return lang === 'ar' ? 'أدمن' : 'Admin';
  return null;
}
