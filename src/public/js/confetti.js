import { prefersReducedMotion } from './shared.js';

const COLORS = ['#e3c25a', '#f7e5a8', '#b8294a', '#79a3b1', '#eef4fb', '#d94a6a'];

export function burstConfetti() {
  if (prefersReducedMotion()) return;
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pieces = Array.from({ length: 76 }, () => {
    const shapeRoll = Math.random();
    const shape = shapeRoll < 0.28 ? 'diamond' : shapeRoll < 0.48 ? 'dot' : 'ribbon';
    return {
      x: w * 0.5 + (Math.random() - 0.5) * 110,
      y: h * 0.42 + (Math.random() - 0.5) * 50,
      vx: (Math.random() - 0.5) * 10.5,
      vy: -(Math.random() * 9 + 4.5),
      size: shape === 'dot' ? Math.random() * 3.5 + 2.2 : Math.random() * 7 + 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.22,
      tilt: Math.random() * Math.PI,
      vtilt: (Math.random() - 0.5) * 0.14,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      shape,
      life: 1,
      decay: 0.011 + Math.random() * 0.008,
    };
  });

  let rafId = null;
  function frame() {
    ctx.clearRect(0, 0, w, h);
    let alive = 0;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.18;
      p.vx *= 0.975;
      p.rot += p.vrot;
      p.tilt += p.vtilt;
      p.life -= p.decay;

      if (p.life > 0 && p.y < h + 30) {
        alive += 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;

        if (p.shape === 'diamond') {
          const s = p.size;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.34, -s * 0.34);
          ctx.lineTo(s, 0);
          ctx.lineTo(s * 0.34, s * 0.34);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.34, s * 0.34);
          ctx.lineTo(-s, 0);
          ctx.lineTo(-s * 0.34, -s * 0.34);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'dot') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(p.tilt))));
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.5);
        }
        ctx.restore();
      }
    }

    if (alive > 0) {
      rafId = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, w, h);
      cancelAnimationFrame(rafId);
    }
  }
  rafId = requestAnimationFrame(frame);
}
