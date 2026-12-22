import { STORAGE_KEYS } from '../constants/config';
import type { AuthSession, AuthUser, UserRole } from '../types';

/**
 * 기본 로그인 세션 유지 기간: 7일 (밀리초)
 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredAuthSession {
  token: string;
  user: AuthUser;
  portalMode?: 'school' | 'system';
  expiresAt: number;
}

const VALID_ROLES: ReadonlySet<UserRole> = new Set(['SUPER', 'ADMIN', 'TEACHER']);

function isValidRole(role: unknown): role is UserRole {
  return typeof role === 'string' && VALID_ROLES.has(role as UserRole);
}

/**
 * 보안 처리: 원본 PIN 등 민감 필드가 절대 스토리지에 저장되지 않도록
 * 허용된 사용자 식별·권한 필드만 명시적으로 추출합니다.
 */
function sanitizeUser(raw: unknown): AuthUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  const userId = typeof record.userId === 'string' ? record.userId.trim() : '';
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  if (!userId || !isValidRole(record.role)) {
    return null;
  }

  const department = typeof record.department === 'string' ? record.department.trim() : '';
  const target = typeof record.target === 'string' ? record.target.trim() : undefined;
  const assignedRooms = Array.isArray(record.assignedRooms)
    ? record.assignedRooms.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const assignedRoomsRaw =
    typeof record.assignedRoomsRaw === 'string' ? record.assignedRoomsRaw : undefined;
  const active = record.active === undefined ? true : Boolean(record.active);

  return {
    userId,
    name: name || userId,
    department,
    role: record.role,
    ...(target !== undefined ? { target } : {}),
    assignedRooms,
    ...(assignedRoomsRaw !== undefined ? { assignedRoomsRaw } : {}),
    active,
  };
}

function parseAndValidateSession(raw: string, persist: boolean): AuthSession | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;

  const token = typeof record.token === 'string' ? record.token.trim() : '';
  const user = sanitizeUser(record.user);
  const expiresAt = typeof record.expiresAt === 'number' ? record.expiresAt : NaN;

  if (!token || !user || !Number.isFinite(expiresAt)) {
    return null;
  }

  // 만료 시각이 지났으면 무효 처리
  if (Date.now() >= expiresAt) {
    return null;
  }

  const portalMode =
    record.portalMode === 'school' || record.portalMode === 'system'
      ? record.portalMode
      : undefined;

  return {
    token,
    user,
    ...(portalMode ? { portalMode } : {}),
    expiresAt,
    persist,
  };
}

/**
 * localStorage와 sessionStorage의 모든 세션 데이터를 즉시 삭제합니다.
 */
export function clearSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.STAFF_SESSION);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_STAFF_SESSION);
  } catch {
    // 스토리지 접근 불가 시 무시
  }
  try {
    sessionStorage.removeItem(STORAGE_KEYS.STAFF_SESSION);
    sessionStorage.removeItem(STORAGE_KEYS.LEGACY_STAFF_SESSION);
  } catch {
    // 스토리지 접근 불가 시 무시
  }
}

/**
 * 저장된 로그인 세션을 조회합니다.
 * - localStorage(7일 유지)를 우선 확인하고, 없으면 sessionStorage(공용 PC용)를 확인합니다.
 * - expiresAt이 지났거나 데이터가 손상된 경우 저장된 항목을 즉시 삭제하고 null을 반환합니다.
 */
export function getSavedSession(): AuthSession | null {
  try {
    const localRaw = localStorage.getItem(STORAGE_KEYS.STAFF_SESSION);
    if (localRaw !== null) {
      const validLocal = parseAndValidateSession(localRaw, true);
      if (validLocal) {
        return validLocal;
      }
      // 만료 또는 손상된 localStorage 세션 즉시 정리
      clearSession();
      return null;
    }
  } catch {
    // localStorage 접근 실패 시 sessionStorage 폴백
  }

  try {
    const sessionRaw = sessionStorage.getItem(STORAGE_KEYS.STAFF_SESSION);
    if (sessionRaw !== null) {
      const validSession = parseAndValidateSession(sessionRaw, false);
      if (validSession) {
        return validSession;
      }
      clearSession();
      return null;
    }

    // 구버전 레거시 키가 남아 있으면 정리
    if (sessionStorage.getItem(STORAGE_KEYS.LEGACY_STAFF_SESSION) !== null) {
      sessionStorage.removeItem(STORAGE_KEYS.LEGACY_STAFF_SESSION);
    }
  } catch {
    // 무시
  }

  return null;
}

export interface SaveSessionOptions {
  /** true: localStorage에 7일간 유지 (기본값), false: sessionStorage에만 저장 (공용 PC) */
  persist?: boolean;
  /** true: 기존 유효한 expiresAt을 유지 (사용자 정보 갱신 시 만료일 임의 연장 방지) */
  preserveExpiresAt?: boolean;
}

/**
 * 로그인 세션을 저장합니다. 원본 PIN은 절대 저장하지 않으며 expiresAt(7일)을 함께 기록합니다.
 */
export function saveSession(
  session: AuthSession,
  options?: SaveSessionOptions,
): AuthSession {
  const persist = options?.persist ?? session.persist ?? true;
  const sanitizedUser = sanitizeUser(session.user) ?? {
    userId: session.user.userId,
    name: session.user.name,
    department: session.user.department || '',
    role: session.user.role,
    ...(session.user.target !== undefined ? { target: session.user.target } : {}),
    assignedRooms: Array.isArray(session.user.assignedRooms) ? session.user.assignedRooms : [],
    ...(session.user.assignedRoomsRaw !== undefined
      ? { assignedRoomsRaw: session.user.assignedRoomsRaw }
      : {}),
    active: session.user.active ?? true,
  };

  const now = Date.now();
  const hasValidServerExpiry =
    typeof session.expiresAt === 'number' &&
    Number.isFinite(session.expiresAt) &&
    session.expiresAt > now;
  const expiresAt = hasValidServerExpiry
    ? Math.min(session.expiresAt as number, now + SESSION_TTL_MS)
    : now + SESSION_TTL_MS;

  const payload: StoredAuthSession = {
    token: session.token.trim(),
    user: sanitizedUser,
    ...(session.portalMode ? { portalMode: session.portalMode } : {}),
    expiresAt,
  };

  const serialized = JSON.stringify(payload);

  // 중복 저장 방지를 위해 반대쪽 스토리지 정리 후 저장
  clearSession();

  try {
    if (persist) {
      localStorage.setItem(STORAGE_KEYS.STAFF_SESSION, serialized);
    } else {
      sessionStorage.setItem(STORAGE_KEYS.STAFF_SESSION, serialized);
    }
  } catch {
    // 스토리지 용량/권한 문제 시 메모리 세션만 유지
  }

  return {
    ...payload,
    persist,
  };
}
