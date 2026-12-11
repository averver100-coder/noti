import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  CheckCircle2,
  Maximize2,
  PackageSearch,
  Siren,
  Volume2,
  Wifi,
} from 'lucide-react';
import { NOTICE_TYPE_THEMES } from '../../constants/config';
import type { BoardDevice, NoticeType } from '../../types';
import { formatClockHMS, formatShortDateTime } from '../../utils/date';
import { isCleanGradeClassCode } from '../../utils/room';
import { BrandLogo } from '../common/BrandLogo';

export interface NoticeDraftPreview {
  type: NoticeType;
  targetMode: 'ALL' | 'CUSTOM';
  selectedRooms: string[];
  manualRoomsInput: string;
  title: string;
  content: string;
  scheduledAt?: string;
}

interface LiveBoardPreviewProps {
  draft: NoticeDraftPreview;
  boards: BoardDevice[];
  onOpenFullscreen: (resolvedRoomLabel: string) => void;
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

export const LiveBoardPreview: React.FC<LiveBoardPreviewProps> = ({
  draft,
  boards,
  onOpenFullscreen,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.42);
  const [now, setNow] = useState(() => new Date());

  // 실시간 디지털 시계 (1초 간격)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 1280x720 (16:9) 가상 전자칠판 해상도를 컨테이너 폭에 맞춰 정비례 스케일링
  useEffect(() => {
    const el = containerRef.current;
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
  }, []);

  const resolvedRoomLabel = useMemo(() => {
    if (draft.targetMode === 'ALL') {
      return '전체 교실 (예시: 3학년 1반)';
    }
    const manualCodes = draft.manualRoomsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const allCodes = Array.from(new Set([...draft.selectedRooms, ...manualCodes]));
    if (allCodes.length === 0) {
      return '선택된 교실 없음 (대상을 선택하세요)';
    }

    const boardMap = new Map(boards.map((b) => [b.roomCode, b.roomName]));
    const firstCode = allCodes[0];
    const firstName = boardMap.get(firstCode) || firstCode;
    const singleLabel =
      isCleanGradeClassCode(firstCode) && firstName !== firstCode
        ? `${firstName} (${firstCode})`
        : firstName;

    if (allCodes.length === 1) {
      return singleLabel;
    }
    return `${firstName} 외 ${allCodes.length - 1}개 교실`;
  }, [draft.targetMode, draft.selectedRooms, draft.manualRoomsInput, boards]);

  const theme = NOTICE_TYPE_THEMES[draft.type] || NOTICE_TYPE_THEMES.일반안내;
  const Icon = getPreviewIcon(draft.type);
  const isUrgent = draft.type === '긴급공지';

  const displayTitle = draft.title.trim() || '공지 제목이 이곳에 표시됩니다';
  const displayContent =
    draft.content.trim() ||
    '입력하시는 상세 공지 내용이 전자칠판 화면에 실시간으로 반영됩니다.\n교실 뒷자리에서도 한눈에 읽을 수 있는 고대비 타이포그래피가 적용됩니다.';
  const isTitlePlaceholder = !draft.title.trim();
  const isContentPlaceholder = !draft.content.trim();

  const contentLength = draft.content.trim().length;
  const isLongContent = contentLength >= 150;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      {/* 패널 상단 헤더 + [전체화면으로 크게 보기] */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            전자칠판 실시간 미리보기
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            작성 중인 내용이 16:9 교실 전자칠판에 어떻게 표출되는지 즉시 확인합니다.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenFullscreen(resolvedRoomLabel)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5 text-sky-400" />
          전체화면으로 크게 보기
        </button>
      </div>

      {/* 16:9 축소 전자칠판 프레임 */}
      <div className="mt-5">
        <div
          ref={containerRef}
          className={`relative w-full aspect-video overflow-hidden rounded-xl bg-[#0B1120] shadow-inner ${
            isUrgent
              ? 'border-4 border-red-500 animate-urgent-glow'
              : 'border-2 border-slate-800'
          }`}
        >
          <div
            style={{
              width: '1280px',
              height: '720px',
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
            className={`absolute top-0 left-0 flex flex-col justify-between bg-gradient-to-br ${theme.overlayGradient} text-white select-none ${
              isUrgent ? 'border-4 border-red-500 animate-urgent-glow' : ''
            }`}
          >
            {/* 가상 전자칠판 상단 상태바 (실제 ClassroomView 상태바 동일 구조) */}
            <div className="flex items-center justify-between border-b border-white/10 bg-slate-900/85 px-8 py-3.5">
              <div className="flex items-center gap-4 min-w-0">
                <BrandLogo sizeClass="h-10" />
                <span className="h-6 w-px bg-slate-700 shrink-0" aria-hidden="true" />
                <span className="truncate text-lg font-bold text-white">
                  {resolvedRoomLabel}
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

            {/* 공지 오버레이 본문 영역 (1280x720 기준 실제 MD 이상 스케일 적용) */}
            <div className="flex-1 flex flex-col justify-center px-12 py-6 min-h-0">
              <div className="flex items-center gap-4">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-2 ring-white/20">
                  {isUrgent && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-2xl ring-4 ring-red-500/60 animate-ping motion-reduce:animate-none opacity-45"
                    />
                  )}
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
                  {isUrgent && (
                    <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
                      <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-red-400 opacity-80" />
                      <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
                    </span>
                  )}
                  {isUrgent && <AlertTriangle className="h-5 w-5 text-red-400 shrink-0" />}
                  {draft.type}
                </span>
              </div>

              <h3
                className={`mt-5 font-display text-5xl font-black tracking-tight leading-tight break-keep ${
                  isTitlePlaceholder ? 'text-white/45' : 'text-white'
                }`}
              >
                {displayTitle}
              </h3>

              <div
                className={`mt-6 rounded-2xl p-7 shadow-xl ${
                  isUrgent
                    ? 'border-4 border-red-500 bg-slate-900/85 animate-urgent-glow'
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

            {/* 하단 대형 확인 완료 버튼 */}
            <div className="flex items-center justify-between border-t border-white/10 px-12 py-5">
              <span className="font-mono-tabular text-base text-slate-400">
                교실 전자칠판 전체 화면 알림 미리보기 (16:9)
              </span>
              <div
                className={`inline-flex items-center gap-3 rounded-2xl ${theme.accentBg} py-4 px-10 text-2xl font-bold text-white shadow-xl`}
              >
                <CheckCircle2 className="h-7 w-7" />
                확인 완료 (닫기)
              </div>
            </div>
          </div>
        </div>

        {/* 미리보기 하단 정보 표시 */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              표시 대상: <strong className="text-slate-700">{resolvedRoomLabel}</strong>
            </span>
            {draft.scheduledAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular font-semibold text-indigo-700">
                  ⏰ 예약 발송 예정: {formatShortDateTime(draft.scheduledAt)}
                </span>
              </>
            )}
          </div>
          <span className="font-mono-tabular">
            본문 {contentLength}자 ·{' '}
            {isLongContent
              ? '150자 이상 장문 자동 축소 적용됨'
              : '기본 대형 가독성 폰트 적용 중'}
          </span>
        </div>
      </div>
    </section>
  );
};
