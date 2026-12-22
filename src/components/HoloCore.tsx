import { useEffect, useRef } from 'react';

interface HoloCoreProps {
  size?: number;
  activeState?: 'idle' | 'listening' | 'thinking' | 'speaking';
  className?: string;
}

export function HoloCore({ size = 220, activeState = 'idle', className = '' }: HoloCoreProps) {
  const glowColor =
    activeState === 'listening'
      ? '#38BDF8'
      : activeState === 'thinking'
        ? '#007BFF'
        : '#00E5FF';

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 rounded-full opacity-30 blur-2xl animate-core-breathe"
        style={{
          background: `radial-gradient(circle, ${glowColor} 0%, rgba(0,123,255,0.22) 45%, transparent 72%)`,
        }}
      />
      <svg
        viewBox="0 0 240 240"
        className="relative w-full h-full overflow-visible"
        fill="none"
      >
        <defs>
          <radialGradient id="starkCoreSphere" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F5FAFF" stopOpacity="0.95" />
            <stop offset="28%" stopColor={glowColor} stopOpacity="0.85" />
            <stop offset="70%" stopColor="#007BFF" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#050B16" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Outer calibrated ring */}
        <g className="animate-orbit-slow" style={{ transformOrigin: '120px 120px' }}>
          <circle
            cx="120"
            cy="120"
            r="108"
            stroke="rgba(0,229,255,0.28)"
            strokeWidth="1.2"
            strokeDasharray="6 10"
          />
          <circle
            cx="120"
            cy="120"
            r="98"
            stroke="rgba(0,229,255,0.55)"
            strokeWidth="1.8"
            strokeDasharray="58 46 22 46"
          />
        </g>

        {/* Counter-rotating telemetry arc */}
        <g className="animate-orbit-reverse" style={{ transformOrigin: '120px 120px' }}>
          <circle
            cx="120"
            cy="120"
            r="80"
            stroke="rgba(0,123,255,0.72)"
            strokeWidth="2.5"
            strokeDasharray="36 28 90 30"
          />
          <circle
            cx="120"
            cy="120"
            r="68"
            stroke="rgba(245,250,255,0.25)"
            strokeWidth="1"
            strokeDasharray="3 7"
          />
        </g>

        {/* Inner containment ring */}
        <circle
          cx="120"
          cy="120"
          r="54"
          stroke={glowColor}
          strokeOpacity="0.7"
          strokeWidth="1.6"
        />

        {/* Core energy sphere */}
        <circle
          cx="120"
          cy="120"
          r="46"
          fill="url(#starkCoreSphere)"
          className="animate-core-breathe"
          style={{ transformOrigin: '120px 120px' }}
        />

        {/* Geometric lattice */}
        <polygon
          points="120,88 148,104 148,136 120,152 92,136 92,104"
          stroke="#F5FAFF"
          strokeOpacity="0.75"
          strokeWidth="1.2"
        />
        <circle cx="120" cy="120" r="14" fill="#F5FAFF" fillOpacity="0.92" />
      </svg>

      {(activeState === 'speaking' || activeState === 'listening') && (
        <div className="absolute -bottom-3 flex items-center gap-1.5 h-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="w-1 h-4 rounded-full bg-[#00E5FF] animate-voice-bar"
              style={{ animationDelay: `${i * 120}ms` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ParticleField() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const count = 42;
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.25,
      r: Math.random() * 1.6 + 0.6,
    }));

    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < count; i++) {
        const p = particles[i];
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0) p.x = w;
          if (p.x > w) p.x = 0;
          if (p.y < 0) p.y = h;
          if (p.y > h) p.y = 0;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.32)';
        ctx.fill();

        for (let j = i + 1; j < count; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(0, 229, 255, ${0.09 * (1 - dist / 130)})`;
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }
      }

      if (!prefersReduced) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-0 opacity-75"
      aria-hidden="true"
    />
  );
}

export function BootScreen({ message = 'Initializing StudyAI environment...' }: { message?: string }) {
  return (
    <div className="min-h-screen bg-[#050B16] flex flex-col items-center justify-center gap-6 px-6">
      <HoloCore size={140} activeState="thinking" />
      <div className="text-center space-y-2">
        <p className="font-display text-lg tracking-[0.18em] text-[#F5FAFF]">
          STARK SOLUTIONS
        </p>
        <p className="text-sm text-[#8FA9C4]">{message}</p>
      </div>
    </div>
  );
}
