import { serializeWidgetOrder } from '../constants/config';
import { parseStandbyTheme } from '../constants/standbyThemes';
import type {
  AdminSyncResponse,
  AuditLogsResponse,
  AutoExpireSchedule,
  BoardSyncResponse,
  ClassPeriod,
  LoginResponse,
  NoticeType,
  ParsedBoardInput,
  PinLockStatusResponse,
  PingResponse,
  PublicRoomsResponse,
  PublicStaffListResponse,
  RegisteredDevice,
  ResolveUserEntryResponse,
  StandbyWidgetSettings,
  SystemSettings,
  UserRole,
  UsersResponse,
} from '../types';

export interface GasApiErrorOptions {
  authFailed?: boolean;
  authRequired?: boolean;
  locked?: boolean;
  remainingSeconds?: number;
  failCount?: number;
  remainingAttempts?: number;
  maxAttempts?: number;
}

export class GasApiError extends Error {
  authFailed?: boolean;
  authRequired?: boolean;
  locked?: boolean;
  remainingSeconds?: number;
  failCount?: number;
  remainingAttempts?: number;
  maxAttempts?: number;

  constructor(message: string, options?: GasApiErrorOptions) {
    super(message);
    this.name = 'GasApiError';
    this.authFailed = options?.authFailed;
    this.authRequired = options?.authRequired;
    this.locked = options?.locked;
    this.remainingSeconds = options?.remainingSeconds;
    this.failCount = options?.failCount;
    this.remainingAttempts = options?.remainingAttempts;
    this.maxAttempts = options?.maxAttempts;
  }
}

function buildGetUrl(baseUrl: string, params: Record<string, string>): string {
  const cleanBase = baseUrl.trim();
  if (!cleanBase) {
    throw new GasApiError('Google Apps Script 웹 앱 URL이 설정되지 않았습니다.');
  }
  const url = new URL(cleanBase);
  Object.entries(params).forEach(([k, v]) => {
    url.searchParams.set(k, v);
  });
  // 브라우저 및 프록시 캐싱 우회를 위한 타임스탬프 쿼리 강제 부착
  url.searchParams.set('t', String(Date.now()));
  return url.toString();
}

async function fetchJsonGet<T>(url: string): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new GasApiError('네트워크 연결이 오프라인 상태입니다.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new GasApiError(`서버 응답 오류 (HTTP ${response.status})`, {
        authRequired: response.status === 401 || response.status === 403,
      });
    }

    const text = await response.text();
    try {
      const data = JSON.parse(text) as T & {
        ok?: boolean;
        error?: string;
        message?: string;
        authFailed?: boolean;
        authRequired?: boolean;
        locked?: boolean;
        remainingSeconds?: number;
        failCount?: number;
        remainingAttempts?: number;
        maxAttempts?: number;
      };
      if (data && data.ok === false) {
        throw new GasApiError(data.error || data.message || 'GAS 처리 중 오류가 발생했습니다.', {
          authFailed: data.authFailed,
          authRequired: data.authRequired,
          locked: data.locked,
          remainingSeconds: data.remainingSeconds,
          failCount: data.failCount,
          remainingAttempts: data.remainingAttempts,
          maxAttempts: data.maxAttempts,
        });
      }
      return data;
    } catch (parseErr) {
      if (parseErr instanceof GasApiError) throw parseErr;
      throw new GasApiError('GAS 응답을 JSON으로 해석할 수 없습니다. 배포 권한("모든 사용자")을 확인해 주세요.');
    }
  } catch (err) {
    if (err instanceof GasApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GasApiError('서버 응답 시간이 초과되었습니다 (15초).');
    }
    throw new GasApiError(err instanceof Error ? err.message : '서버에 연결할 수 없습니다.');
  } finally {
    window.clearTimeout(timeoutId);
  }
}

async function postJsonGas<T>(baseUrl: string, payload: Record<string, unknown>): Promise<T> {
  const cleanBase = baseUrl.trim();
  if (!cleanBase) {
    throw new GasApiError('Google Apps Script 웹 앱 URL이 설정되지 않았습니다.');
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new GasApiError('네트워크 연결이 오프라인 상태입니다.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 18000);

  try {
    // CORS Preflight(OPTIONS) 우회를 위해 text/plain;charset=utf-8 사용
    const response = await fetch(cleanBase, {
      method: 'POST',
      redirect: 'follow',
      cache: 'no-store',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new GasApiError(`서버 전송 오류 (HTTP ${response.status})`, {
        authRequired: response.status === 401 || response.status === 403,
      });
    }

    const text = await response.text();
    try {
      const data = JSON.parse(text) as T & {
        ok?: boolean;
        error?: string;
        message?: string;
        authFailed?: boolean;
        authRequired?: boolean;
        locked?: boolean;
        remainingSeconds?: number;
        failCount?: number;
        remainingAttempts?: number;
        maxAttempts?: number;
      };
      if (data && data.ok === false) {
        throw new GasApiError(data.error || data.message || '요청 처리에 실패했습니다.', {
          authFailed: data.authFailed,
          authRequired: data.authRequired,
          locked: data.locked,
          remainingSeconds: data.remainingSeconds,
          failCount: data.failCount,
          remainingAttempts: data.remainingAttempts,
          maxAttempts: data.maxAttempts,
        });
      }
      return data;
    } catch (parseErr) {
      if (parseErr instanceof GasApiError) throw parseErr;
      throw new GasApiError('GAS POST 응답을 해석할 수 없습니다.');
    }
  } catch (err) {
    if (err instanceof GasApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GasApiError('요청 처리 시간이 초과되었습니다.');
    }
    throw new GasApiError(err instanceof Error ? err.message : '요청 전송 중 오류가 발생했습니다.');
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function pingGas(gasUrl: string): Promise<PingResponse> {
  const url = buildGetUrl(gasUrl, { action: 'ping' });
  return fetchJsonGet<PingResponse>(url);
}

export async function fetchPublicRooms(gasUrl: string): Promise<PublicRoomsResponse> {
  const url = buildGetUrl(gasUrl, { action: 'publicRooms' });
  return fetchJsonGet<PublicRoomsResponse>(url);
}

export async function fetchPublicStaffList(gasUrl: string): Promise<PublicStaffListResponse> {
  const url = buildGetUrl(gasUrl, { action: 'publicStaffList' });
  return fetchJsonGet<PublicStaffListResponse>(url);
}

export async function resolveUserEntry(
  gasUrl: string,
  params: { query?: string; userId?: string; source?: 'sheet' | 'ttime'; teacherName?: string },
): Promise<ResolveUserEntryResponse> {
  return postJsonGas<ResolveUserEntryResponse>(gasUrl, {
    action: 'resolveUserEntry',
    ...(params.query ? { query: params.query.trim() } : {}),
    ...(params.userId ? { userId: params.userId.trim() } : {}),
    ...(params.source ? { source: params.source } : {}),
    ...(params.teacherName ? { teacherName: params.teacherName.trim() } : {}),
  });
}

export async function registerTeacherPin(
  gasUrl: string,
  params: {
    userId?: string;
    name: string;
    pin: string;
    pinConfirm: string;
  },
): Promise<LoginResponse> {
  return postJsonGas<LoginResponse>(gasUrl, {
    action: 'registerTeacherPin',
    ...(params.userId ? { userId: params.userId.trim() } : {}),
    name: params.name.trim(),
    pin: params.pin.trim(),
    pinConfirm: params.pinConfirm.trim(),
  });
}

export async function loginUser(
  gasUrl: string,
  identifier: string,
  pin: string,
): Promise<LoginResponse> {
  return postJsonGas<LoginResponse>(gasUrl, {
    action: 'login',
    identifier: identifier.trim(),
    pin: pin.trim(),
  });
}

export async function verifyClassSetupPin(
  gasUrl: string,
  pin: string,
  options?: { deviceId?: string; roomId?: string },
): Promise<{
  ok: boolean;
  setupToken?: string;
  authFailed?: boolean;
  locked?: boolean;
  remainingSeconds?: number;
  error?: string;
}> {
  return postJsonGas<{
    ok: boolean;
    setupToken?: string;
    authFailed?: boolean;
    locked?: boolean;
    remainingSeconds?: number;
    error?: string;
  }>(gasUrl, {
    action: 'verifyClassSetupPin',
    pin: pin.trim(),
    ...(options?.deviceId?.trim() ? { deviceId: options.deviceId.trim() } : {}),
    ...(options?.roomId?.trim() ? { roomId: options.roomId.trim() } : {}),
  });
}

export async function registerClassroomDevice(
  gasUrl: string,
  params: {
    deviceId: string;
    roomId: string;
    deviceName?: string;
    setupToken?: string;
  },
): Promise<{ ok: boolean; device?: RegisteredDevice; version?: string }> {
  return postJsonGas<{ ok: boolean; device?: RegisteredDevice; version?: string }>(gasUrl, {
    action: 'registerDevice',
    deviceId: params.deviceId.trim(),
    roomId: params.roomId.trim(),
    ...(params.deviceName ? { deviceName: params.deviceName.trim() } : {}),
    ...(params.setupToken ? { setupToken: params.setupToken.trim() } : {}),
  });
}

export async function fetchPinLockStatus(
  gasUrl: string,
  params: {
    scope?: 'class_setup';
    deviceId?: string;
    roomId?: string;
    userId?: string;
    identifier?: string;
  },
): Promise<PinLockStatusResponse> {
  const query: Record<string, string> = { action: 'pinLockStatus' };
  if (params.scope) query.scope = params.scope;
  if (params.deviceId?.trim()) query.deviceId = params.deviceId.trim();
  if (params.roomId?.trim()) query.roomId = params.roomId.trim();
  if (params.userId?.trim()) query.userId = params.userId.trim();
  if (params.identifier?.trim()) query.identifier = params.identifier.trim();
  const url = buildGetUrl(gasUrl, query);
  return fetchJsonGet<PinLockStatusResponse>(url);
}

export async function logoutUser(gasUrl: string, authToken: string): Promise<void> {
  try {
    await postJsonGas<{ ok: boolean }>(gasUrl, {
      action: 'logout',
      authToken,
    });
  } catch {
    // 로그아웃 요청 실패 시에도 로컬 세션은 즉시 파기
  }
}

export async function changePin(
  gasUrl: string,
  params: {
    authToken?: string;
    identifier?: string;
    currentPin: string;
    newPin: string;
  },
) {
  return postJsonGas<{ ok: boolean; version: string }>(gasUrl, {
    action: 'changePin',
    ...(params.authToken ? { authToken: params.authToken } : {}),
    ...(params.identifier ? { identifier: params.identifier.trim() } : {}),
    currentPin: params.currentPin.trim(),
    newPin: params.newPin.trim(),
  });
}

export async function requestPinReset(
  gasUrl: string,
  params: {
    userId?: string;
    name?: string;
  },
) {
  return postJsonGas<{
    ok: boolean;
    status?: 'PENDING';
    alreadyPending?: boolean;
    noPin?: boolean;
    requestedAt?: string;
    message?: string;
    error?: string;
  }>(gasUrl, {
    action: 'requestPinReset',
    ...(params.userId ? { userId: params.userId.trim() } : {}),
    ...(params.name ? { name: params.name.trim() } : {}),
  });
}

export async function approvePinReset(
  gasUrl: string,
  authToken: string,
  requestId: string,
) {
  return postJsonGas<{
    ok: boolean;
    requestId: string;
    userId?: string;
    status: 'DONE';
    version: string;
  }>(gasUrl, {
    action: 'approvePinReset',
    authToken,
    requestId: requestId.trim(),
  });
}

export async function rejectPinReset(
  gasUrl: string,
  authToken: string,
  requestId: string,
) {
  return postJsonGas<{
    ok: boolean;
    requestId: string;
    status: 'REJECTED';
    version: string;
  }>(gasUrl, {
    action: 'rejectPinReset',
    authToken,
    requestId: requestId.trim(),
  });
}

export async function fetchBoardSync(
  gasUrl: string,
  roomCode: string,
  screenState?: 'visible' | 'hidden',
  deviceId?: string,
): Promise<BoardSyncResponse> {
  const resolvedState: 'visible' | 'hidden' =
    screenState ||
    (typeof document !== 'undefined' && document.visibilityState === 'hidden'
      ? 'hidden'
      : 'visible');
  const query: Record<string, string> = {
    action: 'boardSync',
    room: roomCode,
    roomId: roomCode,
    state: resolvedState,
  };
  if (deviceId && deviceId.trim()) {
    query.deviceId = deviceId.trim();
  }
  const url = buildGetUrl(gasUrl, query);
  return fetchJsonGet<BoardSyncResponse>(url);
}

export async function sendBoardStateHeartbeat(
  gasUrl: string,
  roomCode: string,
  screenState: 'visible' | 'hidden',
  deviceId?: string,
): Promise<void> {
  const cleanBase = gasUrl.trim();
  if (!cleanBase) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  try {
    const query: Record<string, string> = {
      action: 'boardSync',
      room: roomCode,
      roomId: roomCode,
      state: screenState,
    };
    if (deviceId && deviceId.trim()) {
      query.deviceId = deviceId.trim();
    }
    const url = buildGetUrl(cleanBase, query);
    await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
      keepalive: true,
    });
  } catch {
    // 화면 전환 중 네트워크 중단 시 무시
  }
}

export async function fetchAdminSync(
  gasUrl: string,
  authToken: string,
): Promise<AdminSyncResponse> {
  const url = buildGetUrl(gasUrl, { action: 'adminSync', authToken });
  return fetchJsonGet<AdminSyncResponse>(url);
}

export async function fetchAuditLogs(
  gasUrl: string,
  authToken: string,
  limit = 100,
): Promise<AuditLogsResponse> {
  const url = buildGetUrl(gasUrl, {
    action: 'getAuditLogs',
    authToken,
    limit: String(limit),
  });
  return fetchJsonGet<AuditLogsResponse>(url);
}

export async function fetchUsers(gasUrl: string, authToken: string): Promise<UsersResponse> {
  const url = buildGetUrl(gasUrl, { action: 'getUsers', authToken });
  return fetchJsonGet<UsersResponse>(url);
}

export async function saveUser(
  gasUrl: string,
  authToken: string,
  params: {
    isEdit: boolean;
    userId: string;
    name: string;
    department: string;
    pin?: string;
    role: UserRole;
    assignedRooms: string;
    active: boolean;
  },
) {
  return postJsonGas<{ ok: boolean; mode: string; version: string }>(gasUrl, {
    action: 'saveUser',
    authToken,
    ...params,
  });
}

export async function deleteUser(gasUrl: string, authToken: string, userId: string) {
  return postJsonGas<{ ok: boolean; userId: string; version: string }>(gasUrl, {
    action: 'deleteUser',
    authToken,
    userId,
  });
}

export async function createNotice(
  gasUrl: string,
  authToken: string,
  params: {
    type: NoticeType;
    target: string;
    title: string;
    content: string;
    expiresAt: string;
    scheduledAt?: string;
  },
) {
  return postJsonGas<{ ok: boolean; version: string; notice: import('../types').Notice }>(gasUrl, {
    action: 'createNotice',
    authToken,
    ...params,
  });
}

export async function updateNotice(
  gasUrl: string,
  authToken: string,
  params: {
    noticeId: string;
    type?: NoticeType;
    target: string;
    title: string;
    content: string;
    expiresAt: string;
  },
) {
  return postJsonGas<{ ok: boolean; version: string; notice: import('../types').Notice }>(gasUrl, {
    action: 'updateNotice',
    authToken,
    ...params,
  });
}

export async function toggleNotice(
  gasUrl: string,
  authToken: string,
  params: {
    noticeId: string;
    mode: 'toggle' | 'delete' | 'resend' | 'sendNow' | 'cancelSchedule';
    active?: boolean;
  },
) {
  return postJsonGas<{
    ok: boolean;
    version: string;
    mode: string;
    newNoticeId?: string;
    scheduledAt?: string;
  }>(gasUrl, {
    action: 'toggleNotice',
    authToken,
    ...params,
  });
}

export async function ackNotice(gasUrl: string, roomCode: string, noticeId: string) {
  return postJsonGas<{ ok: boolean; version: string; ackedAt: string }>(gasUrl, {
    action: 'ackNotice',
    roomCode,
    noticeId,
  });
}

export async function syncBoards(
  gasUrl: string,
  authToken: string,
  boards: ParsedBoardInput[],
  replaceAll = false,
) {
  return postJsonGas<{ ok: boolean; count: number; version: string }>(gasUrl, {
    action: 'syncBoards',
    authToken,
    boards,
    replaceAll,
  });
}

export async function deleteBoard(gasUrl: string, authToken: string, roomCode: string) {
  return postJsonGas<{ ok: boolean; version: string }>(gasUrl, {
    action: 'deleteBoard',
    authToken,
    roomCode,
  });
}

export async function updateDeviceRoom(
  gasUrl: string,
  authToken: string,
  params: {
    deviceId: string;
    roomId: string;
    deviceName?: string;
  },
) {
  return postJsonGas<{
    ok: boolean;
    device: RegisteredDevice;
    devices?: RegisteredDevice[];
    version: string;
  }>(gasUrl, {
    action: 'updateDeviceRoom',
    authToken,
    deviceId: params.deviceId.trim(),
    roomId: params.roomId.trim(),
    ...(params.deviceName !== undefined ? { deviceName: params.deviceName.trim() } : {}),
  });
}

export async function deleteRegisteredDevice(
  gasUrl: string,
  authToken: string,
  deviceId: string,
) {
  return postJsonGas<{ ok: boolean; deviceId: string; version: string }>(gasUrl, {
    action: 'deleteDevice',
    authToken,
    deviceId: deviceId.trim(),
  });
}

export async function unlockRoomPin(
  gasUrl: string,
  authToken: string,
  params: { roomId?: string; deviceId?: string },
) {
  return postJsonGas<{
    ok: boolean;
    message?: string;
    clearedCount?: number;
    version: string;
  }>(gasUrl, {
    action: 'unlockRoomPin',
    authToken,
    ...(params.deviceId?.trim() ? { deviceId: params.deviceId.trim() } : {}),
    ...(params.roomId?.trim() ? { roomId: params.roomId.trim() } : {}),
  });
}

export async function unlockAllPins(gasUrl: string, authToken: string) {
  return postJsonGas<{
    ok: boolean;
    message?: string;
    clearedCount?: number;
    version: string;
  }>(gasUrl, {
    action: 'unlockAllPins',
    authToken,
  });
}

export async function fetchClassMasterPin(gasUrl: string, authToken: string) {
  return postJsonGas<{
    ok: boolean;
    masterPin: string;
    classMasterPin?: string;
    version?: string;
  }>(gasUrl, {
    action: 'getClassMasterPin',
    authToken,
  });
}

export async function updateClassMasterPin(
  gasUrl: string,
  authToken: string,
  masterPin: string,
) {
  return postJsonGas<{
    ok: boolean;
    masterPin: string;
    classMasterPin?: string;
    message?: string;
    version: string;
  }>(gasUrl, {
    action: 'updateClassMasterPin',
    authToken,
    masterPin: masterPin.trim(),
  });
}

export async function triggerGlobalReload(gasUrl: string, authToken: string) {
  return postJsonGas<{
    ok: boolean;
    clientReloadToken: string;
    systemSettings?: SystemSettings;
    version: string;
  }>(gasUrl, {
    action: 'triggerGlobalReload',
    authToken,
  });
}

export async function expireDayNotices(gasUrl: string, authToken: string) {
  return postJsonGas<{ ok: boolean; count: number; version: string }>(gasUrl, {
    action: 'expireDayNotices',
    authToken,
  });
}

export async function updateSilentSettings(
  gasUrl: string,
  authToken: string,
  params: {
    examSilentMode?: boolean;
    scheduleAutoSilent?: boolean;
    keepScreenAwake?: boolean;
    classPeriods?: ClassPeriod[];
  },
) {
  return postJsonGas<{
    ok: boolean;
    systemSettings: SystemSettings;
    version: string;
  }>(gasUrl, {
    action: 'updateSilentSettings',
    authToken,
    ...params,
  });
}

export async function updateAutoExpireSchedule(
  gasUrl: string,
  authToken: string,
  params: {
    autoExpireEnabled: boolean;
    autoExpireSchedule: AutoExpireSchedule;
  },
) {
  return postJsonGas<{
    ok: boolean;
    systemSettings: SystemSettings;
    version: string;
  }>(gasUrl, {
    action: 'updateAutoExpireSchedule',
    authToken,
    ...params,
  });
}

export async function updateWidgetSettings(
  gasUrl: string,
  authToken: string,
  standbyWidgets: StandbyWidgetSettings,
) {
  const widgetOrder = serializeWidgetOrder(standbyWidgets.order);
  const selectedTheme = parseStandbyTheme(standbyWidgets.selectedTheme ?? standbyWidgets.theme);
  const autoThemeEnabled = Boolean(standbyWidgets.autoThemeEnabled);
  const themeMode = autoThemeEnabled ? 'auto' : 'manual';
  return postJsonGas<{
    ok: boolean;
    systemSettings: SystemSettings;
    version: string;
  }>(gasUrl, {
    action: 'updateWidgetSettings',
    authToken,
    standbyWidgets: {
      ...standbyWidgets,
      order: widgetOrder.split(',') as StandbyWidgetSettings['order'],
      theme: selectedTheme,
      selectedTheme,
      autoThemeEnabled,
    },
    neisEnabled: standbyWidgets.meal.enabled,
    neisOfficeCode: standbyWidgets.meal.officeCode,
    neisSchoolCode: standbyWidgets.meal.schoolCode,
    neisSchoolName: standbyWidgets.meal.schoolName,
    neisApiKey: standbyWidgets.meal.neisApiKey || '',
    widgetWeatherEnabled: standbyWidgets.weather.enabled,
    widgetMealEnabled: standbyWidgets.meal.enabled,
    timetableEnabled: standbyWidgets.timetable.enabled,
    ttimeApiUrl: standbyWidgets.timetable.apiUrl,
    widgetOrder,
    standbyTheme: selectedTheme,
    selectedTheme,
    autoThemeEnabled,
    themeMode,
  });
}

export async function updateNeisSettings(
  gasUrl: string,
  authToken: string,
  params: {
    neisOfficeCode: string;
    neisSchoolCode: string;
    neisApiKey?: string;
    schoolName?: string;
    mealEnabled?: boolean;
  },
) {
  return postJsonGas<{
    ok: boolean;
    systemSettings: SystemSettings;
    version: string;
  }>(gasUrl, {
    action: 'updateNeisSettings',
    authToken,
    ...params,
  });
}

export async function searchNeisSchoolsViaGas(
  gasUrl: string,
  schoolName: string,
  neisApiKey?: string,
) {
  const url = buildGetUrl(gasUrl, {
    action: 'neisSchoolSearch',
    query: schoolName.trim(),
    ...(neisApiKey?.trim() ? { key: neisApiKey.trim() } : {}),
  });
  return fetchJsonGet<{ ok: boolean; neisPayload: unknown }>(url);
}

export async function fetchNeisMealsViaGas(
  gasUrl: string,
  params: {
    officeCode: string;
    schoolCode: string;
    ymd: string;
    neisApiKey?: string;
  },
) {
  const url = buildGetUrl(gasUrl, {
    action: 'neisMealInfo',
    officeCode: params.officeCode.trim(),
    schoolCode: params.schoolCode.trim(),
    ymd: params.ymd,
    ...(params.neisApiKey?.trim() ? { key: params.neisApiKey.trim() } : {}),
  });
  return fetchJsonGet<{ ok: boolean; neisPayload: unknown }>(url);
}
