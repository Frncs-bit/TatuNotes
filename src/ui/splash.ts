// Animação de entrada minimalista estilo Manim (eixos suaves + 1 anel Create() + emblema oficial do tatu).
// Roda em Canvas 2D HiDPI a 60 FPS, adapta-se ao tema ativo (Floresta / Lazuli / Grimório),
// centraliza exatamente no emblema via getBoundingClientRect() e possui failsafes rígidos para WebView2.
import { getThemeCanvasPalette } from './theme';

const TOTAL_MS = 1750;
const LEAVE_AT_MS = 1340;
const REDUCED_TOTAL_MS = 480;
const REDUCED_LEAVE_AT_MS = 240;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
const rushFrom = (t: number) => {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
};
const thereAndBack = (t: number) => {
  const x = clamp01(t);
  return Math.sin(x * Math.PI);
};

export function playEntranceSplash(): void {
  if (document.getElementById('tatu-splash')) return;

  try {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const pal = getThemeCanvasPalette();

    const overlay = document.createElement('div');
    overlay.id = 'tatu-splash';
    overlay.className = 'tatu-splash';
    overlay.setAttribute('role', 'presentation');
    overlay.innerHTML = `
      <canvas class="tatu-splash-canvas" aria-hidden="true"></canvas>
      <div class="tatu-splash-center">
        <div class="tatu-splash-emblem">
          <img src="./tatu-mark.png" alt="TatuNotes" decoding="async" />
        </div>
        <div class="tatu-splash-title">TatuNotes</div>
      </div>
    `;
    document.body.appendChild(overlay);

    const canvas = overlay.querySelector<HTMLCanvasElement>('.tatu-splash-canvas')!;
    const ctx = canvas.getContext('2d');
    const emblem = overlay.querySelector<HTMLElement>('.tatu-splash-emblem')!;
    const title = overlay.querySelector<HTMLElement>('.tatu-splash-title')!;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const getViewportSize = () => ({
      w: Math.max(320, window.innerWidth || document.documentElement.clientWidth || 1180),
      h: Math.max(320, window.innerHeight || document.documentElement.clientHeight || 780),
    });

    const resize = () => {
      const vp = getViewportSize();
      width = vp.w;
      height = vp.h;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    let rafId = 0;
    let finished = false;
    let leaving = false;
    let removeTimer = 0;
    let leaveFailsafe = 0;
    let hardFailsafe = 0;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (removeTimer) clearTimeout(removeTimer);
      if (leaveFailsafe) clearTimeout(leaveFailsafe);
      if (hardFailsafe) clearTimeout(hardFailsafe);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
      overlay.removeEventListener('click', skipNow);
      overlay.remove();
    };

    const startLeaving = (immediate = false) => {
      if (leaving || finished) return;
      leaving = true;
      overlay.classList.add('is-leaving');
      removeTimer = window.setTimeout(cleanup, immediate ? 200 : 400);
    };

    const skipNow = () => startLeaving(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        startLeaving(true);
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKey);
    overlay.addEventListener('click', skipNow);

    if (reduced) {
      emblem.style.opacity = '1';
      emblem.style.transform = 'scale(1)';
      title.style.opacity = '1';
      title.style.transform = 'translateY(0)';
      leaveFailsafe = window.setTimeout(() => startLeaving(false), REDUCED_LEAVE_AT_MS);
      hardFailsafe = window.setTimeout(cleanup, REDUCED_TOTAL_MS + 220);
      return;
    }

    leaveFailsafe = window.setTimeout(() => startLeaving(false), LEAVE_AT_MS + 420);
    hardFailsafe = window.setTimeout(cleanup, TOTAL_MS + 1000);

    let start: number | null = null;

    const drawFrame = (now: number) => {
      if (finished) return;
      if (start === null) start = now;
      const elapsed = Math.max(0, now - start);
      const tNorm = clamp01(elapsed / TOTAL_MS);

      const vp = getViewportSize();
      if (vp.w !== width || vp.h !== height) resize();

      if (elapsed >= LEAVE_AT_MS && !leaving) {
        startLeaving(false);
      }

      if (ctx) {
        try {
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = pal.bg;
          ctx.fillRect(0, 0, width, height);

          // Centro exato do emblema na tela (alinhamento pixel-perfect)
          const rect = emblem.getBoundingClientRect();
          const cx = rect.width > 0 ? rect.left + rect.width / 2 : width / 2;
          const cy = rect.height > 0 ? rect.top + rect.height / 2 : height / 2 - 24;
          const ringR = (rect.width > 0 ? rect.width * 0.5 : 54) + 22;

          // 1) Apenas 2 eixos minimalistas sutis cruzando o centro (estilo Manim Axes)
          const axisP = rushFrom(elapsed / 420);
          const axisFade = 1 - smooth((elapsed - 1080) / 420) * 0.7;
          if (axisP > 0.01) {
            const halfX = Math.min(width * 0.24, 210) * axisP;
            const halfY = Math.min(height * 0.22, 165) * axisP;
            ctx.save();
            ctx.strokeStyle = pal.inkMuted;
            ctx.globalAlpha = 0.22 * axisFade;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cx - halfX, cy);
            ctx.lineTo(cx + halfX, cy);
            ctx.moveTo(cx, cy - halfY);
            ctx.lineTo(cx, cy + halfY);
            ctx.stroke();
            ctx.restore();
          }

          // 2) Único anel circular limpo desenhado progressivamente (Create(Circle))
          const ringP = rushFrom((elapsed - 90) / 560);
          if (ringP > 0.005) {
            ctx.save();
            ctx.strokeStyle = pal.localAccent;
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.globalAlpha = 0.78 * (1 - smooth((elapsed - 1150) / 400) * 0.5);
            ctx.beginPath();
            ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ringP);
            ctx.stroke();
            ctx.restore();
          }

          // 3) Pulso suave único ao revelar o emblema
          const pulseT = (elapsed - 480) / 560;
          if (pulseT > 0 && pulseT < 1) {
            const pulseR = ringR + 28 * rushFrom(pulseT);
            ctx.save();
            ctx.strokeStyle = pal.localAccent;
            ctx.lineWidth = 1.6 * (1 - pulseT);
            ctx.globalAlpha = thereAndBack(pulseT) * 0.45;
            ctx.beginPath();
            ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          ctx.restore();
        } catch {
          /* nunca trava a splash em caso de erro de canvas */
        }
      }

      // 4) Revelação suave do emblema do tatu e título
      const emblemP = rushFrom((elapsed - 280) / 420);
      emblem.style.opacity = String(emblemP);
      emblem.style.transform = `scale(${(0.84 + 0.16 * emblemP).toFixed(4)})`;

      const titleP = rushFrom((elapsed - 540) / 380);
      title.style.opacity = String(titleP);
      title.style.transform = `translateY(${((1 - titleP) * 8).toFixed(2)}px)`;

      if (tNorm < 1) {
        rafId = requestAnimationFrame(drawFrame);
      } else if (!leaving) {
        startLeaving(false);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
  } catch {
    document.getElementById('tatu-splash')?.remove();
  }
}
