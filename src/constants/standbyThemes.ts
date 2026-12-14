import type { StandbyThemeId } from '../types';

export interface StandbyThemeTokens {
  id: StandbyThemeId;
  name: string;
  tagline: string;
  description: string;
  /** 관리자/교실 테마 선택기 미니 미리보기용 Tailwind 클래스 */
  preview: {
    canvasClass: string;
    cardClass: string;
    borderClass: string;
    accentClass: string;
  };
  /** 전체 배경 및 기본 글자 */
  pageBg: string;
  /** 상단 상태바 */
  headerSurface: string;
  headerDivider: string;
  headerIconButton: string;
  headerActionButton: string;
  headerActionIcon: string;
  /** 테마 선택 팝오버 */
  popoverSurface: string;
  popoverItemIdle: string;
  popoverItemActive: string;
  /** 중앙 시계 & 날짜 */
  clockText: string;
  clockColon: string;
  dateText: string;
  /** 위젯 카드 공통 표면 */
  cardSurface: string;
  cardDivider: string;
  cardMutedText: string;
  cardSubtleText: string;
  cardSecondaryText: string;
  cardSkeleton: string;
  cardSkeletonSoft: string;
  /** 급식 메뉴 행 슬롯 */
  mealSlotSurface: string;
  mealIndexBadge: string;
  /** 시간표 구분자 & 하이라이트 */
  timetablePipe: string;
  timetableActiveRow: string;
  timetableActiveBadge: string;
  /** 위젯 제목 액센트 */
  weatherTitle: string;
  mealTitle: string;
  mealTypeText: string;
  timetableTitle: string;
  timetableDayText: string;
  /** 하단 티커 */
  tickerSurface: string;
  tickerDivider: string;
  tickerEmptySurface: string;
  tickerTypeText: string;
  /** 미니 바 모드 */
  miniBarSurface: string;
  miniBarClock: string;
  miniBarRestoreButton: string;
  /** 토스트 & 푸터 */
  toastSurface: string;
  toastIcon: string;
  footerSurface: string;
}

export const DEFAULT_STANDBY_THEME: StandbyThemeId = 'navy';

export const STANDBY_THEME_IDS: readonly StandbyThemeId[] = [
  'navy',
  'emerald',
  'black',
  'indigo',
  'charcoal',
] as const;

export const STANDBY_THEMES: Record<StandbyThemeId, StandbyThemeTokens> = {
  navy: {
    id: 'navy',
    name: '다크 네이비',
    tagline: '학교 기본 · 깔끔한 블루 슬레이트',
    description: '깊은 네이비 톤과 또렷한 시인성으로 어떤 교실에도 무난하게 어울립니다.',
    preview: {
      canvasClass: 'bg-[#0B1120]',
      cardClass: 'bg-[#17233D]',
      borderClass: 'border-[#2B3D5E]',
      accentClass: 'bg-sky-400',
    },
    pageBg: 'bg-[#0B1120] text-slate-100',
    headerSurface: 'border-slate-800/90 bg-slate-900/90',
    headerDivider: 'bg-slate-700',
    headerIconButton:
      'border-slate-700/70 bg-slate-800/70 text-slate-400 hover:border-amber-400/50 hover:bg-slate-800 hover:text-amber-300',
    headerActionButton:
      'border-slate-700/80 bg-slate-800/85 text-slate-200 hover:border-sky-400/60 hover:bg-slate-700 hover:text-white',
    headerActionIcon: 'text-sky-300',
    popoverSurface: 'border-slate-700/90 bg-[#0F172A]/98 text-slate-100',
    popoverItemIdle: 'border-slate-800/90 bg-slate-900/70 hover:border-slate-600 hover:bg-slate-800/80',
    popoverItemActive: 'border-sky-400/70 bg-sky-500/15 ring-1 ring-sky-400/40',
    clockText: 'text-white',
    clockColon: 'text-slate-300/85',
    dateText: 'text-slate-300',
    cardSurface: 'border-slate-800/90 bg-slate-900/75',
    cardDivider: 'border-slate-800/80',
    cardMutedText: 'text-slate-400',
    cardSubtleText: 'text-slate-500',
    cardSecondaryText: 'text-slate-300',
    cardSkeleton: 'bg-slate-800/80',
    cardSkeletonSoft: 'bg-slate-800/60',
    mealSlotSurface: 'border-slate-700/60 bg-slate-800/60',
    mealIndexBadge: 'bg-emerald-500/15 text-emerald-300',
    timetablePipe: 'text-slate-700',
    timetableActiveRow: 'border-amber-400/75 bg-amber-400/12',
    timetableActiveBadge: 'border-amber-400/80 bg-amber-400/20 text-amber-200',
    weatherTitle: 'text-sky-300',
    mealTitle: 'text-emerald-300',
    mealTypeText: 'text-emerald-300/90',
    timetableTitle: 'text-amber-300',
    timetableDayText: 'text-amber-300/90',
    tickerSurface: 'border-slate-800 bg-slate-900/80',
    tickerDivider: 'border-slate-700',
    tickerEmptySurface: 'border-slate-800/60 bg-slate-900/40 text-slate-500',
    tickerTypeText: 'text-sky-300',
    miniBarSurface: 'border-slate-700/90 bg-slate-900/95',
    miniBarClock: 'text-sky-300',
    miniBarRestoreButton: 'bg-sky-600 hover:bg-sky-500 text-white',
    toastSurface: 'border-sky-400/50 bg-slate-900/95 text-sky-100',
    toastIcon: 'text-sky-400',
    footerSurface: 'border-slate-800/80 bg-[#070C17]/90 text-slate-500',
  },

  emerald: {
    id: 'emerald',
    name: '에메랄드 다크',
    tagline: '칠판 감성 · 눈이 편안한 딥 그린',
    description: '전통 흑판에서 영감을 얻은 깊은 에메랄드 그린으로 눈의 피로를 줄여줍니다.',
    preview: {
      canvasClass: 'bg-[#041714]',
      cardClass: 'bg-[#0C3028]',
      borderClass: 'border-[#1C5749]',
      accentClass: 'bg-emerald-400',
    },
    pageBg: 'bg-[#041714] text-emerald-50',
    headerSurface: 'border-[#123B32]/90 bg-[#07211C]/90',
    headerDivider: 'bg-[#1D5649]',
    headerIconButton:
      'border-[#1B4E42] bg-[#0B2C25]/80 text-emerald-300/75 hover:border-amber-400/50 hover:bg-[#10382F] hover:text-amber-200',
    headerActionButton:
      'border-[#1C5245] bg-[#0B2D26]/90 text-emerald-100 hover:border-emerald-400/60 hover:bg-[#123D34] hover:text-white',
    headerActionIcon: 'text-emerald-300',
    popoverSurface: 'border-[#1B5144] bg-[#061F1A]/98 text-emerald-50',
    popoverItemIdle:
      'border-[#133C33] bg-[#0A2923]/75 hover:border-[#236657] hover:bg-[#0F362E]/85',
    popoverItemActive: 'border-emerald-400/75 bg-emerald-500/18 ring-1 ring-emerald-400/40',
    clockText: 'text-emerald-50',
    clockColon: 'text-emerald-300/75',
    dateText: 'text-emerald-200/85',
    cardSurface: 'border-[#154238]/90 bg-[#08241E]/80',
    cardDivider: 'border-[#154238]/80',
    cardMutedText: 'text-emerald-200/65',
    cardSubtleText: 'text-emerald-300/45',
    cardSecondaryText: 'text-emerald-100/85',
    cardSkeleton: 'bg-[#113A31]/80',
    cardSkeletonSoft: 'bg-[#113A31]/55',
    mealSlotSurface: 'border-[#1A5144]/70 bg-[#0D322A]/70',
    mealIndexBadge: 'bg-emerald-400/20 text-emerald-200',
    timetablePipe: 'text-[#215E50]',
    timetableActiveRow: 'border-amber-300/75 bg-amber-400/14',
    timetableActiveBadge: 'border-amber-300/80 bg-amber-400/20 text-amber-200',
    weatherTitle: 'text-teal-300',
    mealTitle: 'text-emerald-300',
    mealTypeText: 'text-emerald-300/90',
    timetableTitle: 'text-amber-300',
    timetableDayText: 'text-amber-300/90',
    tickerSurface: 'border-[#154238] bg-[#08241E]/85',
    tickerDivider: 'border-[#1D5649]',
    tickerEmptySurface: 'border-[#143D34]/70 bg-[#07201B]/55 text-emerald-200/55',
    tickerTypeText: 'text-teal-300',
    miniBarSurface: 'border-[#1C5245] bg-[#07211C]/95',
    miniBarClock: 'text-emerald-300',
    miniBarRestoreButton: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    toastSurface: 'border-emerald-400/50 bg-[#07211C]/95 text-emerald-100',
    toastIcon: 'text-emerald-300',
    footerSurface: 'border-[#11382F]/80 bg-[#03120F]/90 text-emerald-200/45',
  },

  black: {
    id: 'black',
    name: '미니멀 블랙',
    tagline: '모던 고대비 · 깔끔한 무채색',
    description: '불필요한 색감을 덜어낸 딥 블랙 톤으로 시계와 글자가 가장 선명하게 돋보입니다.',
    preview: {
      canvasClass: 'bg-[#070709]',
      cardClass: 'bg-[#1A1A20]',
      borderClass: 'border-zinc-700',
      accentClass: 'bg-zinc-200',
    },
    pageBg: 'bg-[#070709] text-zinc-100',
    headerSurface: 'border-zinc-800/90 bg-[#0E0E12]/92',
    headerDivider: 'bg-zinc-700',
    headerIconButton:
      'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:border-amber-400/50 hover:bg-zinc-800 hover:text-amber-300',
    headerActionButton:
      'border-zinc-800 bg-zinc-900/90 text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800 hover:text-white',
    headerActionIcon: 'text-zinc-300',
    popoverSurface: 'border-zinc-700/90 bg-[#111115]/98 text-zinc-100',
    popoverItemIdle: 'border-zinc-800/90 bg-zinc-900/75 hover:border-zinc-600 hover:bg-zinc-800/80',
    popoverItemActive: 'border-zinc-300/80 bg-zinc-100/12 ring-1 ring-zinc-300/35',
    clockText: 'text-white',
    clockColon: 'text-zinc-400',
    dateText: 'text-zinc-300',
    cardSurface: 'border-zinc-800/90 bg-[#111115]/90',
    cardDivider: 'border-zinc-800/90',
    cardMutedText: 'text-zinc-400',
    cardSubtleText: 'text-zinc-500',
    cardSecondaryText: 'text-zinc-300',
    cardSkeleton: 'bg-zinc-800/80',
    cardSkeletonSoft: 'bg-zinc-800/55',
    mealSlotSurface: 'border-zinc-800/90 bg-zinc-900/80',
    mealIndexBadge: 'bg-zinc-700/60 text-zinc-100',
    timetablePipe: 'text-zinc-700',
    timetableActiveRow: 'border-amber-400/75 bg-amber-400/12',
    timetableActiveBadge: 'border-amber-400/80 bg-amber-400/20 text-amber-200',
    weatherTitle: 'text-sky-300',
    mealTitle: 'text-emerald-300',
    mealTypeText: 'text-emerald-300/90',
    timetableTitle: 'text-amber-300',
    timetableDayText: 'text-amber-300/90',
    tickerSurface: 'border-zinc-800 bg-[#111115]/90',
    tickerDivider: 'border-zinc-700',
    tickerEmptySurface: 'border-zinc-800/75 bg-[#0D0D10]/70 text-zinc-500',
    tickerTypeText: 'text-zinc-200',
    miniBarSurface: 'border-zinc-700/90 bg-[#111115]/95',
    miniBarClock: 'text-white',
    miniBarRestoreButton: 'bg-zinc-100 hover:bg-white text-zinc-950',
    toastSurface: 'border-zinc-600/70 bg-[#111115]/95 text-zinc-100',
    toastIcon: 'text-zinc-200',
    footerSurface: 'border-zinc-800/80 bg-[#050507]/95 text-zinc-500',
  },

  indigo: {
    id: 'indigo',
    name: '미드나잇 인디고',
    tagline: '차분한 집중 · 딥 블루 바이올렛',
    description: '깊고 정돈된 남보라 톤으로 자습 시간이나 조용한 교실 분위기에 잘 맞습니다.',
    preview: {
      canvasClass: 'bg-[#0C0E22]',
      cardClass: 'bg-[#1B204A]',
      borderClass: 'border-[#353C7A]',
      accentClass: 'bg-indigo-400',
    },
    pageBg: 'bg-[#0C0E22] text-indigo-50',
    headerSurface: 'border-[#252A56]/90 bg-[#121530]/90',
    headerDivider: 'bg-[#333A73]',
    headerIconButton:
      'border-[#2E3468] bg-[#191D42]/80 text-indigo-300/75 hover:border-amber-400/50 hover:bg-[#222757] hover:text-amber-200',
    headerActionButton:
      'border-[#31386E] bg-[#1A1E45]/90 text-indigo-100 hover:border-indigo-400/60 hover:bg-[#24295C] hover:text-white',
    headerActionIcon: 'text-indigo-300',
    popoverSurface: 'border-[#323970] bg-[#121533]/98 text-indigo-50',
    popoverItemIdle:
      'border-[#252A57] bg-[#181C40]/75 hover:border-[#3D458A] hover:bg-[#202554]/85',
    popoverItemActive: 'border-indigo-400/75 bg-indigo-500/20 ring-1 ring-indigo-400/40',
    clockText: 'text-indigo-50',
    clockColon: 'text-indigo-300/75',
    dateText: 'text-indigo-200/85',
    cardSurface: 'border-[#272D5C]/90 bg-[#141736]/82',
    cardDivider: 'border-[#272D5C]/80',
    cardMutedText: 'text-indigo-200/65',
    cardSubtleText: 'text-indigo-300/45',
    cardSecondaryText: 'text-indigo-100/85',
    cardSkeleton: 'bg-[#222756]/80',
    cardSkeletonSoft: 'bg-[#222756]/55',
    mealSlotSurface: 'border-[#2F366E]/70 bg-[#1B1F47]/75',
    mealIndexBadge: 'bg-indigo-400/20 text-indigo-200',
    timetablePipe: 'text-[#39417D]',
    timetableActiveRow: 'border-amber-300/75 bg-amber-400/14',
    timetableActiveBadge: 'border-amber-300/80 bg-amber-400/20 text-amber-200',
    weatherTitle: 'text-sky-300',
    mealTitle: 'text-emerald-300',
    mealTypeText: 'text-emerald-300/90',
    timetableTitle: 'text-amber-300',
    timetableDayText: 'text-amber-300/90',
    tickerSurface: 'border-[#272D5C] bg-[#141736]/85',
    tickerDivider: 'border-[#343B75]',
    tickerEmptySurface: 'border-[#242954]/70 bg-[#11142E]/55 text-indigo-200/55',
    tickerTypeText: 'text-indigo-300',
    miniBarSurface: 'border-[#323970] bg-[#121530]/95',
    miniBarClock: 'text-indigo-300',
    miniBarRestoreButton: 'bg-indigo-500 hover:bg-indigo-400 text-white',
    toastSurface: 'border-indigo-400/50 bg-[#121530]/95 text-indigo-100',
    toastIcon: 'text-indigo-300',
    footerSurface: 'border-[#222750]/80 bg-[#090A1A]/90 text-indigo-200/45',
  },

  charcoal: {
    id: 'charcoal',
    name: '웜 차콜',
    tagline: '도서관 무드 · 따뜻한 스톤 다크',
    description: '부드러운 웜 그레이와 앰버 톤으로 아늑하고 안정적인 교실 분위기를 만듭니다.',
    preview: {
      canvasClass: 'bg-[#141210]',
      cardClass: 'bg-[#28231E]',
      borderClass: 'border-[#473E35]',
      accentClass: 'bg-amber-400',
    },
    pageBg: 'bg-[#141210] text-stone-100',
    headerSurface: 'border-[#332D27]/90 bg-[#1B1815]/90',
    headerDivider: 'bg-[#443C34]',
    headerIconButton:
      'border-[#3D362F] bg-[#24201C]/85 text-stone-400 hover:border-amber-400/50 hover:bg-[#2F2A24] hover:text-amber-300',
    headerActionButton:
      'border-[#3F3830] bg-[#25211D]/90 text-stone-200 hover:border-amber-400/60 hover:bg-[#312B25] hover:text-white',
    headerActionIcon: 'text-amber-300',
    popoverSurface: 'border-[#403931] bg-[#1B1815]/98 text-stone-100',
    popoverItemIdle:
      'border-[#322C26] bg-[#231F1B]/80 hover:border-[#4F463D] hover:bg-[#2D2823]/85',
    popoverItemActive: 'border-amber-400/75 bg-amber-500/16 ring-1 ring-amber-400/40',
    clockText: 'text-stone-50',
    clockColon: 'text-stone-400',
    dateText: 'text-stone-300',
    cardSurface: 'border-[#342E28]/90 bg-[#1E1A17]/88',
    cardDivider: 'border-[#342E28]/85',
    cardMutedText: 'text-stone-400',
    cardSubtleText: 'text-stone-500',
    cardSecondaryText: 'text-stone-300',
    cardSkeleton: 'bg-[#2E2924]/85',
    cardSkeletonSoft: 'bg-[#2E2924]/55',
    mealSlotSurface: 'border-[#3D362F]/75 bg-[#27221E]/80',
    mealIndexBadge: 'bg-amber-400/18 text-amber-200',
    timetablePipe: 'text-[#4A4239]',
    timetableActiveRow: 'border-amber-400/80 bg-amber-400/14',
    timetableActiveBadge: 'border-amber-400/80 bg-amber-400/20 text-amber-200',
    weatherTitle: 'text-sky-300',
    mealTitle: 'text-emerald-300',
    mealTypeText: 'text-emerald-300/90',
    timetableTitle: 'text-amber-300',
    timetableDayText: 'text-amber-300/90',
    tickerSurface: 'border-[#342E28] bg-[#1E1A17]/90',
    tickerDivider: 'border-[#443C34]',
    tickerEmptySurface: 'border-[#302B25]/70 bg-[#181512]/65 text-stone-500',
    tickerTypeText: 'text-amber-300',
    miniBarSurface: 'border-[#403931] bg-[#1B1815]/95',
    miniBarClock: 'text-amber-300',
    miniBarRestoreButton: 'bg-amber-600 hover:bg-amber-500 text-white',
    toastSurface: 'border-amber-400/50 bg-[#1B1815]/95 text-amber-100',
    toastIcon: 'text-amber-300',
    footerSurface: 'border-[#2E2924]/80 bg-[#0F0D0B]/92 text-stone-500',
  },
};

export const STANDBY_THEME_LIST: readonly StandbyThemeTokens[] = STANDBY_THEME_IDS.map(
  (id) => STANDBY_THEMES[id],
);

export function parseStandbyTheme(raw?: string | null): StandbyThemeId {
  const clean = String(raw || '').trim().toLowerCase();
  if (
    clean === 'navy' ||
    clean === 'emerald' ||
    clean === 'black' ||
    clean === 'indigo' ||
    clean === 'charcoal'
  ) {
    return clean;
  }
  return DEFAULT_STANDBY_THEME;
}

export function getStandbyThemeTokens(themeId?: string | null): StandbyThemeTokens {
  return STANDBY_THEMES[parseStandbyTheme(themeId)];
}

/**
 * 한국 표준시(KST) 기준 YYYY-MM-DD 날짜 문자열을 반환합니다.
 */
export function getKstDateKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) {
      return `${y}-${m}-${d}`;
    }
  } catch {
    // fallback below
  }
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * KST 날짜(YYYY-MM-DD) 기준 경과 일수 % 5로 오늘의 자동 순환 테마를 결정론적으로 계산합니다.
 * 백엔드(Code.gs)의 getDailyAutoStandbyTheme_()와 동일한 알고리즘을 사용합니다.
 */
export function getDailyAutoStandbyTheme(dateOrYmd: Date | string = new Date()): StandbyThemeId {
  const ymd = typeof dateOrYmd === 'string' ? dateOrYmd.trim() : getKstDateKey(dateOrYmd);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) {
    return DEFAULT_STANDBY_THEME;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const idx = ((dayNumber % STANDBY_THEME_IDS.length) + STANDBY_THEME_IDS.length) % STANDBY_THEME_IDS.length;
  return STANDBY_THEME_IDS[idx];
}

export function resolveEffectiveStandbyTheme(
  selectedTheme?: string | null,
  autoThemeEnabled?: boolean,
  dateOrYmd: Date | string = new Date(),
): StandbyThemeId {
  if (autoThemeEnabled) {
    return getDailyAutoStandbyTheme(dateOrYmd);
  }
  return parseStandbyTheme(selectedTheme);
}
