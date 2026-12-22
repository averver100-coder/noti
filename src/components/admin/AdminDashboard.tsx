import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Bell,
  GraduationCap,
  History,
  KeyRound,
  LayoutGrid,
  Link2,
  LogOut,
  Monitor,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ADMIN_POLL_INTERVAL_MS,
  DEFAULT_STANDBY_WIDGETS,
  DEFAULT_SYSTEM_SETTINGS,
  ROLE_LABELS,
  getStoredGasUrl,
  loadCachedAutoThemeEnabled,
  loadCachedSelectedTheme,
  loadCachedWidgetOrder,
  saveCachedPublicRooms,
  saveCachedStandbyTheme,
  saveCachedWidgetOrder,
  serializeWidgetOrder,
} from '../../constants/config';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSmartPolling } from '../../hooks/useSmartPolling';
import {
  GasApiError,
  approvePinReset,
  createNotice,
  deleteBoard,
  deleteRegisteredDevice,
  deleteUser,
  expireDayNotices,
  fetchAdminSync,
  fetchAuditLogs,
  fetchClassMasterPin,
  fetchUsers,
  rejectPinReset,
  saveUser,
  syncBoards,
  toggleNotice,
  triggerGlobalReload,
  unlockAllPins,
  unlockRoomPin,
  updateAutoExpireSchedule,
  updateClassMasterPin,
  updateDeviceRoom,
  updateSilentSettings,
  updateWidgetSettings,
} from '../../services/gasApi';
import type {
  AckLog,
  AuditLog,
  AuthSession,
  AuthUser,
  AutoExpireSchedule,
  BoardDevice,
  ClassPeriod,
  Notice,
  NoticeType,
  ParsedBoardInput,
  PinResetRequest,
  RegisteredDevice,
  StandbyWidgetSettings,
  SystemSettings,
  UserRole,
} from '../../types';
import { formatClockHMS } from '../../utils/date';
import { canUserManageNotice, canUserViewNotice } from '../../utils/noticePermission';
import { clearSession } from '../../utils/session';
import { NoticeOverlay } from '../classroom/NoticeOverlay';
import { BrandLogo } from '../common/BrandLogo';
import { ChangePinModal } from '../common/ChangePinModal';
import { Footer } from '../common/Footer';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { AuditLogTab } from './AuditLogTab';
import { AutoExpireScheduleCard } from './AutoExpireScheduleCard';
import { BoardConnectionBadge } from './BoardConnectionBadge';
import { BoardManagerTab } from './BoardManagerTab';
import { IPassSyncModal } from './IPassSyncModal';
import { LiveBoardPreview, type NoticeDraftPreview } from './LiveBoardPreview';
import { NoticeComposer } from './NoticeComposer';
import { NoticeHistoryList } from './NoticeHistoryList';
import { RemoteControlPanel } from './RemoteControlPanel';
import { StandbyWidgetSettingsCard } from './StandbyWidgetSettingsCard';
import { PinResetRequestsBanner } from './PinResetRequestsBanner';
import { UserManagerTab } from './UserManagerTab';

interface AdminDashboardProps {
  session: AuthSession;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
  onOpenGasSettings: () => void;
  onOpenSuperLogin?: () => void;
  onPreviewRoom: (roomCode: string) => void;
  onSwitchToHomeroom?: () => void;
  gasUrlVersion: number;
}

type AdminTab = 'notices' | 'boards' | 'remote' | 'widgets' | 'audit' | 'users';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  session,
  onUserUpdated,
  onLogout,
  onOpenGasSettings,
  onOpenSuperLogin,
  onPreviewRoom,
  onSwitchToHomeroom,
  gasUrlVersion,
}) => {
  const { token: authToken, user: currentUser } = session;
  const gasUrl = getStoredGasUrl();
  const isOnline = useOnlineStatus();

  const isSuperAdmin = currentUser.role === 'SUPER';
  const canManageBoards = isSuperAdmin || currentUser.role === 'ADMIN';
  const canManageRemoteControl = isSuperAdmin;
  const canManageWidgets = isSuperAdmin;
  const canViewAudit = isSuperAdmin;
  const canManageUsers = isSuperAdmin;
  const canOpenSettings = isSuperAdmin;
  const hasAssignedHomeroom =
    currentUser.role === 'ADMIN' &&
    currentUser.assignedRooms.some((r) => r.trim() !== '' && r.trim().toUpperCase() !== 'ALL');
  const canSwitchToHomeroom = Boolean(onSwitchToHomeroom && hasAssignedHomeroom);

  const [activeTab, setActiveTab] = useState<AdminTab>('notices');
  const [boards, setBoards] = useState<BoardDevice[]>([]);
  const [devices, setDevices] = useState<RegisteredDevice[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [ackLogs, setAckLogs] = useState<AckLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [pinResetRequests, setPinResetRequests] = useState<PinResetRequest[]>([]);
  const [lockedPinCount, setLockedPinCount] = useState<number>(0);
  const [classMasterPin, setClassMasterPin] = useState<string>('');
  const [classMasterPinLoading, setClassMasterPinLoading] = useState<boolean>(false);
  const [busyPinResetId, setBusyPinResetId] = useState<string | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    const cachedOrder = loadCachedWidgetOrder();
    const cachedSelectedTheme = loadCachedSelectedTheme();
    const cachedAutoTheme = loadCachedAutoThemeEnabled();
    return {
      ...DEFAULT_SYSTEM_SETTINGS,
      widgetOrder: serializeWidgetOrder(cachedOrder),
      standbyTheme: cachedSelectedTheme,
      selectedTheme: cachedSelectedTheme,
      autoThemeEnabled: cachedAutoTheme,
      themeMode: cachedAutoTheme ? 'auto' : 'manual',
      standbyWidgets: {
        ...DEFAULT_STANDBY_WIDGETS,
        order: cachedOrder,
        theme: cachedSelectedTheme,
        selectedTheme: cachedSelectedTheme,
        autoThemeEnabled: cachedAutoTheme,
      },
    };
  });
  const [auditLoading, setAuditLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isIPassModalOpen, setIsIPassModalOpen] = useState(false);
  const [isIPassSubmitting, setIsIPassSubmitting] = useState(false);

  const [draftPreview, setDraftPreview] = useState<NoticeDraftPreview>(() => ({
    type: currentUser.role === 'TEACHER' ? '일반안내' : '긴급공지',
    targetMode: currentUser.role === 'TEACHER' ? 'CUSTOM' : 'ALL',
    selectedRooms: currentUser.role === 'TEACHER' ? [...currentUser.assignedRooms] : [],
    manualRoomsInput: '',
    title: '',
    content: '',
  }));
  const [fullscreenPreviewRoom, setFullscreenPreviewRoom] = useState<string | null>(null);
  const [previewClock, setPreviewClock] = useState(() => formatClockHMS(new Date()));
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY =
        window.scrollY ||
        document.documentElement.scrollTop ||
        document.body.scrollTop ||
        0;
      setShowScrollTop(scrollY >= 300);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleScrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
    document.body.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // 권한에 맞지 않는 탭에 머물러 있거나 URL 해시로 직접 접근 시도 시 공지 탭으로 자동 복귀
  useEffect(() => {
    if (
      (activeTab === 'boards' && !canManageBoards) ||
      (activeTab === 'remote' && !canManageRemoteControl) ||
      (activeTab === 'widgets' && !canManageWidgets) ||
      (activeTab === 'audit' && !canViewAudit) ||
      (activeTab === 'users' && !canManageUsers)
    ) {
      setActiveTab('notices');
    }
  }, [
    activeTab,
    canManageBoards,
    canManageRemoteControl,
    canManageWidgets,
    canViewAudit,
    canManageUsers,
  ]);

  useEffect(() => {
    const syncTabFromHash = () => {
      const hash = window.location.hash.replace(/^#/, '').toLowerCase();
      if (!hash) return;
      if (hash === 'audit' && !canViewAudit) {
        setActiveTab('notices');
        try {
          window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
        } catch {
          // 무시
        }
      }
    };

    syncTabFromHash();
    window.addEventListener('hashchange', syncTabFromHash);
    return () => window.removeEventListener('hashchange', syncTabFromHash);
  }, [canViewAudit]);

  useEffect(() => {
    if (!fullscreenPreviewRoom) return;
    setPreviewClock(formatClockHMS(new Date()));
    const timer = window.setInterval(() => {
      setPreviewClock(formatClockHMS(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [fullscreenPreviewRoom]);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (err instanceof GasApiError && err.authRequired) {
        clearSession();
        showToast('error', err.message || '인증 세션이 만료되어 다시 로그인합니다.');
        onLogout();
        return true;
      }
      return false;
    },
    [onLogout, showToast],
  );

  const loadAdminData = useCallback(async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) {
      setErrorMsg('');
      return;
    }

    setLoading(true);
    try {
      const res = await fetchAdminSync(currentUrl, authToken);
      const effectiveUser = res.currentUser || {
        userId: currentUser.userId,
        name: currentUser.name,
        department: currentUser.department,
        role: currentUser.role,
      };
      if (res.currentUser) {
        onUserUpdated(res.currentUser);
      }
      const nextBoards = res.boards || [];
      setBoards(nextBoards);
      if (isSuperAdmin && Array.isArray(res.devices)) {
        setDevices(res.devices);
      } else if (!isSuperAdmin) {
        setDevices([]);
      }
      if (nextBoards.length > 0) {
        saveCachedPublicRooms(nextBoards);
      }
      const scopedNotices = (res.notices || []).filter((n) =>
        canUserViewNotice(n, effectiveUser),
      );
      setNotices(scopedNotices);
      setAckLogs(res.ackLogs || []);
      if (canViewAudit && Array.isArray(res.auditLogs)) {
        setAuditLogs(res.auditLogs);
      } else {
        setAuditLogs([]);
      }
      if (canManageUsers && Array.isArray(res.users)) {
        setUsers(res.users);
      } else {
        setUsers([]);
      }
      if (isSuperAdmin && Array.isArray(res.pinResetRequests)) {
        setPinResetRequests(res.pinResetRequests);
      } else if (!isSuperAdmin) {
        setPinResetRequests([]);
      }
      if (isSuperAdmin && typeof res.lockedPinCount === 'number') {
        setLockedPinCount(res.lockedPinCount);
      } else if (!isSuperAdmin) {
        setLockedPinCount(0);
      }
      if (res.systemSettings) {
        saveCachedWidgetOrder(
          res.systemSettings.widgetOrder ?? res.systemSettings.standbyWidgets?.order,
        );
        const serverSelectedTheme =
          res.systemSettings.selectedTheme ??
          res.systemSettings.standbyWidgets?.selectedTheme ??
          res.systemSettings.standbyWidgets?.theme ??
          res.systemSettings.standbyTheme;
        const serverAutoTheme =
          res.systemSettings.autoThemeEnabled !== undefined
            ? Boolean(res.systemSettings.autoThemeEnabled)
            : res.systemSettings.themeMode === 'auto'
              ? true
              : Boolean(res.systemSettings.standbyWidgets?.autoThemeEnabled);
        if (serverSelectedTheme !== undefined || res.systemSettings.autoThemeEnabled !== undefined) {
          saveCachedStandbyTheme(serverSelectedTheme, serverAutoTheme);
        }
        setSystemSettings(res.systemSettings);
      }
      setLastSyncAt(formatClockHMS(new Date()));
      setErrorMsg('');
    } catch (err) {
      if (handleAuthError(err)) return;
      setErrorMsg(err instanceof Error ? err.message : '데이터를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    canManageUsers,
    canViewAudit,
    currentUser.department,
    currentUser.name,
    currentUser.role,
    currentUser.userId,
    gasUrlVersion,
    handleAuthError,
    isSuperAdmin,
    onUserUpdated,
  ]);

  const loadAuditLogsOnly = useCallback(async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl || !canViewAudit) return;
    setAuditLoading(true);
    try {
      const res = await fetchAuditLogs(currentUrl, authToken, 100);
      setAuditLogs(res.auditLogs || []);
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '감사로그를 불러오지 못했습니다.');
    } finally {
      setAuditLoading(false);
    }
  }, [authToken, canViewAudit, handleAuthError, showToast]);

  const loadUsersOnly = useCallback(async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl || !canManageUsers) return;
    setUsersLoading(true);
    try {
      const res = await fetchUsers(currentUrl, authToken);
      setUsers(res.users || []);
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '교직원 목록을 불러오지 못했습니다.');
    } finally {
      setUsersLoading(false);
    }
  }, [authToken, canManageUsers, handleAuthError, showToast]);

  const loadClassMasterPin = useCallback(async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl || !isSuperAdmin) return;
    setClassMasterPinLoading(true);
    try {
      const res = await fetchClassMasterPin(currentUrl, authToken);
      const pin = String(res.masterPin ?? res.classMasterPin ?? '2026').trim();
      setClassMasterPin(pin || '2026');
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast(
        'error',
        err instanceof Error ? err.message : '교실 세팅 마스터키를 불러오지 못했습니다.',
      );
    } finally {
      setClassMasterPinLoading(false);
    }
  }, [authToken, handleAuthError, isSuperAdmin, showToast]);

  useEffect(() => {
    if (activeTab === 'boards' && isSuperAdmin) {
      void loadClassMasterPin();
    }
  }, [activeTab, isSuperAdmin, gasUrlVersion, loadClassMasterPin]);

  const { triggerManualSync } = useSmartPolling({
    enabled: Boolean(gasUrl),
    intervalMs: ADMIN_POLL_INTERVAL_MS,
    onPoll: loadAdminData,
  });

  const handleCreateNotice = async (payload: {
    type: NoticeType;
    target: string;
    title: string;
    content: string;
    expiresAt: string;
    scheduledAt?: string;
  }) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) {
      if (canOpenSettings) onOpenGasSettings();
      throw new Error('먼저 Google Apps Script 웹 앱 URL을 설정해 주세요.');
    }

    const tempId = `TEMP-${Date.now()}`;
    const actorLabel = currentUser.department
      ? `${currentUser.name} (${currentUser.department})`
      : currentUser.name;
    const optimisticNotice: Notice = {
      id: tempId,
      type: payload.type,
      target: payload.target,
      title: payload.title,
      content: payload.content,
      createdAt: new Date().toISOString(),
      expiresAt: payload.expiresAt,
      active: true,
      updatedAt: new Date().toISOString(),
      authorId: currentUser.userId,
      authorName: actorLabel,
      scheduledAt: payload.scheduledAt || '',
    };
    setNotices((prev) => [optimisticNotice, ...prev]);

    try {
      const res = await createNotice(currentUrl, authToken, payload);
      setNotices((prev) => prev.map((n) => (n.id === tempId ? res.notice : n)));
      showToast(
        'success',
        payload.scheduledAt
          ? '예약 공지가 등록되었습니다. 지정 시각이 되면 전자칠판에 자동 표출됩니다.'
          : '공지가 발송되어 교실 전자칠판에 즉시 전달됩니다.',
      );
      void loadAdminData();
    } catch (err) {
      setNotices((prev) => prev.filter((n) => n.id !== tempId));
      if (handleAuthError(err)) return;
      throw err;
    }
  };

  const handleToggleNotice = async (
    noticeId: string,
    mode: 'toggle' | 'delete' | 'resend' | 'sendNow' | 'cancelSchedule',
    active?: boolean,
  ) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;

    const targetNotice = notices.find((n) => n.id === noticeId);
    if (targetNotice && !canUserManageNotice(targetNotice, currentUser)) {
      showToast('error', '본인이 작성한 공지사항만 삭제하거나 종료할 수 있습니다.');
      return;
    }

    try {
      const res = await toggleNotice(currentUrl, authToken, { noticeId, mode, active });
      if (mode === 'delete') {
        setNotices((prev) => prev.filter((n) => n.id !== noticeId));
        showToast('success', '공지가 삭제되었습니다.');
      } else if (mode === 'resend') {
        showToast('success', '공지가 재발송되어 미확인 상태의 새 알림으로 전송되었습니다.');
      } else if (mode === 'sendNow') {
        const nowIso = res.scheduledAt || new Date().toISOString();
        setNotices((prev) =>
          prev.map((n) =>
            n.id === noticeId ? { ...n, active: true, scheduledAt: nowIso } : n,
          ),
        );
        showToast('success', '예약 공지가 즉시 발송으로 전환되어 전자칠판에 전달됩니다.');
      } else if (mode === 'cancelSchedule') {
        setNotices((prev) =>
          prev.map((n) => (n.id === noticeId ? { ...n, active: false } : n)),
        );
        showToast('success', '예약 발송이 취소되었습니다.');
      } else {
        setNotices((prev) =>
          prev.map((n) => (n.id === noticeId ? { ...n, active: Boolean(active) } : n)),
        );
        showToast('success', active ? '공지가 다시 활성화되었습니다.' : '공지가 조기 종료되었습니다.');
      }
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '요청 처리에 실패했습니다.');
    }
  };

  const handleSyncBoards = async (parsedBoards: ParsedBoardInput[], replaceAll: boolean) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) {
      if (canOpenSettings) onOpenGasSettings();
      return;
    }

    setIsIPassSubmitting(true);
    try {
      const res = await syncBoards(currentUrl, authToken, parsedBoards, replaceAll);
      showToast('success', `${res.count}개 전자칠판 단말기가 시트에 동기화되었습니다.`);
      await loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '단말기 동기화에 실패했습니다.');
    } finally {
      setIsIPassSubmitting(false);
    }
  };

  const handleDeleteBoard = async (roomCode: string) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      await deleteBoard(currentUrl, authToken, roomCode);
      setBoards((prev) => prev.filter((b) => b.roomCode !== roomCode));
      showToast('success', `${roomCode} 단말기가 삭제되었습니다.`);
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '삭제에 실패했습니다.');
    }
  };

  const handleUpdateDeviceRoom = async (
    deviceId: string,
    roomId: string,
    deviceName?: string,
  ) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      const res = await updateDeviceRoom(currentUrl, authToken, {
        deviceId,
        roomId,
        deviceName,
      });
      if (Array.isArray(res.devices)) {
        setDevices(res.devices);
      } else if (res.device) {
        setDevices((prev) =>
          prev.map((d) => (d.deviceId === deviceId ? res.device : d)),
        );
      }
      showToast(
        'success',
        '원격 학급 변경이 예약되었습니다. 단말기 다음 통신 시 자동 반영됩니다.',
      );
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      const message =
        err instanceof Error ? err.message : '원격 학급 변경에 실패했습니다.';
      showToast('error', message);
      throw err;
    }
  };

  const handleDeleteDevice = async (deviceId: string) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      await deleteRegisteredDevice(currentUrl, authToken, deviceId);
      setDevices((prev) => prev.filter((d) => d.deviceId !== deviceId));
      showToast('success', `등록 기기(${deviceId})가 목록에서 삭제되었습니다.`);
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '기기 삭제에 실패했습니다.');
    }
  };

  const handleUnlockRoomPin = async (params: {
    deviceId?: string;
    roomId?: string;
    label: string;
  }) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      await unlockRoomPin(currentUrl, authToken, {
        deviceId: params.deviceId,
        roomId: params.roomId,
      });
      if (params.deviceId) {
        setDevices((prev) =>
          prev.map((d) =>
            d.deviceId === params.deviceId
              ? { ...d, isLocked: false, failCount: 0, lockRemainingSec: 0 }
              : d,
          ),
        );
      }
      if (params.roomId && !params.deviceId) {
        setBoards((prev) =>
          prev.map((b) =>
            b.roomCode === params.roomId
              ? { ...b, isLocked: false, failCount: 0, lockRemainingSec: 0 }
              : b,
          ),
        );
        setDevices((prev) =>
          prev.map((d) =>
            d.roomId === params.roomId
              ? { ...d, isLocked: false, failCount: 0, lockRemainingSec: 0 }
              : d,
          ),
        );
      }
      setLockedPinCount((prev) => Math.max(0, prev - 1));
      showToast('success', `[${params.label}] PIN 잠금이 해제되었습니다.`);
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : 'PIN 잠금 해제에 실패했습니다.');
    }
  };

  const handleUnlockAllPins = async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      await unlockAllPins(currentUrl, authToken);
      setBoards((prev) =>
        prev.map((b) => ({ ...b, isLocked: false, failCount: 0, lockRemainingSec: 0 })),
      );
      setDevices((prev) =>
        prev.map((d) => ({ ...d, isLocked: false, failCount: 0, lockRemainingSec: 0 })),
      );
      setLockedPinCount(0);
      showToast('success', '모든 반/기기의 PIN 잠금이 해제되었습니다.');
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '전체 PIN 잠금 해제에 실패했습니다.');
    }
  };

  const handleUpdateClassMasterPin = async (newPin: string) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl || !isSuperAdmin) return;
    try {
      const res = await updateClassMasterPin(currentUrl, authToken, newPin);
      const saved = String(res.masterPin ?? res.classMasterPin ?? newPin).trim();
      setClassMasterPin(saved);
      showToast('success', '마스터키가 변경되었습니다. 다음 /class 인증부터 즉시 적용됩니다.');
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      const message =
        err instanceof Error ? err.message : '교실 세팅 마스터키 변경에 실패했습니다.';
      showToast('error', message);
      throw err;
    }
  };

  const handleSaveUser = async (payload: {
    isEdit: boolean;
    userId: string;
    name: string;
    department: string;
    pin?: string;
    role: UserRole;
    assignedRooms: string;
    active: boolean;
  }) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;

    try {
      await saveUser(currentUrl, authToken, payload);
      showToast(
        'success',
        payload.isEdit ? `${payload.name} 계정이 수정되었습니다.` : `${payload.name} 계정이 등록되었습니다.`,
      );
      await loadUsersOnly();
    } catch (err) {
      if (handleAuthError(err)) return;
      throw err;
    }
  };

  const handleDeleteUser = async (userId: string) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;

    try {
      await deleteUser(currentUrl, authToken, userId);
      setUsers((prev) => prev.filter((u) => u.userId !== userId));
      showToast('success', `교직원 계정(${userId})이 삭제되었습니다.`);
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '계정 삭제에 실패했습니다.');
    }
  };

  const handleTriggerGlobalReload = async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      const res = await triggerGlobalReload(currentUrl, authToken);
      if (res.systemSettings) {
        setSystemSettings(res.systemSettings);
      }
      showToast('success', '전 교실 전자칠판에 새로고침 신호를 전송했습니다. (최대 20초 이내 반영)');
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '원격 새로고침 신호 전송에 실패했습니다.');
    }
  };

  const handleExpireDayNotices = async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      const res = await expireDayNotices(currentUrl, authToken);
      showToast(
        'success',
        res.count > 0
          ? `당일 활성 일반 공지 ${res.count}건을 일괄 회수했습니다.`
          : '현재 회수할 당일 활성 일반 공지가 없습니다.',
      );
      await loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '활성 일반 공지 일괄 회수에 실패했습니다.');
    }
  };

  const handleUpdateSilentSettings = async (patch: {
    examSilentMode?: boolean;
    scheduleAutoSilent?: boolean;
    keepScreenAwake?: boolean;
    classPeriods?: ClassPeriod[];
  }) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      const res = await updateSilentSettings(currentUrl, authToken, patch);
      if (res.systemSettings) {
        setSystemSettings(res.systemSettings);
      }
      if (patch.classPeriods) {
        showToast('success', `정규 수업 시정표(${patch.classPeriods.length}개 교시)가 저장되었습니다.`);
      } else if (patch.examSilentMode !== undefined) {
        showToast(
          'success',
          patch.examSilentMode
            ? '시험 기간 전체 무음 모드가 켜졌습니다. (긴급공지 포함 무음)'
            : '시험 기간 전체 무음 모드가 해제되었습니다.',
        );
      } else if (patch.scheduleAutoSilent !== undefined) {
        showToast(
          'success',
          patch.scheduleAutoSilent
            ? '정규 수업 시간 일반 공지 자동 무음이 켜졌습니다.'
            : '정규 수업 시간 자동 무음이 해제되었습니다.',
        );
      } else if (patch.keepScreenAwake !== undefined) {
        showToast(
          'success',
          patch.keepScreenAwake
            ? '전 교실 화면 꺼짐 방지(Wake Lock)가 활성화되었습니다. (최대 20초 이내 적용)'
            : '전 교실 화면 꺼짐 방지(Wake Lock)가 해제되어 기기 절전 설정을 따릅니다.',
        );
      }
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '원격 제어 설정 저장에 실패했습니다.');
      throw err;
    }
  };

  const handleUpdateAutoExpireSchedule = async (params: {
    autoExpireEnabled: boolean;
    autoExpireSchedule: AutoExpireSchedule;
  }) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      const res = await updateAutoExpireSchedule(currentUrl, authToken, params);
      if (res.systemSettings) {
        setSystemSettings(res.systemSettings);
      }
      showToast(
        'success',
        params.autoExpireEnabled
          ? '요일별 자동 공지 회수 스케줄이 저장되었습니다.'
          : '요일별 자동 공지 회수 기능이 꺼진 상태로 저장되었습니다.',
      );
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '자동 공지 회수 스케줄 저장에 실패했습니다.');
      throw err;
    }
  };

  const handleUpdateWidgetSettings = async (standbyWidgets: StandbyWidgetSettings) => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) return;
    try {
      const res = await updateWidgetSettings(currentUrl, authToken, standbyWidgets);
      saveCachedWidgetOrder(
        res.systemSettings?.widgetOrder ??
          res.systemSettings?.standbyWidgets?.order ??
          standbyWidgets.order,
      );
      const savedSelectedTheme =
        res.systemSettings?.selectedTheme ??
        res.systemSettings?.standbyWidgets?.selectedTheme ??
        res.systemSettings?.standbyWidgets?.theme ??
        standbyWidgets.selectedTheme ??
        standbyWidgets.theme;
      const savedAutoTheme =
        res.systemSettings?.autoThemeEnabled !== undefined
          ? Boolean(res.systemSettings.autoThemeEnabled)
          : Boolean(standbyWidgets.autoThemeEnabled);
      saveCachedStandbyTheme(savedSelectedTheme, savedAutoTheme);
      if (res.systemSettings) {
        setSystemSettings(res.systemSettings);
      }
      showToast(
        'success',
        '전 교실 대기 화면 위젯 설정이 저장되었습니다. (최대 20초 이내 일괄 반영)',
      );
      void loadAdminData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '대기 화면 위젯 설정 저장에 실패했습니다.');
      throw err;
    }
  };

  const effectiveDisplayRole: UserRole = currentUser.role;

  const roleBadgeColor =
    effectiveDisplayRole === 'SUPER'
      ? 'border-rose-200 bg-rose-50 text-rose-700'
      : effectiveDisplayRole === 'ADMIN'
        ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900 overflow-x-clip">
      {/* 좌측 다크 슬레이트 고정(sticky) 네비게이션 사이드바 */}
      <aside className="w-full lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#0F172A] text-slate-100 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div className="p-5 flex-1 lg:overflow-y-auto">
          <div className="flex items-center justify-between lg:block">
            <BrandLogo sizeClass="h-10 sm:h-11" />
            <p className="hidden lg:block mt-2 text-xs text-slate-400">
              {isSuperAdmin ? '시스템 최고관리 · 통합 관제' : '학교 공지 발송 및 현황 관리'}
            </p>
          </div>

          <nav className="mt-5 flex flex-wrap lg:flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('notices')}
              className={`flex flex-1 lg:flex-none items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'notices'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Bell className="h-4 w-4 shrink-0" />
              공지 발송 및 현황
            </button>

            {canManageBoards && (
              <button
                type="button"
                onClick={() => setActiveTab('boards')}
                className={`flex flex-1 lg:flex-none items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'boards'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Monitor className="h-4 w-4 shrink-0" />
                전자칠판 &amp; IP 관리
              </button>
            )}

            {canManageRemoteControl && (
              <button
                type="button"
                onClick={() => setActiveTab('remote')}
                className={`flex flex-1 lg:flex-none items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'remote'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0" />
                원격 제어 · 알림음 · 회수
              </button>
            )}

            {canManageWidgets && (
              <button
                type="button"
                onClick={() => setActiveTab('widgets')}
                className={`flex flex-1 lg:flex-none items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'widgets'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-4 w-4 shrink-0" />
                위젯 · 급식 연동 설정
              </button>
            )}

            {canViewAudit && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('audit');
                  void loadAuditLogsOnly();
                }}
                className={`flex flex-1 lg:flex-none items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'audit'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <History className="h-4 w-4 shrink-0" />
                감사로그
              </button>
            )}

            {canManageUsers && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('users');
                  void loadUsersOnly();
                }}
                className={`flex flex-1 lg:flex-none items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'users'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" />
                <span className="flex-1 text-left">교직원 권한 관리</span>
                {isSuperAdmin && pinResetRequests.length > 0 && (
                  <span className="rounded-full bg-rose-500 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                    {pinResetRequests.length}
                  </span>
                )}
              </button>
            )}
          </nav>
        </div>

        {(canSwitchToHomeroom || canOpenSettings) && (
          <div className="flex flex-wrap lg:flex-col gap-2.5 border-t border-slate-800 px-5 py-3.5 lg:p-5 shrink-0">
            {canSwitchToHomeroom && onSwitchToHomeroom && (
              <button
                type="button"
                onClick={onSwitchToHomeroom}
                className="flex items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 hover:text-white transition-colors cursor-pointer"
              >
                <GraduationCap className="h-4 w-4 text-emerald-400 shrink-0" />
                담임 전용 모드 (/my)
              </button>
            )}
            {canOpenSettings && (
              <button
                type="button"
                onClick={onOpenGasSettings}
                className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <Link2 className="h-4 w-4 text-sky-400 shrink-0" />
                GAS 연동 및 Code.gs
              </button>
            )}
          </div>
        )}
      </aside>

      {/* 우측 메인 콘텐츠 영역 */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* 상단 헤더 */}
        <header className="relative z-30 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 py-4">
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900">
              {activeTab === 'notices'
                ? '공지 발송 및 실시간 확인 현황'
                : activeTab === 'boards'
                  ? '전자칠판 단말기 & IP 관리'
                  : activeTab === 'remote'
                    ? '전 교실 원격 제어 · 알림음 · 자동 회수'
                    : activeTab === 'widgets'
                      ? '대기화면 위젯 · NEIS 급식 연동 설정'
                      : activeTab === 'audit'
                        ? '관리자 활동 감사로그'
                        : '교직원 계정 및 권한 관리'}
            </h1>
            <p className="text-xs text-slate-500">
              {lastSyncAt
                ? `최근 동기화 ${lastSyncAt} · 20초 간격 자동 갱신`
                : 'Google Sheets 실시간 연동 대시보드'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0 max-w-full">
            {/* 실시간 전자칠판 연결 현황 뱃지 & 빠른 조회 팝오버 */}
            <BoardConnectionBadge
              boards={boards}
              userRole={effectiveDisplayRole}
              loading={loading}
              disabled={!gasUrl}
              onRefresh={() => void triggerManualSync()}
            />

            {/* 로그인된 교직원 배지 */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
              <ShieldCheck className="h-4 w-4 text-sky-600 shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-slate-900">{currentUser.name} 선생님</span>
                {currentUser.department && (
                  <span className="ml-1 text-slate-500">({currentUser.department})</span>
                )}
              </div>
              <span
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${roleBadgeColor}`}
              >
                {ROLE_LABELS[effectiveDisplayRole].label}
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                !isOnline || errorMsg
                  ? 'text-rose-600'
                  : gasUrl
                    ? 'text-emerald-600'
                    : 'text-amber-600'
              }`}
            >
              {!isOnline || errorMsg ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              {!isOnline
                ? '오프라인'
                : errorMsg
                  ? '연결 오류'
                  : gasUrl
                    ? 'GAS 연결됨'
                    : 'GAS 미설정'}
            </span>

            <button
              type="button"
              disabled={!gasUrl || loading}
              onClick={() => void triggerManualSync()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>

            <PWAInstallButton variant="light" />

            <button
              type="button"
              onClick={() => setIsChangePinOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#14325C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-500" />
              PIN 변경
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              사용자 변경
            </button>
          </div>
        </header>

        {/* 메인 뷰포트 */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 mx-auto w-full max-w-7xl space-y-6">
          {isSuperAdmin && pinResetRequests.length > 0 && (
            <PinResetRequestsBanner
              requests={pinResetRequests}
              busyId={busyPinResetId}
              onApprove={(req) => {
                void (async () => {
                  const currentUrl = getStoredGasUrl();
                  if (!currentUrl) return;
                  setBusyPinResetId(req.id);
                  try {
                    await approvePinReset(currentUrl, authToken, req.id);
                    setPinResetRequests((prev) => prev.filter((item) => item.id !== req.id));
                    showToast(
                      'success',
                      `${req.name} 선생님의 PIN 번호가 초기화되었습니다. 재접속 시 새 4자리 PIN을 등록할 수 있습니다.`,
                    );
                    void loadAdminData();
                  } catch (err) {
                    if (handleAuthError(err)) return;
                    showToast(
                      'error',
                      err instanceof Error ? err.message : 'PIN 초기화 승인에 실패했습니다.',
                    );
                  } finally {
                    setBusyPinResetId(null);
                  }
                })();
              }}
              onReject={(req) => {
                void (async () => {
                  const currentUrl = getStoredGasUrl();
                  if (!currentUrl) return;
                  setBusyPinResetId(req.id);
                  try {
                    await rejectPinReset(currentUrl, authToken, req.id);
                    setPinResetRequests((prev) => prev.filter((item) => item.id !== req.id));
                    showToast('success', `${req.name} 선생님의 PIN 초기화 요청을 반려했습니다.`);
                    void loadAdminData();
                  } catch (err) {
                    if (handleAuthError(err)) return;
                    showToast(
                      'error',
                      err instanceof Error ? err.message : 'PIN 초기화 반려에 실패했습니다.',
                    );
                  } finally {
                    setBusyPinResetId(null);
                  }
                })();
              }}
            />
          )}

          {!gasUrl && canOpenSettings && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <h2 className="text-sm font-bold">Google Apps Script(GAS) 연동이 필요합니다</h2>
                  <p className="mt-1 text-xs text-amber-800">
                    Google Sheets에 <code className="font-mono">Code.gs</code>를 배포한 뒤 생성된 웹 앱 URL을 입력해 주세요.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGasSettings}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500 whitespace-nowrap shrink-0 cursor-pointer"
              >
                GAS 연동 설정 및 코드 보기
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              <span>{errorMsg}</span>
              {canOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenGasSettings}
                  className="font-bold underline cursor-pointer whitespace-nowrap"
                >
                  연동 설정 확인
                </button>
              )}
            </div>
          )}

          {activeTab === 'notices' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-6">
                  <NoticeComposer
                    currentUser={currentUser}
                    boards={boards}
                    disabled={!gasUrl}
                    onDraftChange={setDraftPreview}
                    onSubmit={handleCreateNotice}
                  />
                </div>
                <div className="lg:col-span-6 lg:sticky lg:top-6 lg:self-start">
                  <LiveBoardPreview
                    draft={draftPreview}
                    boards={boards}
                    onOpenFullscreen={(resolvedRoom) => setFullscreenPreviewRoom(resolvedRoom)}
                  />
                </div>
              </div>

              <NoticeHistoryList
                currentUser={currentUser}
                notices={notices}
                boards={boards}
                ackLogs={ackLogs}
                loading={loading}
                onToggleNotice={handleToggleNotice}
              />
            </div>
          ) : activeTab === 'boards' && canManageBoards ? (
            <BoardManagerTab
              boards={boards}
              devices={devices}
              lockedPinCount={lockedPinCount}
              loading={loading}
              isSuperAdmin={isSuperAdmin}
              onRefresh={() => void triggerManualSync()}
              onOpenIPassModal={() => setIsIPassModalOpen(true)}
              onDeleteBoard={handleDeleteBoard}
              onUpdateDeviceRoom={handleUpdateDeviceRoom}
              onDeleteDevice={handleDeleteDevice}
              onUnlockRoomPin={handleUnlockRoomPin}
              onUnlockAllPins={handleUnlockAllPins}
              classMasterPin={classMasterPin}
              classMasterPinLoading={classMasterPinLoading}
              onRefreshClassMasterPin={loadClassMasterPin}
              onUpdateClassMasterPin={handleUpdateClassMasterPin}
              onPreviewRoom={onPreviewRoom}
            />
          ) : activeTab === 'remote' && canManageRemoteControl ? (
            <div className="space-y-6">
              <RemoteControlPanel
                settings={systemSettings}
                isSuperAdmin={isSuperAdmin}
                disabled={!gasUrl}
                onTriggerGlobalReload={handleTriggerGlobalReload}
                onExpireDayNotices={handleExpireDayNotices}
                onUpdateSilentSettings={handleUpdateSilentSettings}
              />
              <AutoExpireScheduleCard
                settings={systemSettings}
                disabled={!gasUrl}
                onSave={handleUpdateAutoExpireSchedule}
              />
            </div>
          ) : activeTab === 'widgets' && canManageWidgets ? (
            <StandbyWidgetSettingsCard
              settings={systemSettings}
              disabled={!gasUrl}
              onSave={handleUpdateWidgetSettings}
              onToggleWakeLock={(nextAwake) =>
                handleUpdateSilentSettings({ keepScreenAwake: nextAwake })
              }
            />
          ) : activeTab === 'audit' && canViewAudit ? (
            <AuditLogTab
              auditLogs={auditLogs}
              boards={boards}
              loading={auditLoading || loading}
              onRefresh={() => void loadAuditLogsOnly()}
            />
          ) : activeTab === 'users' && canManageUsers ? (
            <UserManagerTab
              users={users}
              boards={boards}
              currentUserId={currentUser.userId}
              loading={usersLoading || loading}
              onRefresh={() => void loadUsersOnly()}
              onSaveUser={handleSaveUser}
              onDeleteUser={handleDeleteUser}
            />
          ) : null}
        </main>

        <Footer
          variant="light"
          onOpenSuperLogin={isSuperAdmin ? undefined : onOpenSuperLogin}
        />
      </div>

      {/* 우측 하단 맨 위로(TOP) 이동 플로팅 버튼 */}
      <button
        type="button"
        onClick={handleScrollToTop}
        aria-label="맨 위로 이동"
        title="맨 위로 이동"
        aria-hidden={!showScrollTop}
        tabIndex={showScrollTop ? 0 : -1}
        className={`fixed bottom-6 right-6 z-40 bg-[#14325C] hover:bg-[#1e467d] text-white border border-[#C8A96A]/60 shadow-lg rounded-full px-4 py-3 flex items-center gap-1.5 font-bold text-sm transition-all duration-200 active:scale-95 cursor-pointer ${
          showScrollTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <ArrowUp className="h-4 w-4 text-[#C8A96A]" />
        <span>TOP</span>
      </button>

      {/* 토스트 알림 */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-3 text-xs font-bold text-white shadow-xl ${
            toast.type === 'success' ? 'bg-slate-900' : 'bg-rose-600'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* IPass 일괄 등록 모달 (SUPER 전용) */}
      {isSuperAdmin && (
        <IPassSyncModal
          isOpen={isIPassModalOpen}
          isSubmitting={isIPassSubmitting}
          onClose={() => setIsIPassModalOpen(false)}
          onSync={handleSyncBoards}
        />
      )}

      {/* 전체화면 전자칠판 실시간 미리보기 팝업 */}
      {fullscreenPreviewRoom !== null && (
        <NoticeOverlay
          previewMode
          liveClockText={previewClock}
          notice={{
            id: 'PREVIEW-LIVE',
            type: draftPreview.type,
            target:
              draftPreview.targetMode === 'ALL'
                ? 'ALL'
                : draftPreview.selectedRooms.join(',') || 'PREVIEW',
            title: draftPreview.title.trim() || '공지 제목이 이곳에 표시됩니다',
            content:
              draftPreview.content.trim() ||
              '입력하시는 상세 공지 내용이 전자칠판 화면에 실시간으로 반영됩니다.\n교실 뒷자리에서도 한눈에 읽을 수 있는 고대비 타이포그래피가 적용됩니다.',
            createdAt: new Date().toISOString(),
            expiresAt: '',
            active: true,
            updatedAt: new Date().toISOString(),
          }}
          queueIndex={0}
          queueTotal={1}
          roomDisplayName={fullscreenPreviewRoom}
          isSubmitting={false}
          soundEnabled={false}
          onAcknowledge={() => setFullscreenPreviewRoom(null)}
        />
      )}

      {/* 개인 PIN 4자리 변경 모달 */}
      <ChangePinModal
        isOpen={isChangePinOpen}
        authToken={authToken}
        userId={currentUser.userId}
        userName={currentUser.name}
        onClose={() => setIsChangePinOpen(false)}
        onAuthError={handleAuthError}
        onSuccess={() => {
          setIsChangePinOpen(false);
          showToast('success', '개인 PIN 번호가 성공적으로 변경되었습니다.');
        }}
      />
    </div>
  );
};
