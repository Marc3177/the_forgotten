import {
  ADDRESSABLE_BUNDLES,
  SEASONAL_EVENTS,
  type ExpansionMapId,
  type P09ExpansionConfig,
  type P09ManifestSnapshot,
} from '../data/p09ExpansionData.ts';

export interface ApkDlcFootprintSummary {
  baseApkMb: number;
  baseApkCapMb: number;
  baseApkHeadroomMb: number;
  baseApkUnderCap: boolean;
  totalRemoteCatalogMb: number;
  mountedDlcMb: number;
  cacheUsagePct: number;
  mountedExpansionCount: number;
  totalExpansionCount: number;
}

export interface P09GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P09ValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P09GateCheck[];
}

export function calculateApkAndDlcFootprint(
  mountedMapIds: ExpansionMapId[],
  config: P09ExpansionConfig,
): ApkDlcFootprintSummary {
  const remoteBundles = ADDRESSABLE_BUNDLES.filter((b) => b.deliveryTier === 'remote_dlc');
  const mountedSet = new Set(mountedMapIds);

  const totalRemoteCatalogMb = remoteBundles.reduce((acc, b) => acc + b.bundleSizeMb, 0);
  const mountedDlcMb = remoteBundles
    .filter((b) => mountedSet.has(b.id))
    .reduce((acc, b) => acc + b.bundleSizeMb, 0);
  const mountedExpansionCount = remoteBundles.filter((b) => mountedSet.has(b.id)).length;

  const baseApkHeadroomMb = config.baseApkCapMb - config.baseApkCurrentMb;
  const cacheUsagePct = Math.min(
    100,
    Math.round((mountedDlcMb / Math.max(1, config.maxLocalDlcCacheMb)) * 100),
  );

  return {
    baseApkMb: config.baseApkCurrentMb,
    baseApkCapMb: config.baseApkCapMb,
    baseApkHeadroomMb,
    baseApkUnderCap: config.baseApkCurrentMb <= config.baseApkCapMb,
    totalRemoteCatalogMb,
    mountedDlcMb,
    cacheUsagePct,
    mountedExpansionCount,
    totalExpansionCount: remoteBundles.length,
  };
}

export function estimateBundleStreamSeconds(sizeMb: number, bandwidthMbps: number): number {
  if (sizeMb <= 0) return 0;
  const safeMbps = Math.max(2, bandwidthMbps);
  // 1 Byte = 8 bits; include ~12% TLS/CDN protocol overhead
  const seconds = ((sizeMb * 8) / safeMbps) * 1.12;
  return Number(seconds.toFixed(1));
}

export function validateP09ExpansionConfig(
  config: P09ExpansionConfig,
  allDigestsVerified: boolean,
): P09ValidationReport {
  const remoteBundles = ADDRESSABLE_BUNDLES.filter((b) => b.deliveryTier === 'remote_dlc');
  const uniqueCreatures = new Set(ADDRESSABLE_BUNDLES.map((b) => b.creatureName));
  const totalDlcMb = remoteBundles.reduce((s, b) => s + b.bundleSizeMb, 0);

  const checks: P09GateCheck[] = [
    {
      id: 'base-apk-cap',
      label: 'Base APK Below Google Play Size Cap',
      passed: config.baseApkCurrentMb <= config.baseApkCapMb,
      detail: `${config.baseApkCurrentMb} MB / ${config.baseApkCapMb} MB cap (${config.baseApkCapMb - config.baseApkCurrentMb} MB headroom)`,
    },
    {
      id: 'five-dlc-maps',
      label: 'Five Modular Addressable Expansion Maps',
      passed: remoteBundles.length === 5,
      detail: `${remoteBundles.length} remote Addressable bundles (${totalDlcMb} MB total on CDN)`,
    },
    {
      id: 'sha256-integrity',
      label: 'SHA-256 Bundle Catalog Integrity',
      passed: config.requireSha256Integrity && allDigestsVerified,
      detail: 'Server-computed SHA-256 hash verified before mounting remote scenes',
    },
    {
      id: 'astc-budget',
      label: 'Mobile ASTC Texture Compression & Cache Cap',
      passed: config.maxLocalDlcCacheMb >= totalDlcMb && config.astcCompressionBlock !== '4x4',
      detail: `ASTC ${config.astcCompressionBlock} · ${config.maxLocalDlcCacheMb} MB local cache ceiling`,
    },
    {
      id: 'distinct-creatures',
      label: 'Distinct Creature Archetypes & Hazards',
      passed: uniqueCreatures.size === 6,
      detail: `${uniqueCreatures.size} unique creature profiles mapped across all 6 locations`,
    },
    {
      id: 'seasonal-framework',
      label: 'Seasonal Horror Event Framework',
      passed: SEASONAL_EVENTS.length >= 4,
      detail: `${SEASONAL_EVENTS.length - 1} seasonal horror modifiers ready on server schedule`,
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    ready: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
  };
}

export function buildMasterP09SpecificationMarkdown(
  config: P09ExpansionConfig,
  snapshot: P09ManifestSnapshot | null,
  report: P09ValidationReport,
): string {
  const mountedIds = (snapshot?.bundles ?? [])
    .filter((b) => b.mounted)
    .map((b) => b.id);
  const footprint = calculateApkAndDlcFootprint(mountedIds, config);

  return `# The Forgotten — Phase P09 Content Expansion Specification

## 1. Exit Gate Status
- Readiness: ${report.ready ? 'READY' : 'IN REVIEW'} (${report.passedCount}/${report.totalCount} gates passed)
- Base APK Footprint: ${footprint.baseApkMb} MB / ${footprint.baseApkCapMb} MB cap
- Streamed DLC Bundles: ${footprint.mountedExpansionCount}/${footprint.totalExpansionCount} mounted (${footprint.mountedDlcMb} MB cached)
- Active Seasonal Event: ${snapshot?.activeEventId ?? 'none'}

## 2. Addressables Expansion Catalog
${ADDRESSABLE_BUNDLES.map((b) => `- **${b.name}** (${b.deliveryTier === 'base_apk' ? 'Base APK' : `${b.bundleSizeMb} MB DLC`}) · Creature: ${b.creatureName} · Hazard: ${b.hazardTitle}`).join('\n')}

## 3. Gate Checklist
${report.checks.map((c) => `- [${c.passed ? 'x' : ' '}] ${c.label}: ${c.detail}`).join('\n')}
`;
}
