import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  CheckCircle2,
  Eye,
  MapPin,
  PackageSearch,
  Send,
  Siren,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { NOTICE_TYPE_THEMES } from '../../constants/config';
import type { NoticeType } from '../../types';
import { formatClockHMS, formatShortDateTime } from '../../utils/date';
import { BrandLogo } from '../common/BrandLogo';

interface HomeroomPreviewModalProps {
  isOpen: boolean;
  roomDisplayName: string;
  noticeType: NoticeType;
  title: string;
  content: string;
  scheduledAtIso?: string;
  submitting: boolean;
  canSubmit: boolean;
  onClose: () => void;
  onConfirmSend: () => void;
}

function getPreviewIcon(type: NoticeType) {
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

export const HomeroomPreviewModal: React.FC<HomeroomPreviewModalProps> = ({
  isOpen,
  roomDisplayName,
  noticeType,
  title,
  content,
  scheduledAtIso,
  submitting,
  canSubmit,
  onClose,
  onConfirmSend,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.55);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, submitting]);

  useEffect(() => {
    if (!isOpen) return;
    const el = stageContainerRef.current;
    if (!el) return;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setScale(width / 1280);
      }
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen]);

  if (!isOpen) return null;

  const theme = NOTICE_TYPE_THEMES[noticeType] || NOTICE_TYPE_THEMES.일반안내;
  const Icon = getPreviewIcon(noticeType);
  const isUrgent = noticeType === '긴급공지';

  const trimmedContent = content.trim();
  const displayTitle = title.trim() || '공지 제목이 이곳에 표시됩니다';
  const displayContent =
    trimmedContent ||
    '전달할 공지 내용을 입력하면 교실 전자칠판 화면에 크게 표시됩니다.\n교실 맨 뒷자리에서도 한눈에 읽을 수 있는 고대비 화면입니다.';
  const isContentPlaceholder = !trimmedContent;
  const isLongContent = trimmedContent.length >= 150;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="homeroom-preview-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="my-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
        {/* 1. 상단 헤더 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14325C] text-amber-300">
              <Eye className="h-4 w-4" />
            </div>
            <h2
              id="homeroom-preview-modal-title"
              className="font-display text-sm sm:text-base font-bold text-slate-900"
            >
              실제 전자칠판 표시 미리보기
            </h2>
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#14325C] px-2.5 py-1 text-xs font-bold tracking-[0.02em] text-white">
              <MapPin className="h-3 w-3 text-amber-300" />
              {roomDisplayName}
            </span>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="미리보기 닫기"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 2. 중앙 16:9 전자칠판 미리보기 영역 */}
        <div className="bg-slate-100/80 p-4 sm:p-6 space-y-3">
          <div
            ref={stageContainerRef}
            className={`relative w-full aspect-video overflow-hidden rounded-xl bg-[#0B1120] shadow-xl ${
              isUrgent ? 'border-4 border-red-500' : 'border-2 border-slate-800'
            }`}
          >
            <div
              style={{
                width: '1280px',
                height: '720px',
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
              className={`absolute top-0 left-0 flex flex-col justify-between bg-gradient-to-br ${theme.overlayGradient} text-white select-none`}
            >
              {/* 전자칠판 상단 상태바 */}
              <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/85 px-8 py-3.5">
                <div className="flex items-center gap-4 min-w-0">
                  <BrandLogo sizeClass="h-10" />
                  <span className="h-6 w-px bg-slate-700 shrink-0" aria-hidden="true" />
                  <span className="truncate text-lg font-bold tracking-[0.02em] text-white">
                    {roomDisplayName}
                  </span>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-400">
                    <Wifi className="h-4 w-4" />
                    실시간 연결됨
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-sm font-semibold text-sky-300">
                    <Volume2 className="h-4 w-4" />
                    알림음 ON
                  </span>
                  <div className="rounded-lg border border-slate-700 bg-slate-950/90 px-3.5 py-1.5 font-mono-tabular text-base font-bold text-sky-300">
                    {formatClockHMS(now)}
                  </div>
                </div>
              </div>

              {/* 공지 본문 영역 (실제 NoticeOverlay 디자인 동일 재현) */}
              <div className="flex-1 flex flex-col justify-center px-12 py-6 min-h-0">
                <div className="flex items-center gap-4">
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-2 ring-white/20">
                    {isUrgent ? (
                      <Siren className="relative h-7 w-7 text-red-400" />
                    ) : (
                      <Icon className={`relative h-7 w-7 ${theme.accentText}`} />
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-2.5 rounded-xl border ${
                      isUrgent
                        ? 'border-red-500/60 bg-red-500/20 text-red-300'
                        : `${theme.softBorder} ${theme.softBg} ${theme.accentText}`
                    } px-4 py-1 text-2xl font-extrabold tracking-tight`}
                  >
                    {noticeType}
                  </span>
                  <span className="font-mono-tabular text-base font-semibold text-slate-300">
                    발송 {formatShortDateTime((scheduledAtIso ? new Date(scheduledAtIso) : now).toISOString())}
                  </span>
                </div>

                <h3 className="mt-5 font-display text-5xl font-black tracking-tight leading-tight text-white break-keep">
                  {displayTitle}
                </h3>

                <div
                  className={`mt-6 rounded-2xl p-7 shadow-xl ${
                    isUrgent
                      ? 'border-4 border-red-500 bg-slate-900/85'
                      : 'border border-white/15 bg-slate-900/75'
                  }`}
                >
                  <p
                    className={`${
                      isLongContent ? 'text-2xl' : 'text-3xl'
                    } font-semibold leading-relaxed whitespace-pre-wrap break-keep ${
                      isContentPlaceholder ? 'text-slate-400/75' : 'text-slate-100'
                    }`}
                  >
                    {displayContent}
                  </p>
                </div>
              </div>

              {/* 하단 미리보기 닫기 버튼 */}
              <div className="flex items-center justify-between border-t border-white/10 px-12 py-5">
                <span className="font-mono-tabular text-base text-slate-400">
                  교실 전자칠판 학생 화면 미리보기 (시뮬레이션)
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className={`inline-flex items-center gap-3 rounded-2xl ${theme.accentBg} ${theme.accentHover} py-4 px-10 text-2xl font-bold text-white shadow-xl transition-transform active:scale-[0.99] disabled:opacity-50 cursor-pointer`}
                >
                  <CheckCircle2 className="h-7 w-7" />
                  미리보기 닫기
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {scheduledAtIso
                ? `예약 발송 예정: ${formatShortDateTime(scheduledAtIso)}`
                : '전송 즉시 우리 반 전자칠판 전체 화면에 표시됩니다.'}
            </span>
            <span className="font-mono-tabular">
              본문 {trimmedContent.length}자 ·{' '}
              {isLongContent ? '150자 이상 장문 축소 적용' : '기본 대형 가독성 폰트'}
            </span>
          </div>
        </div>

        {/* 3. 하단 액션 버튼 2개 */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 border-t border-slate-200 bg-white px-5 py-4">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            계속 수정하기
          </button>

          <button
            type="button"
            disabled={submitting || !canSubmit}
            onClick={onConfirmSend}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#14325C] px-5 py-2.5 text-sm font-bold tracking-[0.02em] text-white shadow-sm hover:bg-[#1B4278] disabled:opacity-45 transition-colors cursor-pointer"
          >
            <Send className="h-4 w-4 text-amber-300" />
            이대로 바로 보내기
          </button>
        </div>
      </div>
    </div>
  );
};
