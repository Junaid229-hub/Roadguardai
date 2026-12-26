export enum IssueType {
  // Road
  POTHOLE = 'Pothole',
  ROAD_CRACK = 'Road Crack',
  ROAD_SINKING = 'Road Sinking',
  DAMAGED_DIVIDER = 'Damaged Divider',
  // Water/Drainage
  WATER_LEAKAGE = 'Water Leakage',
  DRAINAGE_OVERFLOW = 'Drainage Overflow',
  WATERLOGGING = 'Waterlogging',
  BROKEN_PIPELINE = 'Broken Pipeline',
  // Utilities
  BROKEN_STREETLIGHT = 'Broken Streetlight',
  EXPOSED_WIRES = 'Exposed Wires',
  TRAFFIC_SIGNAL_DAMAGED = 'Damaged Traffic Signal',
  // Cleanliness
  GARBAGE = 'Garbage Accumulation',
  ILLEGAL_DUMPING = 'Illegal Dumping',
  // Safety
  FALLEN_TREE = 'Fallen Tree',
  BLOCKED_ROAD = 'Blocked Road',
  CONSTRUCTION_HAZARD = 'Construction Hazard',
  // None
  NO_ISSUE = 'No Issue Detected'
}

export enum ReportStatus {
  PENDING = 'Pending',
  VERIFIED = 'Verified',
  IN_PROGRESS = 'In Progress',
  RESOLVED = 'Resolved'
}

export enum Severity {
  LOW = 'Low',
  MEDIUM = 'Medium',
  HIGH = 'High',
  CRITICAL = 'Critical'
}

export enum Priority {
  LOW = 'Low',
  MEDIUM = 'Medium',
  HIGH = 'High',
  EMERGENCY = 'Emergency'
}

export interface Location {
  lat: number;
  lng: number;
}

export enum Department {
  ROADS = 'Roads & Infrastructure',
  WATER = 'Water & Sewage Supply',
  ELECTRICAL = 'Electrical & Energy',
  SANITATION = 'Sanitation & Health',
  SAFETY = 'Emergency & Civic Safety'
}

export enum CityZone {
  NORTH = 'North Zone',
  SOUTH = 'South Zone',
  EAST = 'East Zone',
  WEST = 'West Zone',
  CENTRAL = 'Central Zone'
}

export interface Report {
  id: string;
  userId: string;
  userName?: string;
  type: string;
  status: ReportStatus;
  severity: Severity;
  priority: Priority;
  department: Department;
  zone: CityZone;
  hazardWeight: number; // 0-10
  confidence: number;
  estimatedCost: number;
  riskLevel: string;
  location: Location;
  locationName?: string;
  imageUrl: string;
  timestamp: number;
  description?: string;
  isEmergency?: boolean;
  repairBeforeUrl?: string;
  repairAfterUrl?: string;
}

export interface CitizenProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  points: number;
  rank: 'Civic Scout' | 'Urban Guardian' | 'City Hero';
  badges: string[];
  reportCount: number;
  resolvedCount: number;
}

export interface RouteHazard {
  id: string;
  location: Location;
  type: string;
  severity: Severity;
}
