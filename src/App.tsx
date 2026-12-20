/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { GasSettingsModal } from './components/admin/GasSettingsModal';
import { PinLockScreen } from './components/admin/PinLockScreen';
import { SuperAdminAuthModal } from './components/admin/SuperAdminAuthModal';
import { ClassroomView } from './components/classroom/ClassroomView';
import { DeviceRoomSetup } from './components/classroom/DeviceRoomSetup';
import { StaffStartScreen } from './components/common/StaffStartScreen';
import { HomeroomDashboard } from './components/homeroom/HomeroomDashboard';
import {
  clearFixedRoom,
  getFixedRoom,
  getFixedRoomName,
  getStoredGasUrl,
  saveFixedRoom,
  STORAGE_KEYS,
} from './constants/config';
import { logoutUser } from './services/gasApi';
import type { AuthSession, AuthUser } from './types';
import { formatClassName } from './utils/room';
import { clearSession, getSavedSession, saveSession } from './utils/session';

type AppViewMode =
  | 'hub'
  | 'setup'
  | 'classroom'
  | 'login_my'
  | 'login_admin'
  | 'homeroom'
  | 'admin';

function readRoomFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim();
  } catch {
    return '';
  }
}

function readNormalizedPath(): string {
  try {
    const raw = window.location.pathname.replace(/\/+$/, '');
    return raw || '/';
  } catch {
    return '/';
  }
}

function navigateBrowserPath(path: string, replace = false): void {
  try {
    const url = new URL(window.location.href);
    url.pathname = path;
    url.searchParams.delete('room');
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    if (replace) {
      window.history.replaceState({}, '', nextUrl);
    } else {
      window.history.pushState({}, '', nextUrl);
    }
  } catch {
    // 무시
  }
}

function resolveRouteState(): {
  viewMode: AppViewMode;
  activeRoomCode: string;
  activeRoomName: string;
  authSession: AuthSession | null;
} {
  // ?gas= 파라미터가 함께 들어온 경우 초기화 실행
  getStoredGasUrl();

  const savedSession = getSavedSession();
  const path = readNormalizedPath();

  // 1순위: URL에 ?room=... 파라미터가 있는 경우 → 우선 적용 + localStorage 자동 고정
  const urlRoom = readRoomFromUrl();
  if (urlRoom) {
    const existingFixed = getFixedRoom();
    const existingName = existingFixed === urlRoom ? getFixedRoomName() : '';
    saveFixedRoom(urlRoom, existingName || undefined);
    return {
      viewMode: 'classroom',
      activeRoomCode: urlRoom,
      activeRoomName: existingName,
      authSession: savedSession,
    };
  }

  // 명시적 경로 분기: /my (담임 전용 모드)
  if (path === '/my' || path.startsWith('/my/')) {
    return {
      viewMode: savedSession ? 'homeroom' : 'login_my',
      activeRoomCode: '',
      activeRoomName: '',
      authSession: savedSession,
    };
  }

  // 명시적 경로 분기: /admin (교감·부장·관리자 통합 관제 모드)
  if (path === '/admin' || path.startsWith('/admin/')) {
    if (savedSession) {
      if (savedSession.user.role === 'TEACHER') {
        navigateBrowserPath('/my', true);
        return {
          viewMode: 'homeroom',
          activeRoomCode: '',
          activeRoomName: '',
          authSession: savedSession,
        };
      }
      return {
        viewMode: 'admin',
        activeRoomCode: '',
        activeRoomName: '',
        authSession: savedSession,
      };
    }
    return {
      viewMode: 'login_admin',
      activeRoomCode: '',
      activeRoomName: '',
      authSession: null,
    };
  }

  // 2순위: localStorage에 교실 코드(noti_classroom_id)가 저장된 교실 기기 → 루트(/) 또는 /class 접속 시 항상 전자칠판 실행
  const fixedRoom = getFixedRoom();
  if (fixedRoom) {
    if (path === '/class' || path.startsWith('/class/') || path === '/setup' || path.startsWith('/setup/')) {
      navigateBrowserPath('/', true);
    }
    return {
      viewMode: 'classroom',
      activeRoomCode: fixedRoom,
      activeRoomName: getFixedRoomName(),
      authSession: savedSession,
    };
  }

  // 명시적 경로 분기: /class (또는 기존 /setup 호환) → 교실 전자칠판 초기 세팅 화면
  if (path === '/class' || path.startsWith('/class/') || path === '/setup' || path.startsWith('/setup/')) {
    return {
      viewMode: 'setup',
      activeRoomCode: '',
      activeRoomName: '',
      authSession: savedSession,
    };
  }

  // 3순위: localStorage에 로그인된 교직원 세션(noti_user)이 있는 경우 → 권한에 맞는 화면으로 즉시 자동 진입
  if (savedSession) {
    if (savedSession.user.role === 'TEACHER') {
      navigateBrowserPath('/my', true);
      return {
        viewMode: 'homeroom',
        activeRoomCode: '',
        activeRoomName: '',
        authSession: savedSession,
      };
    }
    navigateBrowserPath('/admin', true);
    return {
      viewMode: 'admin',
      activeRoomCode: '',
      activeRoomName: '',
      authSession: savedSession,
    };
  }

  // 4순위: 일반 교직원 PC/모바일 최초 접속 → 성함 단일 입력 시작 화면
  return {
    viewMode: 'hub',
    activeRoomCode: '',
    activeRoomName: '',
    authSession: null,
  };
}

export default function App() {
  const [initialState] = useState(resolveRouteState);
  const [viewMode, setViewMode] = useState<AppViewMode>(initialState.viewMode);
  const [activeRoomCode, setActiveRoomCode] = useState<string>(initialState.activeRoomCode);
  const [activeRoomName, setActiveRoomName] = useState<string>(initialState.activeRoomName);
  const [isPreviewRoom, setIsPreviewRoom] = useState<boolean>(false);
  const [remoteRoomToast, setRemoteRoomToast] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession | null>(initialState.authSession);
  const [isGasModalOpen, setIsGasModalOpen] = useState(false);
  const [isSuperAuthModalOpen, setIsSuperAuthModalOpen] = useState(false);
  const [gasUrlVersion, setGasUrlVersion] = useState(0);

  useEffect(() => {
    const handlePopState = () => {
      const next = resolveRouteState();
      setViewMode(next.viewMode);
      setActiveRoomCode(next.activeRoomCode);
      setActiveRoomName(next.activeRoomName);
      setIsPreviewRoom(false);
      setAuthSession(next.authSession);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // 7일 만료 시각 경과 또는 타 탭 로그아웃 감지 시 즉시 세션 정리 후 로그인 화면 복귀
  useEffect(() => {
    if (!authSession) return;

    const verifyActiveSession = () => {
      const latest = getSavedSession();
      if (!latest) {
        clearSession();
        setAuthSession(null);
        if (viewMode === 'admin' || viewMode === 'homeroom') {
          navigateBrowserPath('/', true);
          setViewMode('hub');
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verifyActiveSession();
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.STAFF_SESSION || e.key === null) {
        verifyActiveSession();
      }
    };

    window.addEventListener('focus', verifyActiveSession);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('focus', verifyActiveSession);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [authSession, viewMode]);

  // 담임선생님 전용 (/my) 전환
  const handleSelectHomeroomTrack = useCallback(() => {
    navigateBrowserPath('/my');
    setActiveRoomCode('');
    setActiveRoomName('');
    setViewMode(authSession ? 'homeroom' : 'login_my');
  }, [authSession]);

  // 교감·부장·관리자 통합 관제 (/admin) 전환
  const handleSelectAdminTrack = useCallback(() => {
    if (authSession && authSession.user.role === 'TEACHER') {
      navigateBrowserPath('/my');
      setViewMode('homeroom');
      return;
    }
    navigateBrowserPath('/admin');
    setActiveRoomCode('');
    setActiveRoomName('');
    setViewMode(authSession ? 'admin' : 'login_admin');
  }, [authSession]);

  // /class 설정 화면에서 교직원 시작 화면(/)으로 이동
  const handleOpenStaffStart = useCallback(() => {
    setActiveRoomCode('');
    setActiveRoomName('');
    if (authSession) {
      if (authSession.user.role === 'TEACHER') {
        navigateBrowserPath('/my');
        setViewMode('homeroom');
      } else {
        navigateBrowserPath('/admin');
        setViewMode('admin');
      }
      return;
    }
    navigateBrowserPath('/');
    setViewMode('hub');
  }, [authSession]);

  // 단말기 초기 설정 화면(/class)에서 교실을 선택·고정 → 즉시 전자칠판 대기 화면으로 전환
  const handleSelectFixedRoom = useCallback((roomCode: string, roomName: string) => {
    const cleanCode = roomCode.trim();
    const cleanName = roomName.trim();
    saveFixedRoom(cleanCode, cleanName);
    navigateBrowserPath('/', true);
    setActiveRoomCode(cleanCode);
    setActiveRoomName(cleanName);
    setIsPreviewRoom(false);
    setViewMode('classroom');
  }, []);

  // 관리자에 의해 단말기 할당 학급이 원격 변경된 경우 PIN 재입력·수동 새로고침 없이 자동 반영
  const handleRemoteRoomChanged = useCallback((newRoomCode: string, newRoomName: string) => {
    const cleanCode = newRoomCode.trim();
    if (!cleanCode) return;
    const formattedName = formatClassName((newRoomName || cleanCode).trim());
    saveFixedRoom(cleanCode, formattedName);

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.set('room', cleanCode);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // 무시
    }

    setIsPreviewRoom(false);
    setActiveRoomCode(cleanCode);
    setActiveRoomName(formattedName);
    setRemoteRoomToast(`관리자에 의해 교실 설정이 ${formattedName}으로 원격 변경되었습니다.`);
    setViewMode('classroom');
  }, []);

  // 전자칠판에서 잠금 해제 후 고정 교실 초기화 → /class 초기 설정 화면으로 복귀
  const handleResetFixedRoom = useCallback(() => {
    clearFixedRoom();
    navigateBrowserPath('/class', true);
    setActiveRoomCode('');
    setActiveRoomName('');
    setIsPreviewRoom(false);
    setViewMode('setup');
  }, []);

  // 관리자 대시보드 / 로그인 화면에서 특정 교실 미리보기 열기 (실제 기기 ID 미전송)
  const handlePreviewRoom = useCallback((targetRoom: string) => {
    const cleanRoom = targetRoom.trim();
    if (!cleanRoom) return;
    setIsPreviewRoom(true);
    setActiveRoomCode(cleanRoom);
    setActiveRoomName('');
    setViewMode('classroom');
  }, []);

  // 성함 단일 입력 시작 화면(/)에서 교직원 확인 완료 시 권한에 따라 자동 라우팅
  const handleResolvedStartSession = useCallback((session: AuthSession) => {
    const saved = saveSession(
      { ...session, portalMode: 'school' },
      { persist: session.persist ?? true },
    );
    setAuthSession(saved);
    setActiveRoomCode('');
    setActiveRoomName('');

    if (saved.user.role === 'TEACHER') {
      navigateBrowserPath('/my', true);
      setViewMode('homeroom');
      return;
    }

    navigateBrowserPath('/admin', true);
    setViewMode('admin');
  }, []);

  // 일반 트랙(/my, /admin 카드) 로그인 성공 시 권한 및 진입 트랙에 따라 자동 분기
  const handleLoginSuccess = useCallback((session: AuthSession, track: 'my' | 'admin') => {
    const saved = saveSession(
      { ...session, portalMode: 'school' },
      { persist: session.persist ?? true },
    );
    setAuthSession(saved);

    // TEACHER 등급은 어떤 경로로 로그인하든 항상 담임 전용(/my) 뷰로 진입
    if (saved.user.role === 'TEACHER') {
      navigateBrowserPath('/my', true);
      setViewMode('homeroom');
      return;
    }

    // /my 경로로 로그인한 담당호실 보유 교사(또는 SUPER/ADMIN)는 담임 전용 뷰 실행
    if (track === 'my') {
      navigateBrowserPath('/my', true);
      setViewMode('homeroom');
      return;
    }

    // /admin 경로(교감선생님·부장선생님 카드)로 로그인 시 학교 관리자 공지·현황 화면 실행
    navigateBrowserPath('/admin', true);
    setViewMode('admin');
  }, []);

  // 푸터 자물쇠 아이콘 → 시스템 최고관리자(SUPER) 전용 인증 성공 시 전체 시스템 관리 화면 진입
  const handleSuperLoginSuccess = useCallback((session: AuthSession) => {
    const saved = saveSession(
      { ...session, portalMode: 'system' },
      { persist: session.persist ?? true },
    );
    setAuthSession(saved);
    setIsSuperAuthModalOpen(false);
    navigateBrowserPath('/admin', true);
    setActiveRoomCode('');
    setActiveRoomName('');
    setViewMode('admin');
  }, []);

  const handleUserUpdated = useCallback((updatedUser: AuthUser) => {
    setAuthSession((prev) => {
      if (!prev) return prev;
      return saveSession(
        { ...prev, user: updatedUser },
        { persist: prev.persist ?? true, preserveExpiresAt: true },
      );
    });
  }, []);

  // [사용자 변경] / 로그아웃 → localStorage·sessionStorage 세션 즉시 삭제 후 로그인 화면으로 복귀
  const handleLogout = useCallback(() => {
    const gasUrl = getStoredGasUrl();
    if (gasUrl && authSession?.token) {
      void logoutUser(gasUrl, authSession.token);
    }
    clearSession();
    setAuthSession(null);
    setActiveRoomCode('');
    setActiveRoomName('');
    navigateBrowserPath('/', true);
    setViewMode('hub');
  }, [authSession]);

  const handleBackFromLogin = useCallback(() => {
    const fixedRoom = getFixedRoom();
    if (fixedRoom) {
      navigateBrowserPath('/', true);
      setActiveRoomCode(fixedRoom);
      setActiveRoomName(getFixedRoomName());
      setViewMode('classroom');
    } else {
      navigateBrowserPath('/');
      setViewMode('hub');
    }
  }, []);

  const fixedRoomForBack = getFixedRoom();
  const fixedRoomNameForBack = getFixedRoomName();
  const loginBackLabel = fixedRoomForBack
    ? `${formatClassName(fixedRoomNameForBack || fixedRoomForBack)} 전자칠판으로 돌아가기`
    : '알림On 시작 화면으로 돌아가기';

  const handleClearRemoteRoomToast = useCallback(() => {
    setRemoteRoomToast(null);
  }, []);

  return (
    <>
      {viewMode === 'classroom' && activeRoomCode ? (
        <ClassroomView
          key={`${activeRoomCode}-${gasUrlVersion}`}
          roomCode={activeRoomCode}
          initialRoomName={activeRoomName}
          isPreviewMode={isPreviewRoom}
          initialToastMessage={remoteRoomToast}
          onClearInitialToast={handleClearRemoteRoomToast}
          onRemoteRoomChanged={handleRemoteRoomChanged}
          onResetFixedRoom={handleResetFixedRoom}
        />
      ) : viewMode === 'homeroom' && authSession ? (
        <HomeroomDashboard
          session={authSession}
          onUserUpdated={handleUserUpdated}
          onLogout={handleLogout}
          onSwitchToAdmin={
            authSession.user.role === 'SUPER' || authSession.user.role === 'ADMIN'
              ? handleSelectAdminTrack
              : undefined
          }
          gasUrlVersion={gasUrlVersion}
        />
      ) : viewMode === 'admin' && authSession ? (
        <AdminDashboard
          session={authSession}
          onUserUpdated={handleUserUpdated}
          onLogout={handleLogout}
          onOpenGasSettings={() => setIsGasModalOpen(true)}
          onOpenSuperLogin={() => setIsSuperAuthModalOpen(true)}
          onPreviewRoom={handlePreviewRoom}
          onSwitchToHomeroom={handleSelectHomeroomTrack}
          gasUrlVersion={gasUrlVersion}
        />
      ) : viewMode === 'login_my' ? (
        <PinLockScreen
          loginTrack="my"
          onLoginSuccess={(session) => handleLoginSuccess(session, 'my')}
          onOpenGasSettings={() => setIsGasModalOpen(true)}
          onOpenSuperLogin={() => setIsSuperAuthModalOpen(true)}
          onBackToDeviceSetup={handleBackFromLogin}
          backButtonLabel={loginBackLabel}
        />
      ) : viewMode === 'login_admin' ? (
        <PinLockScreen
          loginTrack="admin"
          onLoginSuccess={(session) => handleLoginSuccess(session, 'admin')}
          onOpenGasSettings={() => setIsGasModalOpen(true)}
          onOpenSuperLogin={() => setIsSuperAuthModalOpen(true)}
          onBackToDeviceSetup={handleBackFromLogin}
          backButtonLabel={loginBackLabel}
        />
      ) : viewMode === 'setup' ? (
        <DeviceRoomSetup
          gasUrlVersion={gasUrlVersion}
          onSelectFixedRoom={handleSelectFixedRoom}
          onOpenStaffLogin={handleOpenStaffStart}
          onOpenGasSettings={() => setIsGasModalOpen(true)}
          onOpenSuperLogin={() => setIsSuperAuthModalOpen(true)}
        />
      ) : (
        <StaffStartScreen
          onResolvedSession={handleResolvedStartSession}
          onOpenGasSettings={() => setIsGasModalOpen(true)}
          onOpenSuperLogin={() => setIsSuperAuthModalOpen(true)}
        />
      )}

      <SuperAdminAuthModal
        isOpen={isSuperAuthModalOpen}
        onClose={() => setIsSuperAuthModalOpen(false)}
        onSuccess={handleSuperLoginSuccess}
        onOpenGasSettings={() => setIsGasModalOpen(true)}
      />

      <GasSettingsModal
        isOpen={isGasModalOpen}
        onClose={() => setIsGasModalOpen(false)}
        onSaved={() => setGasUrlVersion((v) => v + 1)}
      />
    </>
  );
}
