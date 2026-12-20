import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, XCircle } from 'lucide-react';
import type { PinResetRequest } from '../../types';
import { formatShortDateTime } from '../../utils/date';

interface PinResetRequestsBannerProps {
  requests: PinResetRequest[];
  busyId: string | null;
  onApprove: (req: PinResetRequest) => void;
  onReject: (req: PinResetRequest) => void;
}

export const PinResetRequestsBanner: React.FC<PinResetRequestsBannerProps> = ({
  requests,
  busyId,
  onApprove,
  onReject,
}) => {
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);

  if (requests.length === 0) return null;

  return (
    <section
      aria-label="PIN 번호 초기화 요청 대기 목록"
      className="rounded-2xl border-2 border-amber-300 bg-amber-50/95 p-4 sm:p-5 shadow-sm space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
            <KeyRound className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-amber-950">
                PIN 번호 초기화 승인 요청
              </h2>
              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-white">
                대기 {requests.length}건
              </span>
            </div>
            <p className="text-xs text-amber-900/80 break-keep">
              초기화 완료 시 해당 선생님의 기존 PIN/비밀번호가 비워지며, 재접속 시 최초 PIN 등록 화면으로 연결됩니다.
            </p>
          </div>
        </div>
      </div>

      <div className="divide-y divide-amber-200/80 rounded-xl border border-amber-200 bg-white overflow-hidden">
        {requests.map((req) => {
          const isBusy = busyId === req.id;
          const isConfirmingReject = confirmRejectId === req.id;
          const roleFallback =
            req.role === 'ADMIN' ? '교감/부장' : req.role === 'SUPER' ? '최고관리자' : '교사';
          const roleTargetText = req.targetLabel || roleFallback;
          const timeText = req.requestedAt ? formatShortDateTime(req.requestedAt) : '-';

          return (
            <div
              key={req.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 break-keep">
                  {req.name}
                  <span className="mx-1.5 text-slate-300 font-normal">·</span>
                  <span className="font-semibold text-slate-700">{roleTargetText}</span>
                  <span className="mx-1.5 text-slate-300 font-normal">·</span>
                  <span className="font-mono-tabular text-xs font-medium text-slate-500">
                    {timeText}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onApprove(req)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#14325C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1B4278] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                  초기화 완료
                </button>

                {isConfirmingReject ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setConfirmRejectId(null);
                        onReject(req);
                      }}
                      className="rounded-lg bg-rose-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      반려 확인
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmRejectId(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      취소
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmRejectId(req.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    반려
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
