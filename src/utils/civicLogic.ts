import { CityZone, Department, Location, Priority, Report, ReportStatus, Severity } from '../types';

export const ALLOWED_REPORT_STATUSES: ReportStatus[] = [
  ReportStatus.PENDING,
  ReportStatus.VERIFIED,
  ReportStatus.IN_PROGRESS,
  ReportStatus.RESOLVED,
];

export interface NormalizedAnalysisResult {
  hasDefect: boolean;
  type: string;
  confidence: number;
  severity: Severity;
  priority: Priority;
  department: Department;
  zone: CityZone;
  hazardWeight: number;
  estimatedCost: number;
  riskLevel: string;
  isEmergency: boolean;
}

export interface RouteCalculationResult {
  points: [number, number][];
  color: string;
  health: string;
  statusText: string;
  risk: number;
}

export interface CitizenProgress {
  rank: 'Civic Scout' | 'Urban Guardian' | 'City Hero';
  nextThreshold: number;
  progressPercent: number;
  unlockedCount: number;
  badges: Array<{
    id: string;
    title: string;
    desc: string;
    active: boolean;
  }>;
}

export function isValidReportStatus(value: unknown): value is ReportStatus {
  return typeof value === 'string' && ALLOWED_REPORT_STATUSES.includes(value as ReportStatus);
}

export function isValidLocation(loc: unknown): loc is Location {
  if (!loc || typeof loc !== 'object') return false;
  const { lat, lng } = loc as { lat?: unknown; lng?: unknown };
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isSafeImageUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

export function extractJsonPayload(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

export function inferZoneFromCoords(location?: Location): CityZone {
  if (!isValidLocation(location)) return CityZone.CENTRAL;
  const dLat = location.lat - 12.9716;
  const dLng = location.lng - 77.5946;
  if (Math.abs(dLat) < 0.015 && Math.abs(dLng) < 0.015) return CityZone.CENTRAL;
  if (Math.abs(dLat) >= Math.abs(dLng)) {
    return dLat >= 0 ? CityZone.NORTH : CityZone.SOUTH;
  }
  return dLng >= 0 ? CityZone.EAST : CityZone.WEST;
}

export function normalizeAnalysisResult(
  raw: Record<string, unknown> | null | undefined,
  location?: Location
): NormalizedAnalysisResult {
  if (!raw || typeof raw !== 'object') {
    return {
      hasDefect: false,
      type: 'No Issue Detected',
      confidence: 85,
      severity: Severity.LOW,
      priority: Priority.LOW,
      department: Department.ROADS,
      zone: inferZoneFromCoords(location),
      hazardWeight: 0,
      estimatedCost: 0,
      riskLevel: 'No civic hazard detected in the submitted image.',
      isEmergency: false,
    };
  }

  const rawType = typeof raw.type === 'string' ? raw.type.trim() : '';
  const typeLower = rawType.toLowerCase();
  const explicitNoDefect =
    raw.hasDefect === false ||
    typeLower === 'no issue detected' ||
    typeLower === 'none' ||
    typeLower === 'n/a' ||
    typeLower.includes('no hazard') ||
    typeLower.includes('no defect') ||
    typeLower.includes('clear road') ||
    typeLower.includes('normal road') ||
    typeLower.includes('clean road');

  const hasDefect = !explicitNoDefect && (raw.hasDefect === true || Boolean(rawType));

  let sev = Severity.MEDIUM;
  const sLower = typeof raw.severity === 'string' ? raw.severity.toLowerCase() : '';
  if (sLower.includes('critical')) sev = Severity.CRITICAL;
  else if (sLower.includes('high')) sev = Severity.HIGH;
  else if (sLower.includes('low')) sev = Severity.LOW;

  let pri = Priority.MEDIUM;
  const pLower = typeof raw.priority === 'string' ? raw.priority.toLowerCase() : '';
  if (pLower.includes('emergency')) pri = Priority.EMERGENCY;
  else if (pLower.includes('high')) pri = Priority.HIGH;
  else if (pLower.includes('low')) pri = Priority.LOW;

  let dept = Department.ROADS;
  const dLower = typeof raw.department === 'string' ? raw.department.toLowerCase() : '';
  if (dLower.includes('water') || dLower.includes('sewage') || dLower.includes('drain') || dLower.includes('flood')) {
    dept = Department.WATER;
  } else if (
    dLower.includes('electric') ||
    dLower.includes('power') ||
    dLower.includes('energy') ||
    dLower.includes('light') ||
    dLower.includes('signal')
  ) {
    dept = Department.ELECTRICAL;
  } else if (
    dLower.includes('sanitation') ||
    dLower.includes('garbage') ||
    dLower.includes('waste') ||
    dLower.includes('clean')
  ) {
    dept = Department.SANITATION;
  } else if (
    dLower.includes('safety') ||
    dLower.includes('emergency') ||
    dLower.includes('tree')
  ) {
    dept = Department.SAFETY;
  }

  let zone = inferZoneFromCoords(location);
  const zLower = typeof raw.zone === 'string' ? raw.zone.toLowerCase() : '';
  if (zLower.includes('north')) zone = CityZone.NORTH;
  else if (zLower.includes('south')) zone = CityZone.SOUTH;
  else if (zLower.includes('east')) zone = CityZone.EAST;
  else if (zLower.includes('west')) zone = CityZone.WEST;
  else if (zLower.includes('central')) zone = CityZone.CENTRAL;

  const parsedConf = Number(raw.confidence);
  const scaledConf =
    Number.isFinite(parsedConf) && parsedConf > 0 && parsedConf <= 1
      ? parsedConf * 100
      : parsedConf;
  const confidence = Number.isFinite(scaledConf)
    ? Math.max(50, Math.min(99, Math.round(scaledConf)))
    : 90;

  const parsedWeight = Number(raw.hazardWeight);
  const scaledWeight =
    Number.isFinite(parsedWeight) && parsedWeight > 0 && parsedWeight < 1
      ? parsedWeight * 10
      : parsedWeight;
  const hazardWeight = hasDefect
    ? Number.isFinite(scaledWeight)
      ? Math.max(1, Math.min(10, Math.round(scaledWeight)))
      : 6
    : 0;

  const rawCost = Number(raw.estimatedCost);
  const estimatedCost = hasDefect
    ? Number.isFinite(rawCost) && rawCost >= 0
      ? Math.round(rawCost)
      : 5500
    : 0;

  const isEmergency = Boolean(hasDefect && (raw.isEmergency === true || pri === Priority.EMERGENCY));
  if (isEmergency) {
    pri = Priority.EMERGENCY;
  }

  return {
    hasDefect,
    type: hasDefect ? rawType || 'Pothole & Surface Damage' : 'No Issue Detected',
    confidence,
    severity: hasDefect ? sev : Severity.LOW,
    priority: hasDefect ? pri : Priority.LOW,
    department: hasDefect ? dept : Department.ROADS,
    zone,
    hazardWeight,
    estimatedCost,
    riskLevel:
      typeof raw.riskLevel === 'string' && raw.riskLevel.trim()
        ? raw.riskLevel.trim()
        : hasDefect
        ? 'Civic infrastructure defect requiring timely inspection.'
        : 'Road surface is clear and safe with no hazards detected. No report filed.',
    isEmergency,
  };
}

export function calculateSafeRouteDestination(origin: Location, destinationName: string): Location {
  const destLower = destinationName.trim().toLowerCase();
  if (destLower.includes('indiranagar')) {
    return { lat: origin.lat + 0.014, lng: origin.lng + 0.022 };
  }
  if (destLower.includes('koramangala')) {
    return { lat: origin.lat - 0.018, lng: origin.lng + 0.015 };
  }
  if (destLower.includes('whitefield')) {
    return { lat: origin.lat + 0.025, lng: origin.lng + 0.038 };
  }
  if (destLower.includes('mg road') || destLower.includes('m.g.')) {
    return { lat: origin.lat + 0.006, lng: origin.lng + 0.009 };
  }
  return { lat: origin.lat + 0.013, lng: origin.lng + 0.011 };
}

export function calculateSafeRoutePath(
  center: Location,
  destinationCoord: Location | undefined,
  reports: Array<{ location?: Location; priority?: string; type?: string }>
): RouteCalculationResult {
  const start = { lat: center.lat, lng: center.lng };
  const dest = isValidLocation(destinationCoord)
    ? destinationCoord
    : { lat: center.lat + 0.012, lng: center.lng + 0.008 };

  const hazards = (reports || [])
    .filter((r) => isValidLocation(r.location))
    .map((r) => ({
      lat: r.location!.lat,
      lng: r.location!.lng,
      weight: r.priority === Priority.EMERGENCY ? 2.0 : r.priority === Priority.HIGH ? 1.0 : 0.5,
    }));

  const segments = 10;
  const path: [number, number][] = [[start.lat, start.lng]];
  let totalRiskScore = 0;
  const avoidanceRadius = 0.003;

  for (let i = 1; i <= segments; i++) {
    const progress = i / segments;
    const targetLat = start.lat + (dest.lat - start.lat) * progress;
    const targetLng = start.lng + (dest.lng - start.lng) * progress;

    let offsetLat = 0;
    let offsetLng = 0;

    hazards.forEach((h) => {
      const dLat = targetLat - h.lat;
      const dLng = targetLng - h.lng;
      const dist = Math.sqrt(dLat * dLat + dLng * dLng);

      if (dist < avoidanceRadius && dist > 0) {
        const pushStrength = (avoidanceRadius - dist) * h.weight * 0.5;
        offsetLat += (dLat / dist) * pushStrength;
        offsetLng += (dLng / dist) * pushStrength;
        totalRiskScore += h.weight * (1 - dist / avoidanceRadius);
      }
    });

    const curve = Math.sin(progress * Math.PI) * 0.001;
    path.push([targetLat + offsetLat + curve, targetLng + offsetLng + curve]);
  }

  let color = '#35C98B';
  let health = 'Clear Corridor';
  let statusText = 'Optimal hazard-free path calculated';

  if (totalRiskScore > 3) {
    color = '#F06464';
    health = 'Critical Advisory';
    statusText = 'Route adjusted to bypass severe road obstruction';
  } else if (totalRiskScore > 1) {
    color = '#F2B84B';
    health = 'Moderate Caution';
    statusText = 'Minor infrastructure deviations detected along corridor';
  }

  return { points: path, color, health, statusText, risk: totalRiskScore };
}

export function calculateCitizenProgress(rawPoints: number): CitizenProgress {
  const points = Number.isFinite(rawPoints) ? Math.max(0, rawPoints) : 0;

  let rank: CitizenProgress['rank'] = 'Civic Scout';
  if (points >= 500) rank = 'City Hero';
  else if (points >= 200) rank = 'Urban Guardian';

  const nextThreshold = points < 200 ? 200 : points < 500 ? 500 : 500;
  const progressPercent =
    points >= 500
      ? 100
      : points < 200
      ? Math.round((points / 200) * 100)
      : Math.round(((points - 200) / 300) * 100);

  const badges = [
    {
      id: 'pioneer',
      title: 'Pioneer Scout',
      desc: 'Registered civic reporter',
      active: true,
    },
    {
      id: 'spotter',
      title: 'Hazard Spotter',
      desc: 'Submitted verified road defect',
      active: points >= 125,
    },
    {
      id: 'guardian',
      title: 'Urban Guardian',
      desc: 'Earned 200+ civic points',
      active: points >= 200,
    },
    {
      id: 'hero',
      title: 'City Hero',
      desc: '500+ points & verified fixes',
      active: points >= 500,
    },
  ];

  return {
    rank,
    nextThreshold,
    progressPercent,
    unlockedCount: badges.filter((b) => b.active).length,
    badges,
  };
}

export function mergeReports(primary: Report[], fallback: Report[]): Report[] {
  const map = new Map<string, Report>();
  for (const r of fallback) {
    if (r && r.id) map.set(r.id, r);
  }
  for (const r of primary) {
    if (r && r.id) map.set(r.id, r);
  }
  return Array.from(map.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

export function filterAndSortReports(
  reports: Report[],
  filter: ReportStatus | 'All',
  sortBy: 'newest' | 'severity'
): Report[] {
  return [...reports]
    .filter((r) => (filter === 'All' ? true : r.status === filter))
    .sort((a, b) => {
      if (sortBy === 'severity') {
        if (a.priority === Priority.EMERGENCY && b.priority !== Priority.EMERGENCY) return -1;
        if (b.priority === Priority.EMERGENCY && a.priority !== Priority.EMERGENCY) return 1;
        const weightA = Number(a.hazardWeight) || 0;
        const weightB = Number(b.hazardWeight) || 0;
        if (weightA !== weightB) return weightB - weightA;
      }
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
}

export function filterReportsByCitizen(
  reports: Report[],
  citizenId?: string | null
): Report[] {
  const normalizedCitizenId = typeof citizenId === 'string' ? citizenId.trim().toLowerCase() : '';
  if (!normalizedCitizenId) return [];

  return reports
    .filter((r) => {
      const reportUserId = typeof r?.userId === 'string' ? r.userId.trim().toLowerCase() : '';
      return Boolean(reportUserId) && reportUserId === normalizedCitizenId;
    })
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}
