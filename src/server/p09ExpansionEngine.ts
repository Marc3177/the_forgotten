import { createHash } from 'node:crypto';
import {
  ADDRESSABLE_BUNDLES,
  SEASONAL_EVENTS,
  type ExpansionMapId,
  type P09ManifestSnapshot,
  type SeasonalEventId,
  type ServerBundleRuntimeState,
} from '../data/p09ExpansionData.ts';
import { applyFields, pickFields } from './stateCodec.ts';

const ALLOWED_MAP_IDS = new Set<ExpansionMapId>(ADDRESSABLE_BUNDLES.map((b) => b.id));
const ALLOWED_EVENT_IDS = new Set<SeasonalEventId>(SEASONAL_EVENTS.map((e) => e.id));

function computeCanonicalBundleSha256(mapId: ExpansionMapId, sizeMb: number): string {
  return createHash('sha256')
    .update(`the-forgotten:addressables:v1:${mapId}:${sizeMb}mb:astc6x6`)
    .digest('hex');
}

export class ExpansionContentManager {
  private bundles: Map<ExpansionMapId, ServerBundleRuntimeState> = new Map();
  private activeEventId: SeasonalEventId = 'none';
  private totalStreamsCompleted = 0;

  constructor() {
    this.reset();
  }

  public exportState(): Record<string, unknown> {
    return {
      ...pickFields(this, ['activeEventId', 'totalStreamsCompleted']),
      bundles: Array.from(this.bundles.values()),
    };
  }

  public importState(data: unknown): void {
    applyFields(this, data, ['activeEventId', 'totalStreamsCompleted']);
    const stored = (data as { bundles?: unknown } | null)?.bundles;
    if (!Array.isArray(stored)) return;
    for (const entry of stored) {
      const id = (entry as { id?: unknown } | null)?.id;
      const current = typeof id === 'string' ? this.bundles.get(id as ExpansionMapId) : undefined;
      if (current && typeof entry === 'object') {
        // Only runtime flags are restored; catalog facts (size, hash, tier) stay canonical.
        applyFields(current, entry, ['mounted', 'verified', 'mountedAt']);
      }
    }
  }

  public reset(): void {
    this.bundles.clear();
    const bootIso = new Date().toISOString();
    for (const spec of ADDRESSABLE_BUNDLES) {
      const isBase = spec.deliveryTier === 'base_apk';
      this.bundles.set(spec.id, {
        id: spec.id,
        mounted: isBase,
        verified: true,
        sha256: computeCanonicalBundleSha256(spec.id, spec.bundleSizeMb),
        mountedAt: isBase ? bootIso : null,
        bundleSizeMb: spec.bundleSizeMb,
        deliveryTier: spec.deliveryTier,
      });
    }
    this.activeEventId = 'none';
    this.totalStreamsCompleted = 0;
  }

  public getSnapshot(): P09ManifestSnapshot {
    return {
      bundles: ADDRESSABLE_BUNDLES.map((spec) => {
        const st = this.bundles.get(spec.id)!;
        return { ...st };
      }),
      activeEventId: this.activeEventId,
      totalStreamsCompleted: this.totalStreamsCompleted,
      catalogVersion: '2026.09.1-arm64',
    };
  }

  public streamBundle(mapIdRaw: string): {
    ok: boolean;
    alreadyMounted?: boolean;
    sha256?: string;
    bundleSizeMb?: number;
    error?: string;
  } {
    if (!ALLOWED_MAP_IDS.has(mapIdRaw as ExpansionMapId)) {
      return { ok: false, error: 'UNKNOWN_EXPANSION_BUNDLE' };
    }
    const mapId = mapIdRaw as ExpansionMapId;
    const state = this.bundles.get(mapId);
    if (!state) return { ok: false, error: 'UNKNOWN_EXPANSION_BUNDLE' };

    if (state.mounted) {
      return {
        ok: true,
        alreadyMounted: true,
        sha256: state.sha256,
        bundleSizeMb: state.bundleSizeMb,
      };
    }

    // Recompute & verify canonical SHA-256 catalog digest before mounting
    const expectedDigest = computeCanonicalBundleSha256(mapId, state.bundleSizeMb);
    if (expectedDigest !== state.sha256) {
      return { ok: false, error: 'DIGEST_MISMATCH' };
    }

    state.mounted = true;
    state.verified = true;
    state.mountedAt = new Date().toISOString();
    this.totalStreamsCompleted += 1;

    return {
      ok: true,
      alreadyMounted: false,
      sha256: state.sha256,
      bundleSizeMb: state.bundleSizeMb,
    };
  }

  public evictBundle(mapIdRaw: string): { ok: boolean; freedMb?: number; error?: string } {
    if (!ALLOWED_MAP_IDS.has(mapIdRaw as ExpansionMapId)) {
      return { ok: false, error: 'UNKNOWN_EXPANSION_BUNDLE' };
    }
    const mapId = mapIdRaw as ExpansionMapId;
    const state = this.bundles.get(mapId);
    if (!state) return { ok: false, error: 'UNKNOWN_EXPANSION_BUNDLE' };
    if (state.deliveryTier === 'base_apk') {
      return { ok: false, error: 'CANNOT_EVICT_BASE_APK_MAP' };
    }
    if (!state.mounted) {
      return { ok: true, freedMb: 0 };
    }
    state.mounted = false;
    state.mountedAt = null;
    return { ok: true, freedMb: state.bundleSizeMb };
  }

  public setSeasonalEvent(eventIdRaw: string): {
    ok: boolean;
    activeEventId?: SeasonalEventId;
    error?: string;
  } {
    if (!ALLOWED_EVENT_IDS.has(eventIdRaw as SeasonalEventId)) {
      return { ok: false, error: 'UNKNOWN_SEASONAL_EVENT' };
    }
    this.activeEventId = eventIdRaw as SeasonalEventId;
    return { ok: true, activeEventId: this.activeEventId };
  }
}
