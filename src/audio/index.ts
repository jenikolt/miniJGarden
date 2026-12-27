// audio/index.ts — жизненный цикл звука: разблокировка жестом, iOS, сворачивание вкладки, громкость.
import type { Place, Quality, Volumes } from '../core/types.ts';
import { createSoundscape } from './soundscape.ts';
import type { SoundCtx, Soundscape } from './soundscape.ts';

declare global { // старый и новый Safari
  var webkitAudioContext: typeof AudioContext | undefined;
  interface Navigator { audioSession?: { type: string } }
}

export function createAudio(ctx: SoundCtx & { quality: Pick<Quality, 'mobile'> }) {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  const vol: Volumes = { master: 0.75, music: 0.75, wind: 0.75, water: 0.75, shishi: 0.75, plaques: 0.75, chimes: 0.75, life: 0.75, hands: 0.75 };
  let ac: AudioContext | null = null, sc: Soundscape | null = null, enabled = true, offTimer = 0, view: Place = 'garden';
  ctx.bus.on('view:change', (d) => { view = d.view; }); // игрок мог сесть за столик до первого звука
  const hidden = () => typeof document !== 'undefined' && document.hidden;
  const live = () => !!ac && enabled && ac.state === 'running';
  const later = (fn: () => void) => { if (globalThis.requestIdleCallback as typeof requestIdleCallback | undefined) requestIdleCallback(fn, { timeout: 400 }); else setTimeout(fn, 40); };

  function resume() {
    if (!ac || !enabled || hidden() || ac.state === 'running' || ac.state === 'closed') return;
    ac.resume()?.catch?.(() => {}); // 'interrupted' (звонок, Siri) тоже снимается отсюда, при следующем касании
  }
  function suspendSoon(ms: number) { clearTimeout(offTimer); offTimer = setTimeout(() => { if (ac?.state === 'running' && (!enabled || hidden())) ac.suspend().catch(() => {}); }, ms); }

  /** Вызывать синхронно из обработчика жеста. Повторные вызовы безопасны. */
  function unlock() {
    if (!AC || !enabled) return;
    if (!ac) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* старый Safari */ } // звук при беззвучном переключателе
      try { ac = new AC({ latencyHint: 'balanced' }); } catch { try { ac = new AC(); } catch { return; } }
      const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0); // пустой буфер будит iOS
      resume();
      sc = createSoundscape(ac, ctx, { mobile: !!ctx.quality?.mobile, view, live, defer: later });
      sc.setVolumes(vol); sc.fadeTo(1, 3);
      for (const ev of ['pointerup', 'touchend', 'keydown']) addEventListener(ev, resume, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (hidden()) { sc!.fadeTo(0, 0.12); suspendSoon(150); } else if (enabled) { clearTimeout(offTimer); resume(); sc!.fadeTo(1, 1.2); }
      });
      addEventListener('pageshow', resume);
      return;
    }
    clearTimeout(offTimer); resume(); sc!.fadeTo(1, 0.8);
  }

  return {
    unlock,
    get enabled() { return enabled; },
    get context() { return ac; }, get scape() { return sc; }, // для проверки
    setEnabled(on: boolean) {
      enabled = !!on;
      if (enabled) unlock(); else if (sc) { sc.fadeTo(0, 0.5); suspendSoon(700); } // выключенный звук не тратит CPU
    },
    setVolumes(v: Partial<Volumes> = {}) { for (const k in vol) if (Number.isFinite(v[k as keyof Volumes])) vol[k as keyof Volumes] = Math.min(1, Math.max(0, v[k as keyof Volumes]!)); sc?.setVolumes(vol); },
    /** Короткий пример группы после движения ползунка; при выключенном звуке молчит. */
    preview(group: keyof Volumes) { if (live()) sc!.preview(group); },
    update(dt: number, t: number) { if (live()) sc!.update(dt, t); },
  };
}
