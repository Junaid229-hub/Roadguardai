import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCitizenProgress,
  calculateSafeRouteDestination,
  calculateSafeRoutePath,
  extractJsonPayload,
  filterAndSortReports,
  filterReportsByCitizen,
  isSafeImageUrl,
  isValidLocation,
  isValidReportStatus,
  mergeReports,
  normalizeAnalysisResult,
} from './civicLogic';
import { CityZone, Department, Priority, Report, ReportStatus, Severity } from '../types';

test('normalizeAnalysisResult classifies valid road defects accurately', () => {
  const result = normalizeAnalysisResult(
    {
      hasDefect: true,
      type: 'Deep Pothole',
      confidence: 96,
      severity: 'Critical',
      priority: 'Emergency',
      department: 'Roads & Infrastructure',
      zone: 'East Zone',
      hazardWeight: 9,
      estimatedCost: 14000,
      riskLevel: 'Severe asphalt cavity threatening two-wheelers.',
      isEmergency: true,
    },
    { lat: 12.97, lng: 77.64 }
  );

  assert.equal(result.hasDefect, true);
  assert.equal(result.type, 'Deep Pothole');
  assert.equal(result.severity, Severity.CRITICAL);
  assert.equal(result.priority, Priority.EMERGENCY);
  assert.equal(result.department, Department.ROADS);
  assert.equal(result.zone, CityZone.EAST);
  assert.equal(result.isEmergency, true);
});

test('normalizeAnalysisResult zeroes out cost and hazard weight when road is clear', () => {
  const result = normalizeAnalysisResult({
    hasDefect: false,
    type: 'No Issue Detected',
    confidence: 92,
    severity: 'High',
    priority: 'Emergency',
    hazardWeight: 8,
    estimatedCost: 10000,
    isEmergency: true,
  });

  assert.equal(result.hasDefect, false);
  assert.equal(result.type, 'No Issue Detected');
  assert.equal(result.severity, Severity.LOW);
  assert.equal(result.priority, Priority.LOW);
  assert.equal(result.hazardWeight, 0);
  assert.equal(result.estimatedCost, 0);
  assert.equal(result.isEmergency, false);
});

test('normalizeAnalysisResult scales fractional confidence and hazardWeight values', () => {
  const result = normalizeAnalysisResult({
    hasDefect: true,
    type: 'Pothole',
    confidence: 0.96,
    hazardWeight: 0.85,
    severity: 'High',
    priority: 'High',
    department: 'Road Maintenance',
    estimatedCost: 4500,
    riskLevel: 'Deep pothole in right lane.',
    isEmergency: false,
  });

  assert.equal(result.confidence, 96);
  assert.equal(result.hazardWeight, 9);
  assert.equal(result.department, Department.ROADS);
  assert.equal(result.estimatedCost, 4500);

  const clearVariant = normalizeAnalysisResult({
    type: 'Normal Road Surface',
    confidence: 0.91,
  });
  assert.equal(clearVariant.hasDefect, false);
  assert.equal(clearVariant.confidence, 91);
  assert.equal(clearVariant.hazardWeight, 0);
});

test('extractJsonPayload handles markdown fences cleanly', () => {
  const parsed = extractJsonPayload('```json\n{"hasDefect":true,"type":"Crack"}\n```') as {
    hasDefect: boolean;
    type: string;
  };
  assert.equal(parsed.hasDefect, true);
  assert.equal(parsed.type, 'Crack');
});

test('calculateCitizenProgress computes exact rank and non-wrapping progress', () => {
  const scout = calculateCitizenProgress(100);
  assert.equal(scout.rank, 'Civic Scout');
  assert.equal(scout.nextThreshold, 200);
  assert.equal(scout.progressPercent, 50);
  assert.equal(scout.unlockedCount, 1);

  const guardian = calculateCitizenProgress(200);
  assert.equal(guardian.rank, 'Urban Guardian');
  assert.equal(guardian.nextThreshold, 500);
  assert.equal(guardian.progressPercent, 0);
  assert.equal(guardian.unlockedCount, 3);

  const midGuardian = calculateCitizenProgress(350);
  assert.equal(midGuardian.rank, 'Urban Guardian');
  assert.equal(midGuardian.progressPercent, 50);

  const hero = calculateCitizenProgress(500);
  assert.equal(hero.rank, 'City Hero');
  assert.equal(hero.progressPercent, 100);
  assert.equal(hero.unlockedCount, 4);

  const superHero = calculateCitizenProgress(750);
  assert.equal(superHero.rank, 'City Hero');
  assert.equal(superHero.progressPercent, 100);
});

test('calculateSafeRouteDestination and path handle hazards and missing locations', () => {
  const origin = { lat: 12.9716, lng: 77.5946 };
  const dest = calculateSafeRouteDestination(origin, 'Indiranagar 100ft Rd');
  assert.ok(dest.lat > origin.lat && dest.lng > origin.lng);

  const route = calculateSafeRoutePath(origin, dest, [
    { location: { lat: origin.lat + 0.007, lng: origin.lng + 0.011 }, priority: Priority.EMERGENCY },
    { location: undefined, priority: Priority.HIGH },
  ]);

  assert.equal(route.points.length, 11);
  assert.ok(route.risk >= 0);
  assert.ok(route.health.length > 0);
});

test('mergeReports and filterAndSortReports handle deduplication and severity order', () => {
  const base: Report = {
    id: 'r1',
    userId: 'u1',
    type: 'Pothole',
    status: ReportStatus.PENDING,
    severity: Severity.MEDIUM,
    priority: Priority.MEDIUM,
    department: Department.ROADS,
    zone: CityZone.CENTRAL,
    hazardWeight: 5,
    confidence: 90,
    estimatedCost: 5000,
    riskLevel: 'Test',
    location: { lat: 12.97, lng: 77.59 },
    imageUrl: 'https://example.com/a.jpg',
    timestamp: 100,
  };
  const urgent: Report = {
    ...base,
    id: 'r2',
    priority: Priority.EMERGENCY,
    hazardWeight: 10,
    timestamp: 50,
  };
  const updatedBase: Report = {
    ...base,
    status: ReportStatus.RESOLVED,
  };

  const merged = mergeReports([updatedBase], [base, urgent]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((r) => r.id === 'r1')?.status, ReportStatus.RESOLVED);

  const bySeverity = filterAndSortReports(merged, 'All', 'severity');
  assert.equal(bySeverity[0].id, 'r2');

  const resolvedOnly = filterAndSortReports(merged, ReportStatus.RESOLVED, 'newest');
  assert.equal(resolvedOnly.length, 1);
  assert.equal(resolvedOnly[0].id, 'r1');
});

test('validation helpers reject unsafe URLs, invalid statuses, and bad coordinates', () => {
  assert.equal(isValidReportStatus('Pending'), true);
  assert.equal(isValidReportStatus('Invalid'), false);
  assert.equal(isValidLocation({ lat: 12.9, lng: 77.6 }), true);
  assert.equal(isValidLocation({ lat: 999, lng: 77.6 }), false);
  assert.equal(isValidLocation(null), false);
  assert.equal(isSafeImageUrl('https://example.com/a.png'), true);
  assert.equal(isSafeImageUrl('data:image/jpeg;base64,abc'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
});

test('filterReportsByCitizen strictly scopes history to matching userId only', () => {
  const base: Report = {
    id: 'r1',
    userId: 'alex_01',
    userName: 'Alex',
    type: 'Pothole',
    status: ReportStatus.PENDING,
    severity: Severity.MEDIUM,
    priority: Priority.MEDIUM,
    department: Department.ROADS,
    zone: CityZone.CENTRAL,
    hazardWeight: 5,
    confidence: 92,
    estimatedCost: 4000,
    riskLevel: 'Test',
    location: { lat: 12.97, lng: 77.59 },
    imageUrl: 'https://example.com/a.jpg',
    timestamp: 100,
  };
  const sameNameOtherUser: Report = {
    ...base,
    id: 'r2',
    userId: 'alex_other',
    userName: 'Alex',
    timestamp: 200,
  };
  const ownNewer: Report = {
    ...base,
    id: 'r3',
    userId: 'ALEX_01',
    timestamp: 300,
  };
  const unrelated: Report = {
    ...base,
    id: 'r4',
    userId: '',
    userName: 'Alex',
    timestamp: 400,
  };

  const result = filterReportsByCitizen([base, sameNameOtherUser, ownNewer, unrelated], 'alex_01');
  assert.deepEqual(
    result.map((r) => r.id),
    ['r3', 'r1']
  );

  assert.deepEqual(filterReportsByCitizen([base, sameNameOtherUser], ''), []);
  assert.deepEqual(filterReportsByCitizen([base, sameNameOtherUser], null), []);
});
