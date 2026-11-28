import type { QualityTierId } from '../data/projectData.ts';

/**
 * Mobile rendering budget for the 3D corridor.
 *
 * Phones like the Moto G62 report devicePixelRatio ≈ 2.6, so rendering at
 * "native" density fills ~2.6× more pixels than the GPU can shade at 30+ FPS
 * with dynamic lights and shadows. These helpers pick a sane starting budget
 * and then let measured frame times drive resolution up or down.
 */

export interface DeviceProfile {
  /** Touch-first device (phone/tablet): no fine pointer for mouse-look. */
  isTouch: boolean;
  devicePixelRatio: number;
}

export function detectDeviceProfile(): DeviceProfile {
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return {
    isTouch: coarse || uaMobile,
    devicePixelRatio: window.devicePixelRatio || 1,
  };
}

/** Highest pixel ratio worth rendering at before any quality-tier scaling. */
export function maxPixelRatio(profile: DeviceProfile, isSoftwareGl: boolean): number {
  if (isSoftwareGl) return 1;
  // Phone screens are small enough that ~1.5× is visually indistinguishable
  // from native density in a dark, foggy scene, at well under half the cost.
  const cap = profile.isTouch ? 1.5 : 2;
  return Math.min(profile.devicePixelRatio, cap);
}

/** Flashlight shadow map resolution per tier; phones get half on higher tiers. */
export function shadowMapSizeFor(tierShadowSize: number, profile: DeviceProfile): number {
  return profile.isTouch ? Math.min(tierShadowSize, 512) : tierShadowSize;
}

/** Frame-time budget (ms) the adaptive resolution aims to stay under. */
export function targetFrameMsFor(tier: QualityTierId): number {
  return tier === 'low' || tier === 'medium' ? 1000 / 30 : 1000 / 55;
}

/** Default quality tier for a device when the player hasn't chosen one. */
export function defaultTierFor(profile: DeviceProfile, configured: QualityTierId): QualityTierId {
  if (!profile.isTouch) return configured;
  return configured === 'high' || configured === 'ultra' ? 'medium' : configured;
}

/**
 * Adaptive resolution: drops render scale quickly when frames run over budget
 * and recovers slowly when there is headroom, so it settles instead of
 * oscillating. Call `update` about once a second with the average frame time.
 */
export class DynamicResolution {
  private scale: number;
  private readonly minScale: number;
  private maxScale: number;
  private targetMs: number;
  private headroomSinceMs: number | null = null;
  private lastChangeMs = -Infinity;

  constructor(options: { minScale?: number; maxScale?: number; targetMs: number }) {
    this.minScale = options.minScale ?? 0.5;
    this.maxScale = options.maxScale ?? 1;
    this.targetMs = options.targetMs;
    this.scale = this.maxScale;
  }

  public get current(): number {
    return this.scale;
  }

  /** Called when the player picks a tier: resets to that tier's ceiling. */
  public reset(maxScale: number, targetMs: number): void {
    this.maxScale = maxScale;
    this.targetMs = targetMs;
    this.scale = maxScale;
    this.headroomSinceMs = null;
    this.lastChangeMs = -Infinity;
  }

  /** Returns the new scale when it changed, otherwise null. */
  public update(avgFrameMs: number, nowMs: number): number | null {
    if (!Number.isFinite(avgFrameMs) || avgFrameMs <= 0) return null;
    // Give the GPU a moment to settle after each change before judging again.
    if (nowMs - this.lastChangeMs < 1500) return null;

    if (avgFrameMs > this.targetMs * 1.15 && this.scale > this.minScale) {
      // Frame cost scales with pixel count (scale²): aim straight for the budget.
      const ideal = this.scale * Math.sqrt(this.targetMs / avgFrameMs);
      const next = Math.max(this.minScale, Math.min(this.scale - 0.05, round2(ideal)));
      return this.apply(next, nowMs);
    }

    if (avgFrameMs < this.targetMs * 0.8 && this.scale < this.maxScale) {
      this.headroomSinceMs ??= nowMs;
      if (nowMs - this.headroomSinceMs >= 3000) {
        return this.apply(Math.min(this.maxScale, round2(this.scale + 0.05)), nowMs);
      }
      return null;
    }

    this.headroomSinceMs = null;
    return null;
  }

  private apply(next: number, nowMs: number): number | null {
    this.headroomSinceMs = null;
    if (Math.abs(next - this.scale) < 0.001) return null;
    this.scale = next;
    this.lastChangeMs = nowMs;
    return next;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
