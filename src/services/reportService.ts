import {
  collection,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  limit,
  onSnapshot,
  setDoc,
  getDoc,
  serverTimestamp,
  getDocs,
  increment,
} from 'firebase/firestore';
import { db, auth, logFirestoreWarning, OperationType } from '../lib/firebase';
import { Report, ReportStatus, CitizenProfile, Priority, Severity, Department, CityZone } from '../types';
import { mergeReports } from '../utils/civicLogic';
import axios from 'axios';

const REPORTS_PATH = 'reports';
const USERS_PATH = 'users';
const LOCAL_REPORTS_KEY = 'roadguard_local_reports';

const INITIAL_REPORTS: Report[] = [
  {
    id: 'rep-001',
    userId: 'jarvis-civic-01',
    userName: 'Jarvis',
    type: 'Severe Pothole & Asphalt Fracture',
    status: ReportStatus.PENDING,
    severity: Severity.HIGH,
    priority: Priority.HIGH,
    department: Department.ROADS,
    zone: CityZone.CENTRAL,
    hazardWeight: 8,
    confidence: 94,
    estimatedCost: 7500,
    riskLevel: 'Dangerous 14cm depression creating acute hazard for two-wheelers and night traffic.',
    location: { lat: 12.9716, lng: 77.5946 },
    locationName: 'MG Road Junction, Central Bengaluru',
    imageUrl: 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 42,
    isEmergency: false,
  },
  {
    id: 'rep-002',
    userId: 'jarvis-civic-01',
    userName: 'Jarvis',
    type: 'Exposed High-Voltage Utility Cable',
    status: ReportStatus.IN_PROGRESS,
    severity: Severity.CRITICAL,
    priority: Priority.EMERGENCY,
    department: Department.ELECTRICAL,
    zone: CityZone.EAST,
    hazardWeight: 10,
    confidence: 97,
    estimatedCost: 18500,
    riskLevel: 'Damaged insulation with exposed live junction box near pedestrian crossing.',
    location: { lat: 12.9783, lng: 77.6408 },
    locationName: 'Indiranagar 100ft Road, East Zone',
    imageUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 120,
    isEmergency: true,
  },
  {
    id: 'rep-003',
    userId: 'jarvis-civic-01',
    userName: 'Jarvis',
    type: 'Monsoon Waterlogging & Storm Drain Clog',
    status: ReportStatus.VERIFIED,
    severity: Severity.HIGH,
    priority: Priority.HIGH,
    department: Department.WATER,
    zone: CityZone.SOUTH,
    hazardWeight: 8,
    confidence: 91,
    estimatedCost: 12000,
    riskLevel: 'Flooding covering 45m of carriageway causing severe vehicular congestion.',
    location: { lat: 12.9279, lng: 77.6271 },
    locationName: 'Koramangala 80ft Road, South Zone',
    imageUrl: 'https://images.unsplash.com/photo-1517649763962-0c623266ddc0?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 240,
    isEmergency: false,
  },
  {
    id: 'rep-004',
    userId: 'citizen-99',
    userName: 'Anita Rao',
    type: 'Illegal Construction Waste Dumping',
    status: ReportStatus.RESOLVED,
    severity: Severity.MEDIUM,
    priority: Priority.MEDIUM,
    department: Department.SANITATION,
    zone: CityZone.WEST,
    hazardWeight: 5,
    confidence: 89,
    estimatedCost: 4500,
    riskLevel: 'Commercial concrete rubble encroaching onto pedestrian footpath.',
    location: { lat: 12.9915, lng: 77.5558 },
    locationName: 'Rajajinagar 1st Block, West Zone',
    imageUrl: 'https://images.unsplash.com/photo-1605600659908-0ef719419d41?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 480,
    isEmergency: false,
  },
];

let memoryReports: Report[] = [];

function getLocalReports(): Report[] {
  if (memoryReports.length > 0) {
    return memoryReports;
  }
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryReports = parsed;
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Local reports read warning:', e);
  }
  memoryReports = [...INITIAL_REPORTS];
  return memoryReports;
}

function saveLocalReports(reports: Report[]) {
  memoryReports = reports;
  try {
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(reports));
  } catch {
    try {
      const lightweight = reports.map((r, idx) => {
        if (idx > 2 && r.imageUrl && r.imageUrl.length > 1000) {
          return {
            ...r,
            imageUrl: r.imageUrl.startsWith('http')
              ? r.imageUrl
              : 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=600&q=80',
          };
        }
        return r;
      });
      localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(lightweight));
    } catch {
      // Keep in-memory cache active
    }
  }
}

let syncChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncChannel = new BroadcastChannel('roadguard_sync_channel');
  }
} catch {
  // BroadcastChannel unavailable
}

function broadcastSync(type: string, data?: any) {
  try {
    syncChannel?.postMessage({ type, data, timestamp: Date.now() });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('roadguard_sync', { detail: { type, data } }));
    }
  } catch {
    // Ignore
  }
}

export const reportService = {
  subscribeToReports: (callback: (reports: Report[]) => void) => {
    let active = true;

    const local = getLocalReports();
    callback(local);

    const fetchFromServer = async () => {
      try {
        const res = await axios.get('/api/reports');
        if (active && res.data?.reports && Array.isArray(res.data.reports)) {
          const merged = mergeReports(
            res.data.reports,
            memoryReports.length > 0 ? memoryReports : getLocalReports()
          );
          saveLocalReports(merged);
          callback(merged);
        }
      } catch {
        // Retain current store when server is transiently unreachable
      }
    };
    fetchFromServer();

    let unsubscribeFirestore = () => {};
    if (auth.currentUser) {
      try {
        const q = query(collection(db, REPORTS_PATH), orderBy('timestamp', 'desc'), limit(100));
        unsubscribeFirestore = onSnapshot(
          q,
          (snapshot) => {
            if (!active) return;
            if (!snapshot.empty) {
              const firestoreReports = snapshot.docs.map((d) => ({
                ...d.data(),
                id: d.id,
              })) as Report[];
              const currentStore = memoryReports.length > 0 ? memoryReports : getLocalReports();
              const merged = mergeReports(firestoreReports, currentStore);
              saveLocalReports(merged);
              callback(merged);
            }
          },
          (error) => {
            logFirestoreWarning(error, OperationType.LIST, REPORTS_PATH);
          }
        );
      } catch (e) {
        logFirestoreWarning(e, OperationType.LIST, REPORTS_PATH);
      }
    }

    const handleSyncMessage = () => {
      if (!active) return;
      fetchFromServer();
    };

    if (syncChannel) {
      syncChannel.addEventListener('message', handleSyncMessage);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('roadguard_sync', handleSyncMessage);
      window.addEventListener('storage', handleSyncMessage);
    }

    const interval = setInterval(() => {
      if (active) fetchFromServer();
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
      unsubscribeFirestore();
      if (syncChannel) {
        syncChannel.removeEventListener('message', handleSyncMessage);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('roadguard_sync', handleSyncMessage);
        window.removeEventListener('storage', handleSyncMessage);
      }
    };
  },

  getReports: async (): Promise<Report[]> => {
    try {
      const res = await axios.get('/api/reports');
      if (res.data?.reports && Array.isArray(res.data.reports)) {
        const merged = mergeReports(
          res.data.reports,
          memoryReports.length > 0 ? memoryReports : getLocalReports()
        );
        saveLocalReports(merged);
        return merged;
      }
    } catch {
      // Fallback to Firestore
    }

    if (auth.currentUser) {
      try {
        const q = query(collection(db, REPORTS_PATH), orderBy('timestamp', 'desc'), limit(100));
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
          const firestoreReports = snapshot.docs.map((d) => ({
            ...d.data(),
            id: d.id,
          })) as Report[];
          const merged = mergeReports(
            firestoreReports,
            memoryReports.length > 0 ? memoryReports : getLocalReports()
          );
          saveLocalReports(merged);
          return merged;
        }
      } catch (error) {
        logFirestoreWarning(error, OperationType.LIST, REPORTS_PATH);
      }
    }
    return getLocalReports();
  },

  getCitizenProfile: async (uid: string): Promise<CitizenProfile> => {
    const fallback: CitizenProfile = {
      uid,
      displayName: auth.currentUser?.displayName || uid || 'Citizen',
      photoURL:
        auth.currentUser?.photoURL ||
        'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80',
      points: 100,
      rank: 'Civic Scout',
      badges: ['Civic Pioneer'],
      reportCount: 0,
      resolvedCount: 0,
    };

    try {
      const docRef = doc(db, USERS_PATH, uid);
      const snap = await getDoc(docRef);
      if (snap.exists()) return snap.data() as CitizenProfile;
      await setDoc(docRef, fallback);
      return fallback;
    } catch (error) {
      logFirestoreWarning(error, OperationType.GET, `${USERS_PATH}/${uid}`);
      return fallback;
    }
  },

  updateCitizenPoints: async (uid: string, points: number, isResolved: boolean = false) => {
    try {
      const docRef = doc(db, USERS_PATH, uid);
      await updateDoc(docRef, {
        points: increment(points),
        reportCount: increment(points > 0 && !isResolved ? 1 : 0),
        resolvedCount: increment(isResolved ? 1 : 0),
      });
    } catch (e) {
      logFirestoreWarning(e, OperationType.UPDATE, `${USERS_PATH}/${uid}`);
    }
  },

  saveReport: async (reportData: Omit<Report, 'id'>): Promise<string> => {
    const generatedId = `rg-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
    const newReport: Report = {
      ...reportData,
      id: generatedId,
    };

    const existing = getLocalReports();
    saveLocalReports([newReport, ...existing]);
    broadcastSync('report_created', newReport);

    // Server API persists to reports.json AND triggers Telegram alert once
    try {
      await axios.post('/api/reports', { report: newReport });
    } catch (apiErr) {
      console.warn('Server report save notice:', apiErr);
    }

    if (auth.currentUser) {
      try {
        const sanitizedData: Record<string, any> = Object.fromEntries(
          Object.entries(newReport).filter(([, v]) => v !== undefined)
        );
        if (typeof sanitizedData.imageUrl === 'string' && sanitizedData.imageUrl.length > 200000) {
          sanitizedData.imageUrl =
            'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=600&q=80';
        }
        await setDoc(doc(db, REPORTS_PATH, newReport.id), {
          ...sanitizedData,
          createdAt: serverTimestamp(),
        });
      } catch (firestoreError) {
        logFirestoreWarning(firestoreError, OperationType.CREATE, `${REPORTS_PATH}/${newReport.id}`);
      }
    }

    return newReport.id;
  },

  updateReportStatus: async (reportId: string, status: ReportStatus, citizenId?: string): Promise<void> => {
    const current = getLocalReports();
    saveLocalReports(current.map((r) => (r.id === reportId ? { ...r, status } : r)));
    broadcastSync('report_status_updated', { reportId, status });

    await axios.patch(`/api/reports/${reportId}/status`, { status });

    if (auth.currentUser) {
      try {
        const reportRef = doc(db, REPORTS_PATH, reportId);
        await updateDoc(reportRef, {
          status,
          updatedAt: serverTimestamp(),
        });
        if (status === ReportStatus.RESOLVED && citizenId) {
          await reportService.updateCitizenPoints(citizenId, 50, true);
        }
      } catch (error) {
        logFirestoreWarning(error, OperationType.UPDATE, `${REPORTS_PATH}/${reportId}`);
      }
    }
  },

  deleteReport: async (reportId: string): Promise<void> => {
    const current = getLocalReports();
    saveLocalReports(current.filter((r) => r.id !== reportId));
    broadcastSync('report_deleted', { reportId });

    await axios.delete(`/api/reports/${reportId}`);

    if (auth.currentUser) {
      try {
        const reportRef = doc(db, REPORTS_PATH, reportId);
        await deleteDoc(reportRef);
      } catch (err) {
        logFirestoreWarning(err, OperationType.DELETE, `${REPORTS_PATH}/${reportId}`);
      }
    }
  },
};
