import React from 'react';
import {
  ArrowRight,
  Building2,
  GraduationCap,
  Link2,
  Monitor,
  Sparkles,
} from 'lucide-react';
import { getStoredGasUrl } from '../../constants/config';
import { BrandLogo } from '../common/BrandLogo';
import { Footer } from '../common/Footer';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface RoleHubScreenProps {
  onSelectHomeroom: () => void;
  onSelectAdmin: () => void;
  onSelectWhiteboardSetup: () => void;
  onOpenGasSettings: () => void;
  onOpenSuperLogin: () => void;
}

export const RoleHubScreen: React.FC<RoleHubScreenProps> = ({
  onSelectHomeroom,
  onSelectAdmin,
  onSelectWhiteboardSetup,
  onOpenGasSettings,
  onOpenSuperLogin,
}) => {
  const gasUrl = getStoredGasUrl();

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100 overflow-x-hidden">
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-14">
        <div className="w-full max-w-4xl space-y-8">
          {/* 상단 브랜드 헤더 */}
          <div className="flex flex-col items-center text-center">
            <BrandLogo sizeClass="h-16 sm:h-20" />
            <h1 className="mt-4 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white break-keep [text-wrap:balance]">
              학교 전자칠판 실시간 알림 시스템
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-400 break-keep [text-wrap:balance]">
              사용하시는 역할에 맞는 화면을 선택해 주세요.
            </p>
          </div>

          {/* 2-트랙 역할 선택 카드 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* 1. 담임 선생님 전용 (/my) */}
            <button
              type="button"
              onClick={onSelectHomeroom}
              className="group relative flex flex-col justify-between rounded-2xl border border-emerald-500/35 bg-gradient-to-b from-slate-900 to-slate-900/90 p-6 sm:p-7 text-left shadow-xl hover:border-emerald-400/80 hover:bg-slate-900 hover:-translate-y-0.5 transition-all cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30 group-hover:bg-emerald-500/25 transition-colors">
                    <GraduationCap className="h-7 w-7" />
                  </div>
                  <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-emerald-300">
                    /my · 담임 전용
                  </span>
                </div>

                <h2 className="mt-5 font-display text-xl sm:text-2xl font-bold text-white group-hover:text-emerald-200 transition-colors break-keep">
                  담임 선생님 전용
                </h2>
                <p className="mt-1 text-sm font-semibold text-emerald-300/95 break-keep">
                  우리 반 아침·저녁 조회 및 알림
                </p>
                <p className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-400 break-keep">
                  우리 반 전자칠판 연결 상태 확인과 조회·종례·분실물·기기 반납 알림을 PC나 스마트폰에서 10초 만에 보낼 수 있습니다.
                </p>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4 text-sm font-bold text-emerald-300 group-hover:text-emerald-200">
                <span className="inline-flex items-center gap-1.5 break-keep">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  우리 반 전용 알림판 열기
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
              </div>
            </button>

            {/* 2. 교감선생님 · 부장선생님 (/admin) */}
            <button
              type="button"
              onClick={onSelectAdmin}
              className="group relative flex flex-col justify-between rounded-2xl border border-sky-500/35 bg-gradient-to-b from-slate-900 to-slate-900/90 p-6 sm:p-7 text-left shadow-xl hover:border-sky-400/80 hover:bg-slate-900 hover:-translate-y-0.5 transition-all cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#14325C] text-amber-300 ring-1 ring-amber-400/35 group-hover:bg-[#1B4278] transition-colors">
                    <Building2 className="h-7 w-7" />
                  </div>
                  <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-sky-300">
                    /admin · 학교 관리자
                  </span>
                </div>

                <h2 className="mt-5 font-display text-xl sm:text-2xl font-bold text-white group-hover:text-sky-200 transition-colors break-keep">
                  교감선생님 · 부장선생님
                </h2>
                <p className="mt-1 text-sm font-semibold text-sky-300/95 break-keep">
                  전교생·학년별 일괄 공지 및 현황 관리
                </p>
                <p className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-400 break-keep">
                  전체 교실 및 학년별 일괄 발송, 긴급공지, 예약 발송, 실시간 확인 현황 및 전자칠판 상태를 통합 관리합니다.
                </p>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4 text-sm font-bold text-sky-300 group-hover:text-sky-200">
                <span className="break-keep">통합 공지 관리 대시보드 열기</span>
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          </div>

          {/* 하단 보조 영역: 전자칠판 초기 설정 + 앱 설치 + GAS 설정(미연동 시에만) */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3.5">
            <button
              type="button"
              onClick={onSelectWhiteboardSetup}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 hover:border-amber-400/50 hover:bg-slate-800 hover:text-amber-100 transition-colors break-keep cursor-pointer"
            >
              <Monitor className="h-4 w-4 text-amber-300 shrink-0" />
              <span>이 기기를 교실 전자칠판으로 초기 설정하기</span>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
              <PWAInstallButton variant="dark" />
              {!gasUrl && (
                <button
                  type="button"
                  onClick={onOpenGasSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  GAS 연동 설정
                </button>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer variant="dark" onOpenSuperLogin={onOpenSuperLogin} />
    </div>
  );
};
