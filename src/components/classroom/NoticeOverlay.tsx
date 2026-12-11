import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  CheckCircle2,
  Eye,
  PackageSearch,
  Siren,
  Volume2,
  X,
} from 'lucide-react';
import { NOTICE_TYPE_THEMES } from '../../constants/config';
import type { Notice, NoticeType } from '../../types';
import { formatShortDateTime } from '../../utils/date';
import { speakNoticeText } from '../../utils/sound';
import { BrandLogo } from '../common/BrandLogo';

interface NoticeOverlayProps {
  notice: Notice;
  queueIndex: number;
  queueTotal: number;
  roomDisplayName: string;
  isSubmitting: boolean;
  soundEnabled: boolean;
  onAcknowledge: (noticeId: string) => void;
  previewMode?: boolean;
  liveClockText?: string;
}

function getNoticeIcon(type: NoticeType) {
  switch (type) {
    case '긴급공지':
      return AlertTriangle;
    case '분실물':
      return PackageSearch;
    case '대여·반납':
      return ArrowLeftRight;
    default:
      return BellRing;
  }
}

export const NoticeOverlay: React.FC<NoticeOverlayProps> = ({
  notice,
  queueIndex,
  queueTotal,
  roomDisplayName,
  isSubmitting,
  soundEnabled,
  onAcknowledge,
  previewMode = false,
  liveClockText,
}) => {
  const theme = NOTICE_TYPE_THEMES[notice.type] || NOTICE_TYPE_THEMES.일반안내;
  const Icon = getNoticeIcon(notice.type);
  const isUrgent = notice.type === '긴급공지';

  // 상세 내용 150자 이상일 경우 한 화면 수용을 위한 자동 폰트 크기 한 단계 축소
  const isLongContent = notice.content.trim().length >= 150;
  const contentTextSizeClass = isLongContent
    ? 'text-xl md:text-3xl'
    : 'text-2xl md:text-4xl';

  useEffect(() => {
    if (!previewMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onAcknowledge(notice.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewMode, notice.id, onAcknowledge]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="overlay-notice-title"
      className={`fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-br ${theme.overlayGradient} p-5 sm:p-8 lg:p-12 text-white overflow-y-auto ${
        isUrgent ? 'border-4 border-red-500 animate-urgent-glow' : ''
      }`}
    >
      {/* 상단 상태바 & 공지 유형 헤더 */}
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-5">
        <div className="flex items-center gap-4 min-w-0">
          {previewMode && (
            <>
              <BrandLogo sizeClass="h-10" />
              <span className="h-7 w-px bg-white/20 shrink-0" aria-hidden="true" />
            </>
          )}
          <div className="relative flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-2 ring-white/20">
            {isUrgent && (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl ring-4 ring-red-500/60 animate-ping motion-reduce:animate-none opacity-45"
              />
            )}
            {isUrgent ? (
              <Siren className="relative h-8 w-8 text-red-400" />
            ) : (
              <Icon className={`relative h-8 w-8 ${theme.accentText}`} />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-2.5 rounded-xl border ${
                  isUrgent
                    ? 'border-red-500/60 bg-red-500/20 text-red-300'
                    : `${theme.softBorder} ${theme.softBg} ${theme.accentText}`
                } px-3.5 py-1 text-xl md:text-2xl font-extrabold tracking-tight whitespace-nowrap`}
              >
                {isUrgent && (
                  <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-red-400 opacity-80" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
                  </span>
                )}
                {isUrgent && <AlertTriangle className="h-5 w-5 text-red-400 shrink-0" />}
                {notice.type}
              </span>
              <span className="text-lg md:text-xl font-bold text-slate-100 break-keep">
                {roomDisplayName}
              </span>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-sm md:text-base font-semibold text-slate-300">
                발송 {formatShortDateTime(notice.createdAt)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {previewMode && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/20 px-3.5 py-2 text-xs sm:text-sm font-bold text-sky-200 whitespace-nowrap">
              <Eye className="h-4 w-4" />
              전체화면 미리보기
            </span>
          )}
          {liveClockText && (
            <div className="rounded-xl border border-white/15 bg-black/35 px-4 py-2 font-mono-tabular text-lg font-bold text-sky-300 whitespace-nowrap">
              {liveClockText}
            </div>
          )}
          {soundEnabled && !previewMode && (
            <button
              type="button"
              onClick={() => speakNoticeText(notice.type, notice.title, notice.content)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="h-4 w-4" />
              음성 안내 듣기
            </button>
          )}
          {queueTotal > 1 && !previewMode && (
            <div className="rounded-xl border border-white/15 bg-black/30 px-4 py-2.5 text-sm font-semibold text-slate-200 font-mono-tabular whitespace-nowrap shrink-0">
              미확인 {queueIndex + 1} / {queueTotal}
            </div>
          )}
          {previewMode && (
            <button
              type="button"
              onClick={() => onAcknowledge(notice.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-bold text-white hover:bg-white/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              <X className="h-4 w-4" />
              닫기
            </button>
          )}
        </div>
      </div>

      {/* 본문 영역: 교실 맨 뒷자리(7~8m) 원거리 가독성 최적화 타이포그래피 */}
      <div className="mx-auto my-auto flex w-full max-w-7xl flex-col py-6 sm:py-8">
        <h1
          id="overlay-notice-title"
          className="font-display text-4xl md:text-6xl font-black tracking-tight leading-tight text-white break-keep [text-wrap:balance]"
        >
          {notice.title}
        </h1>

        <div
          className={`mt-6 sm:mt-8 rounded-2xl p-6 sm:p-8 lg:p-10 shadow-2xl ${
            isUrgent
              ? 'border-4 border-red-500 bg-slate-900/85 animate-urgent-glow'
              : 'border border-white/15 bg-slate-900/75'
          }`}
        >
          <p
            className={`${contentTextSizeClass} font-semibold leading-relaxed whitespace-pre-wrap break-keep text-slate-100`}
          >
            {notice.content}
          </p>
        </div>
      </div>

      {/* 하단 대형 확인 완료 버튼 */}
      <div className="mx-auto flex w-full max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/15 pt-5">
        <p className="text-sm sm:text-base text-slate-400 font-mono-tabular">
          {previewMode ? '실제 전자칠판 100% 뷰포트 미리보기 상태입니다.' : `공지 ID: ${notice.id}`}
          {!previewMode &&
            (notice.expiresAt ? ` · 만료 ${formatShortDateTime(notice.expiresAt)}` : ' · 수동 종료 시까지')}
        </p>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => onAcknowledge(notice.id)}
          className={`inline-flex w-full sm:w-auto items-center justify-center gap-3 rounded-2xl ${theme.accentBg} ${theme.accentHover} py-5 px-12 text-2xl font-bold text-white shadow-xl transition-transform active:scale-[0.99] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <CheckCircle2 className="h-7 w-7" />
          {isSubmitting
            ? '확인 처리 중...'
            : previewMode
              ? '확인 완료 (미리보기 닫기)'
              : '확인 완료 (닫기)'}
        </button>
      </div>
    </div>
  );
};
