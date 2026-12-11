import type { NoticeType } from '../types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/**
 * 브라우저 자동재생 정책 해제를 위해 첫 터치/클릭 시 AudioContext 활성화
 */
export async function unlockAudioContext(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function isAudioReady(): boolean {
  return sharedAudioCtx?.state === 'running';
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.03);
}

/**
 * 공지 유형에 맞는 부드럽지만 명확한 차임벨 효과음 재생
 */
export async function playNoticeChime(noticeType: NoticeType): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    if (noticeType === '긴급공지') {
      // 또렷하고 주의를 끄는 3연음 상승 차임 (두 번 반복)
      playTone(ctx, 783.99, 0.0, 0.28, 0.22, 'triangle'); // G5
      playTone(ctx, 987.77, 0.16, 0.28, 0.22, 'triangle'); // B5
      playTone(ctx, 1174.66, 0.32, 0.52, 0.25, 'triangle'); // D6
      playTone(ctx, 783.99, 0.85, 0.25, 0.18, 'triangle');
      playTone(ctx, 1174.66, 1.05, 0.65, 0.22, 'triangle');
    } else if (noticeType === '분실물') {
      // 따뜻한 종소리 2음 + 화음
      playTone(ctx, 587.33, 0.0, 0.35, 0.18, 'sine'); // D5
      playTone(ctx, 880.0, 0.22, 0.65, 0.2, 'sine'); // A5
    } else if (noticeType === '대여·반납') {
      // 깔끔한 학교 벨 3음
      playTone(ctx, 523.25, 0.0, 0.28, 0.18, 'sine'); // C5
      playTone(ctx, 659.25, 0.18, 0.28, 0.18, 'sine'); // E5
      playTone(ctx, 783.99, 0.36, 0.55, 0.2, 'sine'); // G5
    } else {
      // 일반안내: 차분한 4음 하모니
      playTone(ctx, 523.25, 0.0, 0.3, 0.14, 'sine'); // C5
      playTone(ctx, 659.25, 0.18, 0.3, 0.14, 'sine'); // E5
      playTone(ctx, 783.99, 0.36, 0.35, 0.15, 'sine'); // G5
      playTone(ctx, 1046.5, 0.54, 0.65, 0.16, 'sine'); // C6
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 선택적 TTS 음성 안내 (한국어 지원 브라우저에서 동작)
 */
export function speakNoticeText(type: NoticeType, title: string, content: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(`${type}. ${title}. ${content}`);
    utterance.lang = 'ko-KR';
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // TTS 미지원 환경 무시
  }
}

export function stopSpeaking() {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // 무시
  }
}
