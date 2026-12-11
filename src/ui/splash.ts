// Animação de entrada estilo Manim (NumberPlane + Create() paramétrico + convergência no ícone do tatu).
// Roda em Canvas 2D HiDPI a 60 FPS, adapta-se ao tema ativo (Floresta / Lazuli / Grimório),
// possui failsafes rígidos contra throttling/rAF pausado no WebView2 e respeita prefers-reduced-motion.
import { getThemeCanvasPalette } from './theme';

const TOTAL_MS = 2050;
const LEAVE_AT_MS = 1620;
const REDUCED_TOTAL_MS = 520;
const REDUCED_LEAVE_AT_MS = 260;

// Rate functions clássicas do Manim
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
        <div class="tatu-splash-sub">grafo · notas · local-first</div>
      </div>
      <span class="tatu-splash-hint">Clique ou Esc para pular</span>
    `;
    document.body.appendChild(overlay);

    const canvas = overlay.querySelector<HTMLCanvasElement>('.tatu-splash-canvas')!;
    const ctx = canvas.getContext('2d');
    const emblem = overlay.querySelector<HTMLElement>('.tatu-splash-emblem')!;
    const title = overlay.querySelector<HTMLElement>('.tatu-splash-title')!;
    const sub = overlay.querySelector<HTMLElement>('.tatu-splash-sub')!;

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
      removeTimer = window.setTimeout(cleanup, immediate ? 220 : 440);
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
      sub.style.opacity = '1';
      sub.style.transform = 'translateY(0)';
      leaveFailsafe = window.setTimeout(() => startLeaving(false), REDUCED_LEAVE_AT_MS);
      hardFailsafe = window.setTimeout(cleanup, REDUCED_TOTAL_MS + 250);
      return;
    }

    // Failsafes rígidos independentes do rAF: garantem que a vinheta nunca trave a tela no WebView2
    leaveFailsafe = window.setTimeout(() => startLeaving(false), LEAVE_AT_MS + 450);
    hardFailsafe = window.setTimeout(cleanup, TOTAL_MS + 1100);

    let start: number | null = null;

    const drawFrame = (now: number) => {
      if (finished) return;
      if (start === null) start = now;
      const elapsed = Math.max(0, now - start);
      const tNorm = clamp01(elapsed / TOTAL_MS);

      // Re-sincroniza se o WebView2 mudou o tamanho inicial do HWND após o 1º frame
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

          const cx = width / 2;
          const cy = height / 2 - 22;
          const unit = Math.max(46, Math.min(72, Math.min(width, height) / 10));

          // 1) Manim NumberPlane (grade cartesiana + eixos com pontas de seta)
          const gridAlpha = smooth(elapsed / 380) * (1 - smooth((elapsed - 1350) / 550) * 0.45);
          if (gridAlpha > 0.005) {
            const cols = Math.ceil(width / unit / 2) + 1;
            const rows = Math.ceil(height / unit / 2) + 1;

            ctx.save();
            ctx.strokeStyle = pal.edgeDefault;
            ctx.globalAlpha = gridAlpha * 0.28;
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            for (let i = -cols * 2; i <= cols * 2; i++) {
              const x = cx + (i * unit) / 2;
              ctx.moveTo(x, 0);
              ctx.lineTo(x, height);
            }
            for (let j = -rows * 2; j <= rows * 2; j++) {
              const y = cy + (j * unit) / 2;
              ctx.moveTo(0, y);
              ctx.lineTo(width, y);
            }
            ctx.stroke();

            ctx.globalAlpha = gridAlpha * 0.58;
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = -cols; i <= cols; i++) {
              const x = cx + i * unit;
              ctx.moveTo(x, 0);
              ctx.lineTo(x, height);
            }
            for (let j = -rows; j <= rows; j++) {
              const y = cy + j * unit;
              ctx.moveTo(0, y);
              ctx.lineTo(width, y);
            }
            ctx.stroke();

            const axisGrow = rushFrom((elapsed - 50) / 480);
            const halfW = width * 0.44 * axisGrow;
            const halfH = height * 0.42 * axisGrow;
            ctx.strokeStyle = pal.inkMuted;
            ctx.globalAlpha = gridAlpha * 0.62;
            ctx.lineWidth = 1.35;
            ctx.beginPath();
            ctx.moveTo(cx - halfW, cy);
            ctx.lineTo(cx + halfW, cy);
            ctx.moveTo(cx, cy - halfH);
            ctx.lineTo(cx, cy + halfH);
            ctx.stroke();

            if (axisGrow > 0.35) {
              ctx.fillStyle = pal.inkMuted;
              ctx.beginPath();
              ctx.moveTo(cx + halfW + 5, cy);
              ctx.lineTo(cx + halfW - 4, cy - 3.5);
              ctx.lineTo(cx + halfW - 4, cy + 3.5);
              ctx.closePath();
              ctx.fill();
              ctx.beginPath();
              ctx.moveTo(cx, cy - halfH - 5);
              ctx.lineTo(cx - 3.5, cy - halfH + 4);
              ctx.lineTo(cx + 3.5, cy - halfH + 4);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          }

          // 2) Curvas paramétricas estilo Create() — anéis + espiral áurea + hexágono de grafo
          const ringProgress = rushFrom((elapsed - 120) / 640);
          const outerR = Math.max(48, Math.min(138, Math.min(width, height) * 0.21));
          const innerR = outerR * 0.64;

          if (ringProgress > 0.005) {
            ctx.save();

            ctx.strokeStyle = pal.localAccent;
            ctx.lineWidth = 2.2;
            ctx.globalAlpha = 0.85 * (1 - smooth((elapsed - 1400) / 480) * 0.5);
            ctx.beginPath();
            ctx.arc(cx, cy, outerR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ringProgress);
            ctx.stroke();

            ctx.save();
            ctx.setLineDash([6, 5]);
            ctx.strokeStyle = pal.prereqArrow;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx, cy, innerR, Math.PI / 2, Math.PI / 2 - Math.PI * 2 * ringProgress, true);
            ctx.stroke();
            ctx.restore();

            const spiralT = rushFrom((elapsed - 180) / 720);
            const steps = Math.max(2, Math.floor(140 * spiralT));
            ctx.strokeStyle = pal.prereqStroke;
            ctx.lineWidth = 1.8;
            ctx.globalAlpha = 0.78 * (1 - smooth((elapsed - 1250) / 420) * 0.7);
            ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const u = i / 140;
              const theta = u * Math.PI * 3.5 - Math.PI * 0.75;
              const r = outerR * 1.18 * (1 - u * 0.72);
              const px = cx + Math.cos(theta) * r;
              const py = cy + Math.sin(theta) * r;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();

            const hexP = smooth((elapsed - 260) / 620);
            const hexSpin = (elapsed / 1000) * 0.35;
            const pts: Array<{ x: number; y: number }> = [];
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2 + hexSpin - Math.PI / 6;
              const rad = outerR * (1.28 - 0.28 * hexP);
              pts.push({ x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad });
            }

            ctx.strokeStyle = pal.edgeLocal;
            ctx.lineWidth = 1.1;
            ctx.globalAlpha = hexP * 0.45 * (1 - smooth((elapsed - 1350) / 450) * 0.6);
            ctx.beginPath();
            for (let k = 0; k < 6; k++) {
              const a = pts[k];
              const b = pts[(k + 1) % 6];
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
            }
            ctx.stroke();

            ctx.fillStyle = pal.localAccent;
            ctx.globalAlpha = hexP * 0.9 * (1 - smooth((elapsed - 1350) / 450) * 0.5);
            for (const p of pts) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
              ctx.fill();
            }

            ctx.restore();
          }

          // 3) Flash radial sincronizado com a revelação do tatu
          const pulseT = (elapsed - 580) / 620;
          if (pulseT > 0 && pulseT < 1) {
            const pulseR = innerR * 0.8 + outerR * 0.85 * rushFrom(pulseT);
            ctx.save();
            ctx.strokeStyle = pal.localAccent;
            ctx.lineWidth = 2.6 * (1 - pulseT);
            ctx.globalAlpha = thereAndBack(pulseT) * 0.72;
            ctx.beginPath();
            ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          ctx.restore();
        } catch {
          /* nunca bloqueia a saída da splash em caso de falha de contexto 2D */
        }
      }

      // 4) Revelação do emblema do tatu e tipografia
      const emblemP = rushFrom((elapsed - 460) / 440);
      emblem.style.opacity = String(emblemP);
      emblem.style.transform = `scale(${(0.74 + 0.26 * emblemP).toFixed(4)})`;

      const titleP = rushFrom((elapsed - 700) / 400);
      title.style.opacity = String(titleP);
      title.style.transform = `translateY(${((1 - titleP) * 10).toFixed(2)}px)`;

      const subP = rushFrom((elapsed - 880) / 360);
      sub.style.opacity = String(subP);
      sub.style.transform = `translateY(${((1 - subP) * 6).toFixed(2)}px)`;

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
