// Portal Authentication for RoadGuard AI
import axios from 'axios';
import { db, logFirestoreWarning, OperationType, signInWithGoogle } from '../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export interface CitizenAuthData {
  id: string;
  name: string;
  email?: string;
  role: 'citizen';
  rank: 'Civic Scout' | 'Urban Guardian' | 'City Hero';
  points: number;
  reportCount: number;
  resolvedCount: number;
  zone: string;
  avatarUrl: string;
  badges: string[];
  registeredAt?: number;
}

export interface AdminAuthData {
  id: string;
  name: string;
  role: 'admin';
  title: string;
  department: string;
  avatarUrl: string;
}

const CITIZEN_STORAGE_KEY = 'roadguard_citizen_session';
const ADMIN_STORAGE_KEY = 'roadguard_admin_session';

// Safe storage wrapper so restricted iframes / private browsing never throw SecurityError
const memoryStore = new Map<string, string>();
const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStore.get(key) ?? null;
    }
  },
  setItem: (key: string, value: string): void => {
    memoryStore.set(key, value);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Fallback already persisted in memoryStore
    }
  },
  removeItem: (key: string): void => {
    memoryStore.delete(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Fallback already cleared in memoryStore
    }
  },
};

function sanitizeCitizenSession(raw: any): CitizenAuthData {
  return {
    id: String(raw.id || ''),
    name: String(raw.name || 'Citizen'),
    email: raw.email ? String(raw.email) : undefined,
    role: 'citizen',
    rank: raw.rank === 'City Hero' || raw.rank === 'Urban Guardian' ? raw.rank : 'Civic Scout',
    points: typeof raw.points === 'number' && Number.isFinite(raw.points) ? raw.points : 100,
    reportCount: typeof raw.reportCount === 'number' && Number.isFinite(raw.reportCount) ? raw.reportCount : 0,
    resolvedCount: typeof raw.resolvedCount === 'number' && Number.isFinite(raw.resolvedCount) ? raw.resolvedCount : 0,
    zone: String(raw.zone || 'Central Zone'),
    avatarUrl: String(
      raw.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80'
    ),
    badges: Array.isArray(raw.badges) ? raw.badges.map(String) : ['Civic Pioneer'],
    registeredAt: typeof raw.registeredAt === 'number' ? raw.registeredAt : undefined,
  };
}

export const portalAuth = {
  // Google Sign-In for visitors on any Google account
  loginCitizenWithGoogle: async (): Promise<{ success: boolean; data?: CitizenAuthData; error?: string }> => {
    try {
      const cred = await signInWithGoogle();
      const fbUser = cred.user;
      if (!fbUser) {
        return { success: false, error: 'Google sign-in did not return an account.' };
      }

      const uid = fbUser.uid;
      const fallbackName = fbUser.displayName || fbUser.email?.split('@')[0] || 'Citizen';
      const fallbackAvatar =
        fbUser.photoURL ||
        'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80';

      let profile: CitizenAuthData = {
        id: uid,
        name: fallbackName,
        email: fbUser.email || undefined,
        role: 'citizen',
        rank: 'Civic Scout',
        points: 100,
        reportCount: 0,
        resolvedCount: 0,
        zone: 'Central Zone',
        avatarUrl: fallbackAvatar,
        badges: ['Civic Pioneer', 'Verified Citizen'],
        registeredAt: Date.now(),
      };

      try {
        const userRef = doc(db, 'users', uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data();
          profile = sanitizeCitizenSession({
            ...profile,
            name: data.displayName || fallbackName,
            email: data.email || fbUser.email || undefined,
            points: typeof data.points === 'number' ? data.points : 100,
            rank: data.rank || 'Civic Scout',
            badges: Array.isArray(data.badges) ? data.badges : profile.badges,
            reportCount: typeof data.reportCount === 'number' ? data.reportCount : 0,
            resolvedCount: typeof data.resolvedCount === 'number' ? data.resolvedCount : 0,
            zone: data.zone || 'Central Zone',
            avatarUrl: data.photoURL || fallbackAvatar,
          });
        } else {
          await setDoc(userRef, {
            uid,
            displayName: profile.name,
            email: profile.email || '',
            points: profile.points,
            rank: profile.rank,
            badges: profile.badges,
            reportCount: 0,
            resolvedCount: 0,
            photoURL: profile.avatarUrl,
            zone: profile.zone,
            registeredAt: profile.registeredAt,
          });
        }
      } catch (fsErr) {
        logFirestoreWarning(fsErr, OperationType.WRITE, `users/${uid}`);
      }

      safeStorage.setItem(CITIZEN_STORAGE_KEY, JSON.stringify(profile));
      window.dispatchEvent(new Event('roadguard_auth_change'));
      return { success: true, data: profile };
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        return { success: false, error: 'Google sign-in popup was closed before completion.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          success: false,
          error: 'Sign-in popup was blocked by your browser. Please allow popups or sign in with Citizen ID.',
        };
      }
      return { success: false, error: err?.message || 'Unable to sign in with Google right now.' };
    }
  },

  // Server-backed Citizen Registration (no plaintext passwords stored in browser)
  registerCitizen: async (params: {
    id: string;
    password: string;
    name: string;
    email?: string;
    zone?: string;
    avatarUrl?: string;
  }): Promise<{ success: boolean; data?: CitizenAuthData; error?: string }> => {
    const cleanId = (params.id || '').trim();
    const cleanPass = (params.password || '').trim();
    const cleanName = (params.name || '').trim();
    const cleanEmail = (params.email || '').trim();
    const cleanZone = (params.zone || '').trim() || 'Central Zone';
    const cleanAvatar =
      params.avatarUrl || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80';

    if (!cleanId || cleanId.length < 3 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
      return {
        success: false,
        error: 'Citizen ID must be at least 3 characters (letters, numbers, underscores, or hyphens).',
      };
    }
    if (!cleanPass || cleanPass.length < 4) {
      return { success: false, error: 'Password must be at least 4 characters long.' };
    }
    if (!cleanName) {
      return { success: false, error: 'Please enter your full citizen name.' };
    }

    try {
      const res = await axios.post('/api/citizens/register', {
        id: cleanId,
        password: cleanPass,
        name: cleanName,
        email: cleanEmail,
        zone: cleanZone,
        avatarUrl: cleanAvatar,
      });

      if (!res.data?.success || !res.data.citizen) {
        return { success: false, error: res.data?.error || 'Registration failed.' };
      }

      const safeProfile = sanitizeCitizenSession(res.data.citizen);
      safeStorage.setItem(CITIZEN_STORAGE_KEY, JSON.stringify(safeProfile));
      window.dispatchEvent(new Event('roadguard_auth_change'));

      // Best-effort sync to Firestore profile
      try {
        await setDoc(doc(db, 'users', safeProfile.id), {
          uid: safeProfile.id,
          displayName: safeProfile.name,
          email: safeProfile.email || '',
          points: safeProfile.points,
          rank: safeProfile.rank,
          badges: safeProfile.badges,
          reportCount: 0,
          resolvedCount: 0,
          photoURL: safeProfile.avatarUrl,
          zone: safeProfile.zone,
          registeredAt: Date.now(),
        });
      } catch (fsErr) {
        logFirestoreWarning(fsErr, OperationType.WRITE, `users/${safeProfile.id}`);
      }

      return { success: true, data: safeProfile };
    } catch (apiErr: any) {
      const msg = apiErr?.response?.data?.error || apiErr?.message || 'Registration failed. Please try again.';
      return { success: false, error: msg };
    }
  },

  // Server-backed Citizen Login
  loginCitizen: async (id: string, pass: string): Promise<{ success: boolean; data?: CitizenAuthData; error?: string }> => {
    const cleanId = (id || '').trim();
    const cleanPass = (pass || '').trim();

    if (!cleanId || !cleanPass) {
      return { success: false, error: 'Please enter both your Citizen ID and Password.' };
    }

    try {
      const res = await axios.post('/api/citizens/login', { id: cleanId, password: cleanPass });
      if (res.data?.success && res.data.citizen) {
        const safeProfile = sanitizeCitizenSession(res.data.citizen);
        safeStorage.setItem(CITIZEN_STORAGE_KEY, JSON.stringify(safeProfile));
        window.dispatchEvent(new Event('roadguard_auth_change'));
        return { success: true, data: safeProfile };
      }
      return { success: false, error: res.data?.error || 'Incorrect Citizen ID or Password.' };
    } catch (err: any) {
      return {
        success: false,
        error:
          err?.response?.data?.error ||
          "Incorrect Citizen ID or Password. If you don't have an account yet, switch to New Registration or continue with Google.",
      };
    }
  },

  awardCitizenPoints: (points: number, isResolved: boolean = false): CitizenAuthData | null => {
    try {
      const current = portalAuth.getCitizen();
      if (!current) return null;

      const newPoints = (current.points || 0) + points;
      const newReportCount = (current.reportCount || 0) + (!isResolved ? 1 : 0);
      const newResolvedCount = (current.resolvedCount || 0) + (isResolved ? 1 : 0);

      let newRank: CitizenAuthData['rank'] = 'Civic Scout';
      if (newPoints >= 500) newRank = 'City Hero';
      else if (newPoints >= 200) newRank = 'Urban Guardian';

      const badges = [...(current.badges || ['Civic Pioneer'])];
      if (newReportCount >= 1 && !badges.includes('Early Sentinel')) badges.push('Early Sentinel');
      if (newReportCount >= 5 && !badges.includes('Hazard Spotter')) badges.push('Hazard Spotter');
      if (newPoints >= 200 && !badges.includes('Urban Guardian')) badges.push('Urban Guardian');
      if (newPoints >= 500 && !badges.includes('City Hero')) badges.push('City Hero');

      const updated: CitizenAuthData = {
        ...current,
        points: newPoints,
        reportCount: newReportCount,
        resolvedCount: newResolvedCount,
        rank: newRank,
        badges,
      };

      safeStorage.setItem(CITIZEN_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event('roadguard_auth_change'));

      axios.post('/api/citizens/award', { id: updated.id, points, isResolved }).catch(() => {});
      return updated;
    } catch (e) {
      console.warn('Error awarding citizen points:', e);
      return null;
    }
  },

  awardCitizenPointsById: (citizenId: string, points: number = 50): void => {
    if (!citizenId) return;
    const current = portalAuth.getCitizen();
    if (current && current.id.toLowerCase() === citizenId.toLowerCase()) {
      portalAuth.awardCitizenPoints(points, true);
      return;
    }
    axios.post('/api/citizens/award', { id: citizenId, points, isResolved: true }).catch(() => {});
  },

  getCitizen: (): CitizenAuthData | null => {
    try {
      const stored = safeStorage.getItem(CITIZEN_STORAGE_KEY);
      if (stored) {
        return sanitizeCitizenSession(JSON.parse(stored));
      }
    } catch (e) {
      console.error('Error reading citizen auth:', e);
    }
    return null;
  },

  logoutCitizen: () => {
    safeStorage.removeItem(CITIZEN_STORAGE_KEY);
    window.dispatchEvent(new Event('roadguard_auth_change'));
  },

  // Server-backed Admin Authentication
  loginAdmin: async (id: string, pass: string): Promise<{ success: boolean; data?: AdminAuthData; error?: string }> => {
    const cleanId = (id || '').trim();
    const cleanPass = (pass || '').trim();
    if (!cleanId || !cleanPass) {
      return { success: false, error: 'Please enter both Authority ID and Password.' };
    }

    try {
      const res = await axios.post('/api/authority/login', { id: cleanId, password: cleanPass });
      if (res.data?.success && res.data.admin) {
        const adminData: AdminAuthData = res.data.admin;
        safeStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(adminData));
        window.dispatchEvent(new Event('roadguard_auth_change'));
        return { success: true, data: adminData };
      }
      return { success: false, error: res.data?.error || 'Incorrect Authority ID or Password.' };
    } catch (err: any) {
      return {
        success: false,
        error: err?.response?.data?.error || 'Access Denied: Incorrect Authority ID or Password.',
      };
    }
  },

  getAdmin: (): AdminAuthData | null => {
    try {
      const stored = safeStorage.getItem(ADMIN_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.error('Error reading admin auth:', e);
    }
    return null;
  },

  logoutAdmin: () => {
    safeStorage.removeItem(ADMIN_STORAGE_KEY);
    window.dispatchEvent(new Event('roadguard_auth_change'));
  },
};
