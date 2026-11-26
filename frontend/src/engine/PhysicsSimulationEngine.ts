import type { Clip, Composition, LayerPhysicsConfig } from '@/types/core';

export interface PhysicsOffset {
  dx: number;
  dy: number;
  dRotZ: number;
  vx: number;
  vy: number;
  angularVelocity: number;
}

export const DEFAULT_PHYSICS_CONFIG: LayerPhysicsConfig = {
  enabled: false,
  bodyType: 'dynamic',
  mass: 1.0,
  gravityX: 0,
  gravityY: 980,
  bounce: 0.62,
  friction: 0.22,
  airDrag: 0.02,
  initialVx: 0,
  initialVy: 0,
  angularVelocity: 0,
  collideFloor: true,
  collideLayers: true,
  floorY: 310,
};

interface BodyState {
  id: string;
  bodyType: 'dynamic' | 'static' | 'kinematic';
  startFrame: number;
  endFrame: number;
  baseX: number;
  baseY: number;
  baseRotZ: number;
  x: number;
  y: number;
  rotZ: number;
  vx: number;
  vy: number;
  angularVel: number;
  invMass: number;
  halfW: number;
  halfH: number;
  cfg: LayerPhysicsConfig;
}

const SUBSTEPS = 3;

export class PhysicsSimulationEngine {
  private static cachedSig = '';
  private static frameCache = new Map<number, Map<string, PhysicsOffset>>();
  private static activeBodies: BodyState[] = [];
  private static simulatedUpToFrame = -1;

  private static computeSignature(clips: Clip[], comp: Composition): string {
    const parts: string[] = [
      `${comp.width}x${comp.height}@${comp.fps}:${comp.durationFrames}`,
    ];
    for (const c of clips) {
      if (!c.physics?.enabled) continue;
      const p = c.physics;
      const hw = c.shapeConfig?.size?.[0] ?? (c.type === 'text' ? 280 : 320);
      const hh = c.shapeConfig?.size?.[1] ?? (c.type === 'text' ? 90 : 180);
      parts.push(
        [
          c.id,
          c.startFrame,
          c.durationFrames,
          c.transform.position[0].toFixed(2),
          c.transform.position[1].toFixed(2),
          c.transform.rotation[2].toFixed(2),
          c.transform.scale[0].toFixed(3),
          c.transform.scale[1].toFixed(3),
          hw,
          hh,
          p.bodyType,
          p.mass,
          p.gravityX,
          p.gravityY,
          p.bounce,
          p.friction,
          p.airDrag,
          p.initialVx,
          p.initialVy,
          p.angularVelocity,
          p.collideFloor ? 1 : 0,
          p.collideLayers ? 1 : 0,
          p.floorY,
        ].join('|')
      );
    }
    return parts.join(';');
  }

  private static initBodies(clips: Clip[], comp: Composition): BodyState[] {
    const bodies: BodyState[] = [];
    const defaultHalfW = Math.max(40, comp.width * 0.14);
    const defaultHalfH = Math.max(24, comp.height * 0.09);

    for (const c of clips) {
      if (!c.physics?.enabled) continue;
      const cfg = { ...DEFAULT_PHYSICS_CONFIG, ...c.physics };
      const rawW =
        c.type === 'shape' && c.shapeConfig?.size
          ? c.shapeConfig.size[0] * 0.5
          : c.type === 'text'
            ? Math.max(60, (c.textConfig?.fontSize ?? 48) * 2.2)
            : defaultHalfW;
      const rawH =
        c.type === 'shape' && c.shapeConfig?.size
          ? c.shapeConfig.size[1] * 0.5
          : c.type === 'text'
            ? Math.max(20, (c.textConfig?.fontSize ?? 48) * 0.75)
            : defaultHalfH;
      const sx = Math.abs(c.transform.scale[0] ?? 1);
      const sy = Math.abs(c.transform.scale[1] ?? 1);
      const mass = Math.max(0.05, cfg.mass);
      const isDynamic = cfg.bodyType === 'dynamic';

      bodies.push({
        id: c.id,
        bodyType: cfg.bodyType,
        startFrame: c.startFrame,
        endFrame: c.startFrame + c.durationFrames,
        baseX: c.transform.position[0] ?? 0,
        baseY: c.transform.position[1] ?? 0,
        baseRotZ: c.transform.rotation[2] ?? 0,
        x: c.transform.position[0] ?? 0,
        y: c.transform.position[1] ?? 0,
        rotZ: c.transform.rotation[2] ?? 0,
        vx: isDynamic ? cfg.initialVx : 0,
        vy: isDynamic ? cfg.initialVy : 0,
        angularVel: isDynamic ? cfg.angularVelocity : 0,
        invMass: isDynamic ? 1 / mass : 0,
        halfW: Math.max(12, rawW * sx),
        halfH: Math.max(12, rawH * sy),
        cfg,
      });
    }
    return bodies;
  }

  private static snapshot(bodies: BodyState[]): Map<string, PhysicsOffset> {
    const out = new Map<string, PhysicsOffset>();
    for (const b of bodies) {
      out.set(b.id, {
        dx: b.x - b.baseX,
        dy: b.y - b.baseY,
        dRotZ: b.rotZ - b.baseRotZ,
        vx: b.vx,
        vy: b.vy,
        angularVelocity: b.angularVel,
      });
    }
    return out;
  }

  private static stepOneFrame(bodies: BodyState[], f: number, dtFrame: number): void {
    const dt = dtFrame / SUBSTEPS;

    for (let s = 0; s < SUBSTEPS; s++) {
      // 1. Integrate forces & velocities
      for (const b of bodies) {
        if (b.bodyType !== 'dynamic') continue;
        if (f < b.startFrame || f >= b.endFrame) continue;

        b.vx += b.cfg.gravityX * dt;
        b.vy += b.cfg.gravityY * dt;

        const dragFactor = Math.max(0, 1 - b.cfg.airDrag * dt * 10);
        b.vx *= dragFactor;
        b.vy *= dragFactor;
        b.angularVel *= Math.max(0, 1 - b.cfg.airDrag * dt * 4);

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rotZ += b.angularVel * dt;

        // 2. Floor plane collision
        if (b.cfg.collideFloor) {
          const bottom = b.y + b.halfH;
          if (bottom > b.cfg.floorY) {
            b.y = b.cfg.floorY - b.halfH;
            if (b.vy > 0) {
              b.vy = Math.abs(b.vy) < 18 ? 0 : -b.vy * b.cfg.bounce;
            }
            b.vx *= Math.max(0, 1 - b.cfg.friction * 0.35);
            b.angularVel = b.angularVel * (1 - b.cfg.friction * 0.25) + b.vx * 0.04;
          }
        }
      }

      // 3. Pairwise AABB layer collisions
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        if (!a.cfg.collideLayers || f < a.startFrame || f >= a.endFrame) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (!b.cfg.collideLayers || f < b.startFrame || f >= b.endFrame) continue;
          if (a.invMass === 0 && b.invMass === 0) continue;

          const overlapX = a.halfW + b.halfW - Math.abs(b.x - a.x);
          const overlapY = a.halfH + b.halfH - Math.abs(b.y - a.y);
          if (overlapX <= 0 || overlapY <= 0) continue;

          const totalInvMass = a.invMass + b.invMass;
          if (totalInvMass <= 0) continue;

          let nx = 0;
          let ny = 0;
          let penetration = 0;
          if (overlapX < overlapY) {
            nx = b.x >= a.x ? 1 : -1;
            penetration = overlapX;
          } else {
            ny = b.y >= a.y ? 1 : -1;
            penetration = overlapY;
          }

          // Positional correction
          const corrA = (penetration * a.invMass) / totalInvMass;
          const corrB = (penetration * b.invMass) / totalInvMass;
          a.x -= nx * corrA;
          a.y -= ny * corrA;
          b.x += nx * corrB;
          b.y += ny * corrB;

          // Impulse resolution
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) continue;

          const e = Math.min(a.cfg.bounce, b.cfg.bounce);
          const jImpulse = (-(1 + e) * velAlongNormal) / totalInvMass;
          const impX = jImpulse * nx;
          const impY = jImpulse * ny;

          a.vx -= impX * a.invMass;
          a.vy -= impY * a.invMass;
          b.vx += impX * b.invMass;
          b.vy += impY * b.invMass;

          // Angular transfer on off-center hit
          const tangentVel = rvx * -ny + rvy * nx;
          const mu = Math.max(a.cfg.friction, b.cfg.friction);
          a.angularVel -= tangentVel * mu * 0.08 * a.invMass;
          b.angularVel += tangentVel * mu * 0.08 * b.invMass;
        }
      }
    }
  }

  /**
   * Evaluates deterministic rigid-body offsets for all physics-enabled clips at `frame`.
   */
  public static evaluateLayerPhysicsOffset(
    clips: Clip[],
    comp: Composition,
    frame: number
  ): Map<string, PhysicsOffset> {
    const targetFrame = Math.max(0, Math.round(frame));
    const sig = this.computeSignature(clips, comp);
    if (!sig.includes('|')) {
      this.cachedSig = sig;
      this.frameCache.clear();
      this.activeBodies = [];
      this.simulatedUpToFrame = -1;
      return new Map();
    }

    if (sig !== this.cachedSig) {
      this.cachedSig = sig;
      this.frameCache.clear();
      this.activeBodies = this.initBodies(clips, comp);
      this.simulatedUpToFrame = 0;
      this.frameCache.set(0, this.snapshot(this.activeBodies));
    }

    const hit = this.frameCache.get(targetFrame);
    if (hit) return hit;

    const dtFrame = 1 / Math.max(1, comp.fps || 30);
    const maxStep = Math.min(targetFrame, Math.max(comp.durationFrames + 300, 3600));
    for (let f = this.simulatedUpToFrame + 1; f <= maxStep; f++) {
      this.stepOneFrame(this.activeBodies, f, dtFrame);
      this.frameCache.set(f, this.snapshot(this.activeBodies));
      this.simulatedUpToFrame = f;
    }

    return this.frameCache.get(targetFrame) ?? this.snapshot(this.activeBodies);
  }

  /**
   * Samples world positions & Z-rotation over [startFrame..endFrame] for keyframe baking.
   */
  public static bakePhysicsToKeyframes(
    clips: Clip[],
    comp: Composition,
    clipId: string,
    startFrame: number,
    endFrame: number,
    stride = 2
  ): Array<{ frame: number; posX: number; posY: number; rotZ: number }> {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return [];
    const baseX = target.transform.position[0] ?? 0;
    const baseY = target.transform.position[1] ?? 0;
    const baseRot = target.transform.rotation[2] ?? 0;
    const lo = Math.max(0, Math.round(startFrame));
    const hi = Math.max(lo, Math.round(endFrame));
    const step = Math.max(1, Math.round(stride));
    const out: Array<{ frame: number; posX: number; posY: number; rotZ: number }> = [];

    for (let f = lo; f <= hi; f += step) {
      const map = this.evaluateLayerPhysicsOffset(clips, comp, f);
      const off = map.get(clipId);
      out.push({
        frame: f,
        posX: Math.round((baseX + (off?.dx ?? 0)) * 100) / 100,
        posY: Math.round((baseY + (off?.dy ?? 0)) * 100) / 100,
        rotZ: Math.round((baseRot + (off?.dRotZ ?? 0)) * 100) / 100,
      });
    }
    if (out.length > 0 && out[out.length - 1].frame !== hi) {
      const map = this.evaluateLayerPhysicsOffset(clips, comp, hi);
      const off = map.get(clipId);
      out.push({
        frame: hi,
        posX: Math.round((baseX + (off?.dx ?? 0)) * 100) / 100,
        posY: Math.round((baseY + (off?.dy ?? 0)) * 100) / 100,
        rotZ: Math.round((baseRot + (off?.dRotZ ?? 0)) * 100) / 100,
      });
    }
    return out;
  }

  public static clearCache(): void {
    this.cachedSig = '';
    this.frameCache.clear();
    this.activeBodies = [];
    this.simulatedUpToFrame = -1;
  }
}
