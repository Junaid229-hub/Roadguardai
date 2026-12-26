import { useEffect, useRef } from 'react';

interface PulsePacket {
  axis: 'x' | 'z';
  laneIndex: number;
  progress: number;
  speed: number;
  direction: 1 | -1;
}

interface InfraNode {
  gx: number;
  gz: number;
  phase: number;
  tier: 'primary' | 'secondary';
}

/**
 * Lightweight 3D perspective-projected smart-city road network & terrain background.
 * Renders an understated dark topographic mesh, thin glowing arterial road lines,
 * illuminated infrastructure nodes, and subtle mouse parallax without heavy WebGL bundles.
 */
export default function RoadNetworkBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animationFrameId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Subtle pointer parallax targets
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;

    // 3D grid configuration
    const cols = 18;
    const rows = 14;
    const spacingX = 115;
    const spacingZ = 105;

    // Highlighted arterial roads (subset of grid lines)
    const primaryCols = new Set([4, 9, 14]);
    const primaryRows = new Set([3, 7, 11]);

    // Infrastructure nodes at key intersections
    const nodes: InfraNode[] = [
      { gx: 4, gz: 3, phase: 0.2, tier: 'primary' },
      { gx: 9, gz: 3, phase: 1.4, tier: 'secondary' },
      { gx: 14, gz: 3, phase: 2.5, tier: 'primary' },
      { gx: 4, gz: 7, phase: 3.1, tier: 'secondary' },
      { gx: 9, gz: 7, phase: 0.9, tier: 'primary' },
      { gx: 14, gz: 7, phase: 4.2, tier: 'secondary' },
      { gx: 4, gz: 11, phase: 1.8, tier: 'secondary' },
      { gx: 9, gz: 11, phase: 5.0, tier: 'primary' },
      { gx: 14, gz: 11, phase: 2.9, tier: 'secondary' },
      { gx: 6, gz: 5, phase: 0.5, tier: 'secondary' },
      { gx: 12, gz: 9, phase: 3.7, tier: 'secondary' },
    ];

    // Slow, restrained traffic/telemetry signal pulses along major road arteries
    const pulses: PulsePacket[] = [
      { axis: 'z', laneIndex: 4, progress: 0.15, speed: 0.0012, direction: 1 },
      { axis: 'z', laneIndex: 9, progress: 0.62, speed: 0.0009, direction: -1 },
      { axis: 'z', laneIndex: 14, progress: 0.35, speed: 0.0011, direction: 1 },
      { axis: 'x', laneIndex: 3, progress: 0.22, speed: 0.0010, direction: 1 },
      { axis: 'x', laneIndex: 7, progress: 0.78, speed: 0.0008, direction: -1 },
      { axis: 'x', laneIndex: 11, progress: 0.45, speed: 0.0010, direction: 1 },
    ];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (reducedMotion) return;
      pointerX = (e.clientX / Math.max(width, 1) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(height, 1) - 0.5) * 2;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    // Terrain elevation function (smooth, gentle topographic hills)
    const getElevation = (gx: number, gz: number, t: number) => {
      const wave1 = Math.sin(gx * 0.42 + t * 0.22) * Math.cos(gz * 0.36 - t * 0.16) * 24;
      const wave2 = Math.sin((gx + gz) * 0.24 - t * 0.12) * 14;
      // Slight central valley for visual hierarchy
      const distCenter = Math.abs(gx - cols / 2) / (cols / 2);
      const ridge = distCenter * distCenter * 34;
      return wave1 + wave2 - ridge;
    };

    // 3D perspective projection
    const project = (
      x: number,
      y: number,
      z: number,
      camX: number,
      camY: number
    ): { sx: number; sy: number; depth: number; scale: number } | null => {
      const fov = Math.min(width, 1440) * 0.78;
      const zOffset = z + 380;
      if (zOffset <= 40) return null;

      // Subtle camera pitch tilt (~26 deg)
      const tilt = 0.44;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      const relX = x - camX;
      const relY = y - camY;
      const relZ = zOffset;

      const rotY = relY * cosT - relZ * sinT;
      const rotZ = relY * sinT + relZ * cosT;
      if (rotZ <= 60) return null;

      const scale = fov / rotZ;
      const sx = width * 0.5 + relX * scale;
      const sy = height * 0.64 + rotY * scale;

      const depth = Math.max(0, Math.min(1, 1 - (rotZ - 260) / 1450));
      return { sx, sy, depth, scale };
    };

    const drawFrame = (timeMs: number) => {
      const t = reducedMotion ? 1.8 : timeMs * 0.001;

      // Smooth parallax interpolation
      smoothX += (pointerX - smoothX) * 0.035;
      smoothY += (pointerY - smoothY) * 0.035;

      const camX = smoothX * 55 + Math.sin(t * 0.08) * 18;
      const camY = -245 + smoothY * 18;

      // Base atmospheric fill
      ctx.clearRect(0, 0, width, height);

      // Subtle horizon radial illumination
      const horizonGlow = ctx.createRadialGradient(
        width * 0.5 + smoothX * 40,
        height * 0.34,
        20,
        width * 0.5,
        height * 0.46,
        Math.max(width * 0.65, 520)
      );
      horizonGlow.addColorStop(0, 'rgba(53, 182, 232, 0.09)');
      horizonGlow.addColorStop(0.42, 'rgba(22, 140, 186, 0.045)');
      horizonGlow.addColorStop(1, 'rgba(8, 13, 22, 0)');
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, height);

      // Compute projected 3D mesh points
      const grid: ({ sx: number; sy: number; depth: number; scale: number } | null)[][] = [];
      const driftZ = reducedMotion ? 0 : (t * 8) % spacingZ;

      for (let r = 0; r <= rows; r++) {
        grid[r] = [];
        const worldZ = r * spacingZ - driftZ;
        for (let c = 0; c <= cols; c++) {
          const worldX = (c - cols / 2) * spacingX;
          const elev = getElevation(c, r - driftZ / spacingZ, t);
          grid[r][c] = project(worldX, elev, worldZ, camX, camY);
        }
      }

      // Draw longitudinal terrain & road lines (depth direction)
      for (let c = 0; c <= cols; c++) {
        const isPrimary = primaryCols.has(c);
        ctx.beginPath();
        let started = false;

        for (let r = 0; r <= rows; r++) {
          const pt = grid[r][c];
          if (!pt) continue;
          if (!started) {
            ctx.moveTo(pt.sx, pt.sy);
            started = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        }

        if (isPrimary) {
          const grad = ctx.createLinearGradient(0, height * 0.25, 0, height);
          grad.addColorStop(0, 'rgba(53, 182, 232, 0.04)');
          grad.addColorStop(0.45, 'rgba(53, 182, 232, 0.24)');
          grad.addColorStop(1, 'rgba(22, 140, 186, 0.08)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.25;
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
          ctx.lineWidth = 0.75;
        }
        ctx.stroke();
      }

      // Draw latitudinal terrain & cross-corridor lines
      for (let r = 0; r <= rows; r++) {
        const isPrimary = primaryRows.has(r);
        const depthFade = Math.sin((r / rows) * Math.PI);
        ctx.beginPath();
        let started = false;

        for (let c = 0; c <= cols; c++) {
          const pt = grid[r][c];
          if (!pt) continue;
          if (!started) {
            ctx.moveTo(pt.sx, pt.sy);
            started = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        }

        if (isPrimary) {
          ctx.strokeStyle = `rgba(53, 182, 232, ${(0.18 * depthFade + 0.03).toFixed(3)})`;
          ctx.lineWidth = 1.15;
        } else {
          ctx.strokeStyle = `rgba(148, 163, 184, ${(0.065 * depthFade + 0.015).toFixed(3)})`;
          ctx.lineWidth = 0.7;
        }
        ctx.stroke();
      }

      // Draw gentle diagonal urban connector roads
      const connectors: [number, number, number, number][] = [
        [2, 2, 9, 7],
        [15, 3, 9, 7],
        [4, 7, 12, 11],
        [14, 7, 6, 12],
      ];
      ctx.lineWidth = 1;
      for (const [c1, r1, c2, r2] of connectors) {
        const p1 = grid[r1]?.[c1];
        const p2 = grid[r2]?.[c2];
        if (!p1 || !p2) continue;
        const grad = ctx.createLinearGradient(p1.sx, p1.sy, p2.sx, p2.sy);
        grad.addColorStop(0, 'rgba(53, 182, 232, 0.03)');
        grad.addColorStop(0.5, 'rgba(53, 182, 232, 0.16)');
        grad.addColorStop(1, 'rgba(53, 182, 232, 0.03)');
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.stroke();
      }

      // Draw illuminated infrastructure nodes with subtle elevation beacons
      for (const node of nodes) {
        const worldX = (node.gx - cols / 2) * spacingX;
        const worldZ = node.gz * spacingZ - driftZ;
        if (worldZ < 20) continue;

        const elev = getElevation(node.gx, node.gz - driftZ / spacingZ, t);
        const basePt = project(worldX, elev, worldZ, camX, camY);
        const topPt = project(worldX, elev - (node.tier === 'primary' ? 28 : 16), worldZ, camX, camY);
        if (!basePt || !topPt) continue;

        const breathe = reducedMotion ? 0.75 : 0.55 + 0.45 * Math.sin(t * 1.4 + node.phase);
        const alpha = basePt.depth * (node.tier === 'primary' ? 0.75 : 0.45) * breathe;

        // Subtle vertical elevation stem
        ctx.beginPath();
        ctx.moveTo(basePt.sx, basePt.sy);
        ctx.lineTo(topPt.sx, topPt.sy);
        ctx.strokeStyle = `rgba(53, 182, 232, ${(alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.stroke();

        // Soft halo glow
        const haloRadius = (node.tier === 'primary' ? 14 : 9) * Math.max(0.5, basePt.scale);
        const halo = ctx.createRadialGradient(topPt.sx, topPt.sy, 0.5, topPt.sx, topPt.sy, haloRadius);
        halo.addColorStop(0, `rgba(53, 182, 232, ${(alpha * 0.55).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(53, 182, 232, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(topPt.sx, topPt.sy, haloRadius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp illuminated core node
        ctx.fillStyle = `rgba(224, 245, 255, ${(alpha * 0.95).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(topPt.sx, topPt.sy, node.tier === 'primary' ? 2.1 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw restrained flowing signal pulses along arterial routes
      if (!reducedMotion) {
        for (const p of pulses) {
          p.progress += p.speed * p.direction;
          if (p.progress > 1) p.progress = 0;
          if (p.progress < 0) p.progress = 1;

          const gx = p.axis === 'x' ? p.progress * cols : p.laneIndex;
          const gz = p.axis === 'z' ? p.progress * rows : p.laneIndex;
          const worldX = (gx - cols / 2) * spacingX;
          const worldZ = gz * spacingZ - driftZ;
          if (worldZ < 20) continue;

          const elev = getElevation(gx, gz - driftZ / spacingZ, t);
          const pt = project(worldX, elev, worldZ, camX, camY);
          if (!pt) continue;

          const glowR = 11 * Math.max(0.5, pt.scale);
          const grad = ctx.createRadialGradient(pt.sx, pt.sy, 0.5, pt.sx, pt.sy, glowR);
          grad.addColorStop(0, `rgba(53, 182, 232, ${(0.6 * pt.depth).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(53, 182, 232, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, glowR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(241, 245, 249, ${(0.85 * pt.depth).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        animationFrameId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(0);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', handleMouseMove);
      if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#080D16]"
    >
      <canvas ref={canvasRef} className="block w-full h-full opacity-85" />
      {/* Atmospheric top & bottom readability vignette masks */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 60% at 50% 0%, rgba(22, 140, 186, 0.11) 0%, rgba(8, 13, 22, 0) 65%), linear-gradient(180deg, rgba(8, 13, 22, 0.72) 0%, rgba(8, 13, 22, 0.25) 38%, rgba(8, 13, 22, 0.58) 78%, rgba(8, 13, 22, 0.92) 100%)'
        }}
      />
    </div>
  );
}
