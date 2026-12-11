import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Monitor,
  MoreVertical,
  Share,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'dark' | 'light' | 'sidebar';
  fullWidth?: boolean;
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'dark',
  fullWidth = false,
  label = '앱 설치 (PC/모바일)',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!showGuideModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuideModal(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showGuideModal]);

  // 이미 단독 앱(Standalone) 모드로 실행 중인 경우에만 버튼 숨김
  // (deferredPrompt가 없는 미리보기/iOS/일반 브라우저에서도 항상 노출)
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'accepted' || result === 'dismissed') {
        return;
      }
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    const url = window.location.href;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const buttonStyleClass =
    variant === 'sidebar'
      ? 'border border-amber-400/60 bg-[#14325C]/90 text-amber-50 hover:bg-[#1B4278] hover:border-white/75 shadow-sm'
      : variant === 'dark'
        ? 'border border-amber-400/50 bg-[#14325C] text-amber-50 hover:bg-[#1B4278] hover:border-amber-300/80 shadow-sm'
        : 'border border-[#14325C]/30 bg-[#14325C]/5 text-[#14325C] hover:bg-[#14325C] hover:text-white shadow-xs';

  const iconColorClass =
    variant === 'light'
      ? 'text-amber-600 group-hover:text-amber-300 transition-colors'
      : 'text-amber-300';

  const currentPlatform = isIOS ? 'ios' : isAndroid ? 'android' : 'pc';

  const modalContent =
    showGuideModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setShowGuideModal(false);
              }
            }}
          >
            <div className="w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
              {/* 모달 상단 헤더 */}
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#14325C] px-5 py-4 shrink-0">
                <div className="flex items-center gap-3">
                  <img
                    src="/noti-logo.png"
                    alt="알림On 로고"
                    className="h-9 w-9 rounded-lg object-contain bg-slate-950/30 p-0.5"
                  />
                  <div>
                    <h3
                      id="pwa-install-guide-title"
                      className="font-display text-base font-bold text-white"
                    >
                      알림On 앱 설치 안내
                    </h3>
                    <p className="text-[11px] text-amber-200/90">
                      주소창 없는 단독 앱(Standalone)으로 바로 실행할 수 있습니다.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="설치 안내 닫기"
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 기기별 설치 가이드 본문 */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {/* 1. PC (Chrome / Edge) */}
                <div
                  className={`rounded-xl border p-3.5 transition-colors ${
                    currentPlatform === 'pc'
                      ? 'border-amber-400/50 bg-[#14325C]/25'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <Monitor className="h-4 w-4 shrink-0" />
                      <span>PC (Chrome / Edge)</span>
                    </div>
                    {currentPlatform === 'pc' && (
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        현재 기기 권장
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-200">
                    주소창 우측의{' '}
                    <strong className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
                      <Download className="h-3 w-3" />
                      앱 설치(컴퓨터 모양 아이콘)
                    </strong>{' '}
                    또는 우측 상단{' '}
                    <strong className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
                      <MoreVertical className="h-3 w-3" />⋮
                    </strong>{' '}
                    메뉴 → <strong className="text-white">[저장 및 공유]</strong> →{' '}
                    <strong className="text-white">[페이지를 앱으로 설치]</strong>를 눌러 설치하세요.
                  </p>
                </div>

                {/* 2. 안드로이드 / 교실 전자칠판 */}
                <div
                  className={`rounded-xl border p-3.5 transition-colors ${
                    currentPlatform === 'android'
                      ? 'border-amber-400/50 bg-[#14325C]/25'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <Tablet className="h-4 w-4 shrink-0" />
                      <span>안드로이드 / 교실 전자칠판</span>
                    </div>
                    {currentPlatform === 'android' && (
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        현재 기기 권장
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-200">
                    브라우저 우측 상단{' '}
                    <strong className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
                      <MoreVertical className="h-3 w-3" />⋮
                    </strong>{' '}
                    메뉴 → <strong className="text-white">[홈 화면에 추가]</strong> 또는{' '}
                    <strong className="text-white">[앱 설치]</strong>를 선택하면 홈 화면에서 바로 실행됩니다.
                  </p>
                </div>

                {/* 3. 아이폰 / 아이패드 (Safari) */}
                <div
                  className={`rounded-xl border p-3.5 transition-colors ${
                    currentPlatform === 'ios'
                      ? 'border-amber-400/50 bg-[#14325C]/25'
                      : 'border-slate-800 bg-slate-950/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>아이폰 / 아이패드 (Safari)</span>
                    </div>
                    {currentPlatform === 'ios' && (
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        현재 기기 권장
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-200">
                    Safari 하단(또는 상단)의{' '}
                    <strong className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
                      <Share className="h-3 w-3" />
                      공유(□↑)
                    </strong>{' '}
                    버튼 → <strong className="text-white">[홈 화면에 추가]</strong>를 탭한 뒤 우측 상단{' '}
                    <strong className="text-white">추가</strong>를 누르세요.
                  </p>
                </div>

                {/* 현재 페이지 주소 원클릭 복사 */}
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      현재 페이지 주소 (전자칠판 브라우저 전달용)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        copied
                          ? 'bg-emerald-600 text-white'
                          : 'bg-sky-600 text-white hover:bg-sky-500'
                      }`}
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3" />
                          주소 복사 완료
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          현재 주소 복사
                        </>
                      )}
                    </button>
                  </div>
                  <p className="truncate rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 font-mono-tabular text-[11px] text-slate-300">
                    {typeof window !== 'undefined' ? window.location.href : ''}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-800 bg-slate-900 px-5 py-3.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="w-full rounded-xl bg-[#14325C] py-2.5 text-sm font-bold text-amber-100 ring-1 ring-amber-400/35 hover:bg-[#1B4278] transition-colors cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`group inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          fullWidth ? 'w-full py-2.5' : ''
        } ${buttonStyleClass}`}
      >
        <Smartphone className={`h-4 w-4 ${iconColorClass}`} />
        <span>{label}</span>
      </button>
      {modalContent}
    </>
  );
};
