import { useState, useRef, useEffect } from 'react';
import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Camera, MapPin, Loader2, CheckCircle2, AlertTriangle, Upload,
  Image as ImageIcon, User, Trophy, Shield, Navigation,
  History, ArrowRight, Zap, LogIn, LogOut, KeyRound, Sparkles,
  Eye, EyeOff, Lock, AlertCircle, UserPlus, Award, Check,
  Building2, Mail, BadgeCheck, RefreshCw, X, ScanLine
} from 'lucide-react';
import MapComponent from '../MapComponent';
import { analyzeInfrastructureImage } from '../../services/aiService';
import { reportService } from '../../services/reportService';
import { Report, ReportStatus, Location, Priority } from '../../types';
import { auth, logout as fbLogout } from '../../lib/firebase';
import { portalAuth, CitizenAuthData } from '../../services/portalAuth';
import { calculateCitizenProgress, calculateSafeRouteDestination } from '../../utils/civicLogic';

const PRESET_AVATARS = [
  { id: '1', url: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=160&q=80', label: 'Tech Guardian' },
  { id: '2', url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=160&q=80', label: 'Civic Scout' },
  { id: '3', url: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=160&q=80', label: 'City Inspector' },
  { id: '4', url: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=160&q=80', label: 'Eco Sentinel' },
  { id: '5', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&q=80', label: 'Urban Patrol' },
  { id: '6', url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=160&q=80', label: 'Community Lead' },
];

const CITY_ZONES = [
  'Central Zone',
  'North Zone',
  'South Zone',
  'East Zone',
  'West Zone'
];

export default function CitizenPortal() {
  const [activeTab, setActiveTab] = useState<'home' | 'report' | 'route' | 'rewards'>('home');
  const [image, setImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [streamVersion, setStreamVersion] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [source, setSource] = useState('Current Location');
  const [destination, setDestination] = useState('');
  const [isCalculatingRoute, setIsCalculatingRoute] = useState(false);
  const [showActiveRoute, setShowActiveRoute] = useState(false);
  const [routeDestCoord, setRouteDestCoord] = useState<Location | undefined>(undefined);
  const [location, setLocation] = useState<Location>({ lat: 12.9716, lng: 77.5946 });
  const [locationName, setLocationName] = useState('Central Bengaluru (12.9716, 77.5946)');
  const [reportResult, setReportResult] = useState<any>(null);
  const [noDefectMessage, setNoDefectMessage] = useState<string | null>(null);
  const [noDefectConfidence, setNoDefectConfidence] = useState<number | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [history, setHistory] = useState<Report[]>([]);
  const [citizenSession, setCitizenSession] = useState<CitizenAuthData | null>(portalAuth.getCitizen());

  // Auth Mode: 'login' | 'register'
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // Login form state
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isGoogleLoggingIn, setIsGoogleLoggingIn] = useState(false);

  // Registration form state
  const [regId, setRegId] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regZone, setRegZone] = useState(CITY_ZONES[0]);
  const [regAvatar, setRegAvatar] = useState(PRESET_AVATARS[0].url);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regError, setRegError] = useState('');
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);

  // Feedback notifications & incident log filter
  const [pointsNotice, setPointsNotice] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'mine'>('all');
  const [isEmergencyReport, setIsEmergencyReport] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Sync auth state
  useEffect(() => {
    const handleAuthChange = () => {
      setCitizenSession(portalAuth.getCitizen());
    };
    window.addEventListener('roadguard_auth_change', handleAuthChange);
    return () => window.removeEventListener('roadguard_auth_change', handleAuthChange);
  }, []);

  const handleCitizenLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const res = await portalAuth.loginCitizen(loginId, loginPassword);
      if (res.success && res.data) {
        setCitizenSession(res.data);
        setPointsNotice(`Welcome back, ${res.data.name}. Access granted to Citizen Portal.`);
      } else {
        setLoginError(res.error || 'Authentication failed. Please verify your ID and Password.');
      }
    } catch (err: any) {
      setLoginError(err.message || 'Login error occurred.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleCitizenLogin = async () => {
    setLoginError('');
    setRegError('');
    setIsGoogleLoggingIn(true);
    try {
      const res = await portalAuth.loginCitizenWithGoogle();
      if (res.success && res.data) {
        setCitizenSession(res.data);
        setPointsNotice(`Welcome, ${res.data.name}. Signed in with Google.`);
      } else {
        setLoginError(res.error || 'Unable to sign in with Google.');
      }
    } catch (err: any) {
      setLoginError(err.message || 'Google sign-in failed.');
    } finally {
      setIsGoogleLoggingIn(false);
    }
  };

  const handleCitizenRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');
    if (regPassword !== regConfirmPassword) {
      setRegError('Passwords do not match. Please verify both password entries.');
      return;
    }
    if (regPassword.length < 4) {
      setRegError('Password must be at least 4 characters long.');
      return;
    }
    if (regId.trim().length < 3) {
      setRegError('Citizen ID must be at least 3 characters (e.g. alex_guard).');
      return;
    }
    if (!regName.trim()) {
      setRegError('Please enter your full citizen name.');
      return;
    }

    setIsSubmittingReg(true);
    try {
      const res = await portalAuth.registerCitizen({
        id: regId,
        password: regPassword,
        name: regName,
        email: regEmail,
        zone: regZone,
        avatarUrl: regAvatar
      });
      if (res.success && res.data) {
        setCitizenSession(res.data);
        setPointsNotice(`Welcome to RoadGuard AI, ${res.data.name}. 100 Starter Civic Points granted.`);
      } else {
        setRegError(res.error || 'Registration failed. Please check your credentials.');
      }
    } catch (err: any) {
      setRegError(err.message || 'An error occurred during registration.');
    } finally {
      setIsSubmittingReg(false);
    }
  };

  const handleLogout = () => {
    stopCamera();
    portalAuth.logoutCitizen();
    setCitizenSession(null);
    setLoginId('');
    setLoginPassword('');
    setLoginError('');
    setAnalysisError(null);
    setPointsNotice(null);
    fbLogout();
  };

  const compressImage = (dataUrl: string, maxDimension = 1000, quality = 0.8): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          }
        } else if (height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } else {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      const videoStream = videoRef.current.srcObject as MediaStream | null;
      videoStream?.getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsCameraStarting(false);
    setIsVideoReady(false);
  };

  const startCamera = async (preferredFacing?: 'environment' | 'user') => {
    const targetFacing = preferredFacing ?? facingMode;
    setCameraError(null);
    setNoDefectMessage(null);
    setNoDefectConfidence(null);
    setAnalysisError(null);
    setReportResult(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "Live camera is not supported in this browser context (requires HTTPS or camera permission). Use 'Select File' to upload or capture a photo."
      );
      return;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    setIsCameraStarting(true);
    setIsVideoReady(false);

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === 'OverconstrainedError' ||
          constraintErr?.name === 'ConstraintNotSatisfiedError' ||
          constraintErr?.name === 'NotFoundError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false
          });
        } else {
          throw constraintErr;
        }
      }

      streamRef.current = stream;
      setFacingMode(targetFacing);
      setImage(null);
      setIsCameraActive(true);
      setStreamVersion((v) => v + 1);
    } catch (e: any) {
      console.error("Camera error:", e);
      stopCamera();
      const errName = e?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError(
          "Camera permission was denied. Please allow camera access in your browser site settings and try again, or upload a photo directly."
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError(
          "No camera device was detected on this system. Please connect a camera or use 'Select File' to upload a photo."
        );
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setCameraError(
          "Your camera is currently being used by another application or tab. Close the other app and click Retry."
        );
      } else {
        setCameraError(
          "Unable to initialize the live camera feed in this window. Please try again or upload an image file directly."
        );
      }
    } finally {
      setIsCameraStarting(false);
    }
  };

  const switchCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    startCamera(nextFacing);
  };

  // Attach active MediaStream once <video> mounts
  useEffect(() => {
    if (!isCameraActive || !videoRef.current || !streamRef.current) return;

    const video = videoRef.current;
    video.srcObject = streamRef.current;

    const markReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setIsVideoReady(true);
      }
    };

    video.addEventListener('loadedmetadata', markReady);
    video.addEventListener('canplay', markReady);
    video.addEventListener('playing', markReady);

    video.play().catch((playErr) => {
      console.warn("Video playback notice:", playErr);
    });

    if (video.readyState >= 2 && video.videoWidth > 0) {
      setIsVideoReady(true);
    }

    return () => {
      video.removeEventListener('loadedmetadata', markReady);
      video.removeEventListener('canplay', markReady);
      video.removeEventListener('playing', markReady);
    };
  }, [isCameraActive, streamVersion]);

  useEffect(() => {
    if (activeTab !== 'report' || !citizenSession) {
      if (streamRef.current || isCameraActive) {
        stopCamera();
      }
    }
  }, [activeTab, citizenSession]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video.videoWidth || !video.videoHeight) {
      setCameraError("Camera feed is still warming up. Please wait a moment and try snapping again.");
      return;
    }

    const targetWidth = Math.min(video.videoWidth, 1024);
    const targetHeight = Math.round((targetWidth * video.videoHeight) / video.videoWidth);
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    setImage(dataUrl);
    setCameraError(null);
    setReportResult(null);
    setNoDefectMessage(null);
    setNoDefectConfidence(null);
    setAnalysisError(null);
    stopCamera();
  };

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const newLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setLocation(newLoc);
          setLocationName(`GPS: ${newLoc.lat.toFixed(4)}, ${newLoc.lng.toFixed(4)}`);
        },
        (err) => {
          console.warn("Location error, using default city center:", err);
          setLocationName('Central Bengaluru (12.9716, 77.5946)');
        }
      );
    }

    const unsubscribe = reportService.subscribeToReports((reports) => {
      setHistory(reports);
    });

    return () => unsubscribe?.();
  }, []);

  const calculateSafeRoute = async () => {
    if (!destination.trim()) return;
    setIsCalculatingRoute(true);

    const targetDest = calculateSafeRouteDestination(location, destination);
    setRouteDestCoord(targetDest);
    await new Promise(r => setTimeout(r, 450));
    setShowActiveRoute(true);
    setIsCalculatingRoute(false);
  };

  const processImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setCameraError('Please select a valid image file (JPEG, PNG, or WebP).');
      return;
    }
    if (isCameraActive) {
      stopCamera();
    }
    const reader = new FileReader();
    reader.onloadend = async () => {
      const rawUrl = reader.result as string;
      const compressed = await compressImage(rawUrl);
      setImage(compressed);
      setReportResult(null);
      setNoDefectMessage(null);
      setNoDefectConfidence(null);
      setAnalysisError(null);
      setCameraError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processImageFile(file);
    }
    e.target.value = '';
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processImageFile(file);
    }
  };

  const startAnalysis = async () => {
    if (!image) return;
    setIsAnalyzing(true);
    setReportResult(null);
    setNoDefectMessage(null);
    setNoDefectConfidence(null);
    setAnalysisError(null);

    try {
      const result = await analyzeInfrastructureImage(image, location);

      const currentUserName = citizenSession?.name || auth.currentUser?.displayName || 'Citizen';
      const currentUserId = citizenSession?.id || auth.currentUser?.uid || 'citizen';

      if (result && result.hasDefect === false) {
        setNoDefectConfidence(result.confidence ?? null);
        setNoDefectMessage(
          result.riskLevel ||
            'No civic hazard or road defect detected. Surface appears clear and safe. No incident filed with the Municipal Authority.'
        );
        return;
      }

      if (result && result.hasDefect) {
        const reportData: Omit<Report, 'id'> = {
          userId: currentUserId,
          userName: currentUserName,
          type: result.type,
          status: ReportStatus.PENDING,
          severity: result.severity,
          priority: isEmergencyReport ? Priority.EMERGENCY : result.priority,
          department: result.department,
          zone: result.zone,
          hazardWeight: result.hazardWeight,
          confidence: result.confidence,
          estimatedCost: result.estimatedCost,
          riskLevel: result.riskLevel,
          location,
          locationName,
          imageUrl: image,
          timestamp: Date.now(),
          isEmergency: isEmergencyReport || result.isEmergency
        };

        try {
          // reportService.saveReport triggers POST /api/reports which dispatches Telegram alert server-side
          const newId = await reportService.saveReport(reportData);
          const finalReport = { ...reportData, id: newId };
          setReportResult(finalReport);

          const updatedCitizen = portalAuth.awardCitizenPoints(25);
          if (updatedCitizen) {
            setCitizenSession(updatedCitizen);
            setPointsNotice('+25 Civic Contribution Points earned. Incident filed with Municipal Authority.');
          }
        } catch (saveErr: any) {
          console.error('Report save failure after AI analysis:', saveErr);
          setReportResult({ ...reportData, id: 'unsaved' });
          setAnalysisError(
            saveErr?.message ||
              'AI inspection succeeded, but saving the report failed. Please check your connection and try submitting again.'
          );
        }
      } else {
        setNoDefectMessage('No road surface defects or hazards detected in the submitted image. No report was submitted.');
      }
    } catch (err: any) {
      console.error('Analysis failure:', err);
      setAnalysisError(
        err?.message || 'Unable to reach the AI inspection service right now. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const isUserAuthenticated = Boolean(citizenSession);
  const citizenProgress = calculateCitizenProgress(citizenSession?.points ?? 100);

  const myReportsCount = history.filter(
    (h) =>
      h.userId === citizenSession?.id ||
      h.userName?.toLowerCase() === citizenSession?.name.toLowerCase()
  ).length;

  const displayedReports =
    historyFilter === 'mine'
      ? history.filter(
          (h) =>
            h.userId === citizenSession?.id ||
            h.userName?.toLowerCase() === citizenSession?.name.toLowerCase()
        )
      : history;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {!isUserAuthenticated ? (
        <div className="min-h-[78vh] flex items-center justify-center py-4">
          <div className="w-full max-w-lg p-6 sm:p-8 rounded-2xl rg-panel space-y-6">
            {/* Auth Mode Switcher */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#080D16]/75 border border-slate-400/15">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setLoginError('');
                  setRegError('');
                }}
                className={`py-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  authMode === 'login'
                    ? 'bg-[#35B6E8] text-[#080D16] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setLoginError('');
                  setRegError('');
                }}
                className={`py-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  authMode === 'register'
                    ? 'bg-[#35B6E8] text-[#080D16] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span>New Registration</span>
              </button>
            </div>

            {authMode === 'login' ? (
              <div className="space-y-6">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/30 flex items-center justify-center mx-auto text-[#35B6E8]">
                    <Shield className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#F1F5F9] tracking-tight">
                    Citizen Portal Access
                  </h2>
                  <p className="text-sm text-[#94A3B8]">
                    Sign in to report road hazards, navigate safely, and track municipal repairs.
                  </p>
                </div>

                {/* One-click Google Sign-In for visitors on any Google account */}
                <button
                  type="button"
                  onClick={handleGoogleCitizenLogin}
                  disabled={isGoogleLoggingIn || isLoggingIn}
                  className="w-full py-3 px-4 rounded-xl bg-[#101927] hover:bg-[#16253A] border border-slate-400/20 hover:border-[#35B6E8]/40 text-[#F1F5F9] font-semibold text-sm transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
                >
                  {isGoogleLoggingIn ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#35B6E8]" />
                      <span>Connecting Google Account...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88z" />
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.1A12 12 0 0 0 12 24z" />
                        <path fill="#FBBC05" d="M5.28 14.28A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.1z" />
                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
                      </svg>
                      <span>Continue with Google</span>
                    </>
                  )}
                </button>

                <div className="relative flex items-center gap-3 text-xs text-[#64748B]">
                  <div className="h-px flex-1 bg-slate-400/15" />
                  <span>or sign in with Citizen ID</span>
                  <div className="h-px flex-1 bg-slate-400/15" />
                </div>

                <form onSubmit={handleCitizenLogin} className="space-y-4">
                  <div>
                    <label htmlFor="citizen-login-id" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                      Citizen ID / Username
                    </label>
                    <input
                      id="citizen-login-id"
                      type="text"
                      value={loginId}
                      onChange={(e) => {
                        setLoginId(e.target.value);
                        if (loginError) setLoginError('');
                      }}
                      placeholder="e.g. Jarvis or your registered ID"
                      required
                      autoFocus
                      autoComplete="username"
                      className="w-full px-4 py-3 rounded-xl rg-input text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label htmlFor="citizen-login-password" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="citizen-login-password"
                        type={showPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (loginError) setLoginError('');
                        }}
                        placeholder="Enter your password"
                        required
                        autoComplete="current-password"
                        className="w-full px-4 py-3 pr-11 rounded-xl rg-input text-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F1F5F9] p-1.5 cursor-pointer"
                        title={showPassword ? 'Hide password' : 'Show password'}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {loginError && (
                    <div className="p-3.5 rounded-xl bg-[#F06464]/10 border border-[#F06464]/30 text-[#F06464] text-xs flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{loginError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full py-3.5 rounded-xl bg-[#35B6E8] hover:bg-[#4CC4F2] disabled:opacity-50 text-[#080D16] font-semibold text-sm transition-all shadow-[0_12px_28px_-10px_rgba(53,182,232,0.65)] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isLoggingIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying Credentials...</span>
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>Sign In to Citizen Portal</span>
                      </>
                    )}
                  </button>
                </form>

                {/* Demo Credentials & Switch */}
                <div className="pt-4 border-t border-slate-400/12 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8] rg-subsurface px-3.5 py-2.5 rounded-xl">
                    <div className="font-mono text-[11px] truncate">
                      Demo: <strong className="text-[#35B6E8]">Jarvis</strong> · Pass:{' '}
                      <strong className="text-[#35B6E8]">Jarvis6996</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginId('Jarvis');
                        setLoginPassword('Jarvis6996');
                        setLoginError('');
                      }}
                      className="text-[#35B6E8] hover:text-[#66CCF2] font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Quick Fill
                    </button>
                  </div>

                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setLoginError('');
                        setRegError('');
                      }}
                      className="text-xs text-[#94A3B8] hover:text-[#F1F5F9] transition-colors cursor-pointer"
                    >
                      New resident?{' '}
                      <span className="text-[#35B6E8] font-semibold underline underline-offset-4">
                        Register a Citizen Account
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="text-center space-y-1.5">
                  <div className="w-12 h-12 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/30 flex items-center justify-center mx-auto text-[#35B6E8]">
                    <UserPlus className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#F1F5F9] tracking-tight">
                    Citizen Registration
                  </h2>
                  <p className="text-sm text-[#94A3B8]">
                    Create your verified profile to submit hazard reports and earn civic points.
                  </p>
                </div>

                <form onSubmit={handleCitizenRegister} className="space-y-4">
                  {/* Avatar Picker */}
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-2">
                      Select Profile Avatar
                    </label>
                    <div className="grid grid-cols-6 gap-2">
                      {PRESET_AVATARS.map((av) => (
                        <button
                          key={av.id}
                          type="button"
                          onClick={() => setRegAvatar(av.url)}
                          className={`relative rounded-xl overflow-hidden border-2 transition-all p-0.5 cursor-pointer ${
                            regAvatar === av.url
                              ? 'border-[#35B6E8] scale-105'
                              : 'border-slate-400/15 opacity-65 hover:opacity-100'
                          }`}
                          title={av.label}
                        >
                          <img
                            src={av.url}
                            alt={av.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-10 object-cover rounded-lg"
                          />
                          {regAvatar === av.url && (
                            <div className="absolute inset-0 bg-[#35B6E8]/25 flex items-center justify-center">
                              <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Citizen ID & Name */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="citizen-reg-id" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Citizen ID
                      </label>
                      <input
                        id="citizen-reg-id"
                        type="text"
                        value={regId}
                        onChange={(e) => {
                          setRegId(e.target.value.replace(/\s+/g, '_'));
                          if (regError) setRegError('');
                        }}
                        placeholder="e.g. alex_guard"
                        required
                        autoComplete="username"
                        className="w-full px-3.5 py-2.5 rounded-xl rg-input text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="citizen-reg-name" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Full Name
                      </label>
                      <input
                        id="citizen-reg-name"
                        type="text"
                        value={regName}
                        onChange={(e) => {
                          setRegName(e.target.value);
                          if (regError) setRegError('');
                        }}
                        placeholder="e.g. Alex Morgan"
                        required
                        autoComplete="name"
                        className="w-full px-3.5 py-2.5 rounded-xl rg-input text-sm"
                      />
                    </div>
                  </div>

                  {/* Email & Zone */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="citizen-reg-email" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Email (Optional)
                      </label>
                      <input
                        id="citizen-reg-email"
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="resident@city.gov"
                        autoComplete="email"
                        className="w-full px-3.5 py-2.5 rounded-xl rg-input text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="citizen-reg-zone" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Municipal Zone
                      </label>
                      <select
                        id="citizen-reg-zone"
                        value={regZone}
                        onChange={(e) => setRegZone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl rg-input text-sm"
                      >
                        {CITY_ZONES.map((z) => (
                          <option key={z} value={z} className="bg-[#101927] text-[#F1F5F9]">
                            {z}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Password & Confirm */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="citizen-reg-password" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Create Password
                      </label>
                      <div className="relative">
                        <input
                          id="citizen-reg-password"
                          type={showRegPassword ? 'text' : 'password'}
                          value={regPassword}
                          onChange={(e) => {
                            setRegPassword(e.target.value);
                            if (regError) setRegError('');
                          }}
                          placeholder="Min 4 characters"
                          required
                          autoComplete="new-password"
                          className="w-full px-3.5 py-2.5 pr-10 rounded-xl rg-input text-sm font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#F1F5F9] p-1 cursor-pointer"
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        >
                          {showRegPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="citizen-reg-confirm" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                        Confirm Password
                      </label>
                      <input
                        id="citizen-reg-confirm"
                        type={showRegPassword ? 'text' : 'password'}
                        value={regConfirmPassword}
                        onChange={(e) => {
                          setRegConfirmPassword(e.target.value);
                          if (regError) setRegError('');
                        }}
                        placeholder="Re-enter password"
                        required
                        autoComplete="new-password"
                        className="w-full px-3.5 py-2.5 rounded-xl rg-input text-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* Onboarding Perks Summary */}
                  <div className="px-4 py-3 rounded-xl bg-[#35B6E8]/8 border border-[#35B6E8]/20 text-xs text-[#94A3B8]">
                    <span className="font-semibold text-[#F1F5F9]">Includes:</span>{' '}
                    100 Starter Civic Points · Civic Scout Rank · Verified Citizen ID · Real-Time AI Hazard Scan
                  </div>

                  {regError && (
                    <div className="p-3.5 rounded-xl bg-[#F06464]/10 border border-[#F06464]/30 text-[#F06464] text-xs flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{regError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmittingReg}
                    className="w-full py-3.5 rounded-xl bg-[#35B6E8] hover:bg-[#4CC4F2] disabled:opacity-50 text-[#080D16] font-semibold text-sm transition-all shadow-[0_12px_28px_-10px_rgba(53,182,232,0.65)] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmittingReg ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Registering Profile...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Complete Registration</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="pt-2 border-t border-slate-400/12 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setLoginError('');
                      setRegError('');
                    }}
                    className="text-xs text-[#94A3B8] hover:text-[#F1F5F9] transition-colors cursor-pointer"
                  >
                    Already have a Citizen ID?{' '}
                    <span className="text-[#35B6E8] font-semibold underline underline-offset-4">Sign In</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Notification Banner */}
          <AnimatePresence>
            {pointsNotice && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="px-4 py-3.5 rounded-xl bg-[#121E2D]/90 border border-[#35B6E8]/35 text-[#F1F5F9] flex items-center justify-between gap-4 backdrop-blur-md shadow-lg"
              >
                <div className="flex items-center gap-3 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-[#35C98B] shrink-0" />
                  <span>{pointsNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPointsNotice(null)}
                  className="text-[#94A3B8] hover:text-[#F1F5F9] p-1 cursor-pointer"
                  aria-label="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Citizen Dashboard Header */}
          <div className="rg-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <img
                src={
                  citizenSession?.avatarUrl ||
                  auth.currentUser?.photoURL ||
                  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80'
                }
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-xl border border-[#35B6E8]/35 object-cover shrink-0"
                alt={citizenSession?.name || 'Citizen profile'}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F1F5F9] tracking-tight truncate">
                    {citizenSession?.name || auth.currentUser?.displayName || 'Citizen'}
                  </h1>
                  <span className="text-xs font-mono text-[#35B6E8]">
                    @{citizenSession?.id || 'citizen'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-xs text-[#94A3B8]">
                  <span className="font-semibold text-[#F2B84B] tabular-nums">
                    {citizenSession?.points || 100} Points
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{citizenSession?.rank || 'Civic Scout'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{citizenSession?.zone || 'Central Zone'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{history.length} City Reports</span>
                </div>
              </div>
            </div>

            {/* Segmented Portal Navigation */}
            <div className="flex items-center gap-2.5 w-full lg:w-auto">
              <div className="flex items-center p-1 rounded-xl bg-[#080D16]/75 border border-slate-400/15 w-full lg:w-auto overflow-x-auto no-scrollbar">
                {[
                  { id: 'home', name: 'Overview', icon: Shield },
                  { id: 'report', name: 'Submit Report', icon: Camera },
                  { id: 'route', name: 'Safe Route', icon: Navigation },
                  { id: 'rewards', name: 'Rewards & ID', icon: Trophy },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#35B6E8] text-[#080D16] shadow-sm'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <tab.icon className="w-3.5 h-3.5" />
                    <span>{tab.name}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLogout}
                title="Sign Out"
                aria-label="Sign Out"
                className="p-2.5 rounded-xl bg-[#080D16]/75 border border-slate-400/15 text-[#94A3B8] hover:text-[#F06464] hover:border-[#F06464]/35 transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-6 items-start">
            {/* Primary Workspace Column */}
            <div className="w-full lg:w-2/3">
              <AnimatePresence mode="wait">
                {activeTab === 'home' && (
                  <motion.div
                    key="home-tab"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.2 }}
                    className="grid grid-cols-1 md:grid-cols-2 gap-5"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTab('report')}
                      className="group p-7 rounded-2xl rg-panel-interactive text-left flex flex-col justify-between gap-6 cursor-pointer"
                    >
                      <div className="space-y-4">
                        <div className="w-12 h-12 rounded-xl bg-[#35B6E8]/12 border border-[#35B6E8]/30 flex items-center justify-center text-[#35B6E8]">
                          <Camera className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="font-display text-xl font-bold text-[#F1F5F9] mb-1.5">
                            Submit Hazard Report
                          </h3>
                          <p className="text-sm text-[#94A3B8] leading-relaxed">
                            Capture road damage with live camera or photo upload for instant Gemini vision classification and municipal dispatch.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[#35B6E8] font-semibold text-xs group-hover:gap-3 transition-all">
                        <span>Open AI Scanner</span>
                        <ArrowRight className="w-4 h-4" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('route')}
                      className="group p-7 rounded-2xl rg-panel-interactive text-left flex flex-col justify-between gap-6 cursor-pointer"
                    >
                      <div className="space-y-4">
                        <div className="w-12 h-12 rounded-xl bg-[#35C98B]/12 border border-[#35C98B]/30 flex items-center justify-center text-[#35C98B]">
                          <Navigation className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="font-display text-xl font-bold text-[#F1F5F9] mb-1.5">
                            Safe Route Navigator
                          </h3>
                          <p className="text-sm text-[#94A3B8] leading-relaxed">
                            Compute hazard-aware transit corridors that actively avoid reported potholes, waterlogging, and emergency obstructions.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[#35C98B] font-semibold text-xs group-hover:gap-3 transition-all">
                        <span>Plan Corridor</span>
                        <ArrowRight className="w-4 h-4" />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('rewards')}
                      className="group p-7 rounded-2xl rg-panel-interactive text-left md:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-6 cursor-pointer"
                    >
                      <div className="space-y-3 max-w-md">
                        <div className="w-12 h-12 rounded-xl bg-[#F2B84B]/12 border border-[#F2B84B]/30 flex items-center justify-center text-[#F2B84B]">
                          <Trophy className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="font-display text-xl font-bold text-[#F1F5F9] mb-1">
                            Civic Rank & Resident Passport
                          </h3>
                          <p className="text-sm text-[#94A3B8]">
                            Track your verified municipal contributions, unlocked civic merit badges, and tier progression.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-8 sm:pr-2">
                        <div>
                          <div className="font-display text-3xl font-bold text-[#F2B84B] tabular-nums">
                            {citizenSession?.points || 100}
                          </div>
                          <div className="text-xs text-[#94A3B8] mt-0.5">Civic Points</div>
                        </div>
                        <div className="w-px h-10 bg-slate-400/15" />
                        <div>
                          <div className="font-display text-3xl font-bold text-[#F1F5F9] tabular-nums">
                            {citizenSession?.resolvedCount || 0}
                          </div>
                          <div className="text-xs text-[#94A3B8] mt-0.5">Resolved</div>
                        </div>
                      </div>
                    </button>
                  </motion.div>
                )}

                {activeTab === 'report' && (
                  <motion.div
                    key="report-tab"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-6"
                  >
                    <div className="rg-panel rounded-2xl p-6 space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-400/12">
                        <div>
                          <h2 className="font-display text-xl font-bold text-[#F1F5F9] flex items-center gap-2.5">
                            <ScanLine className="w-5 h-5 text-[#35B6E8]" />
                            <span>AI Infrastructure Diagnostic</span>
                          </h2>
                          <p className="text-xs text-[#94A3B8] mt-1">
                            Capture or upload road damage, waterlogging, electrical, or sanitation hazards for real-time AI verification.
                          </p>
                        </div>

                        <label className="inline-flex items-center gap-2.5 cursor-pointer px-3.5 py-2 rounded-xl bg-[#080D16]/75 border border-slate-400/18 hover:border-[#F06464]/45 transition-colors shrink-0">
                          <input
                            type="checkbox"
                            checked={isEmergencyReport}
                            onChange={(e) => setIsEmergencyReport(e.target.checked)}
                            className="rounded accent-[#F06464] w-4 h-4 cursor-pointer"
                          />
                          <span className="text-xs font-semibold text-[#F06464] whitespace-nowrap">
                            Flag as Emergency
                          </span>
                        </label>
                      </div>

                      {/* Image / Live Camera Viewport */}
                      <div className="space-y-4">
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onDrop={handleFileDrop}
                          className={`relative aspect-video max-h-[400px] rounded-2xl border border-dashed flex flex-col items-center justify-center transition-all overflow-hidden ${
                            image || isCameraActive || isCameraStarting
                              ? 'border-[#35B6E8]/45 bg-[#080D16]'
                              : 'border-slate-400/25 bg-[#080D16]/70 hover:border-[#35B6E8]/50 cursor-pointer'
                          }`}
                        >
                          {/* Subtle AI viewfinder corner brackets */}
                          <span className="pointer-events-none absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-[#35B6E8]/45 rounded-tl-sm z-20" />
                          <span className="pointer-events-none absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-[#35B6E8]/45 rounded-tr-sm z-20" />
                          <span className="pointer-events-none absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-[#35B6E8]/45 rounded-bl-sm z-20" />
                          <span className="pointer-events-none absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-[#35B6E8]/45 rounded-br-sm z-20" />

                          {isCameraActive ? (
                            <div className="relative w-full h-full bg-black">
                              <video
                                ref={videoRef}
                                autoPlay
                                playsInline
                                muted
                                className="w-full h-full object-cover"
                              />

                              {!isVideoReady && (
                                <div className="absolute inset-0 bg-[#080D16]/85 flex flex-col items-center justify-center gap-2.5 text-[#35B6E8]">
                                  <Loader2 className="w-7 h-7 animate-spin" />
                                  <span className="text-xs font-mono text-[#94A3B8]">
                                    Initializing live camera feed...
                                  </span>
                                </div>
                              )}

                              {/* Camera HUD */}
                              <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between pointer-events-none z-20">
                                <div className="px-2.5 py-1 rounded-lg bg-[#080D16]/80 backdrop-blur-md border border-slate-400/20 flex items-center gap-2 text-[11px] font-mono text-[#F1F5F9]">
                                  <span className="w-2 h-2 rounded-full bg-[#F06464] animate-pulse" />
                                  <span>Live · {facingMode === 'environment' ? 'Rear' : 'Front'}</span>
                                </div>
                                <div className="flex items-center gap-2 pointer-events-auto">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      switchCamera();
                                    }}
                                    disabled={isCameraStarting}
                                    title="Switch Front / Rear Camera"
                                    aria-label="Switch Camera"
                                    className="p-2 rounded-lg bg-[#080D16]/80 hover:bg-[#121E2D] text-[#F1F5F9] border border-slate-400/20 backdrop-blur-md transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    <RefreshCw className={`w-4 h-4 ${isCameraStarting ? 'animate-spin' : ''}`} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      stopCamera();
                                    }}
                                    title="Close Camera"
                                    aria-label="Close Camera"
                                    className="p-2 rounded-lg bg-[#080D16]/80 hover:bg-[#F06464]/80 text-[#F1F5F9] border border-slate-400/20 backdrop-blur-md transition-colors cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* Snap button */}
                              <button
                                type="button"
                                disabled={!isVideoReady}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  capturePhoto();
                                }}
                                className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-6 py-2.5 rounded-xl bg-[#35B6E8] hover:bg-[#4CC4F2] disabled:bg-slate-700 disabled:text-slate-400 text-[#080D16] font-semibold text-xs shadow-lg flex items-center gap-2 transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                              >
                                <Camera className="w-4 h-4" />
                                <span>{isVideoReady ? 'Capture Photo' : 'Preparing Feed...'}</span>
                              </button>
                            </div>
                          ) : isCameraStarting ? (
                            <div className="text-center p-6 space-y-3">
                              <Loader2 className="w-9 h-9 text-[#35B6E8] animate-spin mx-auto" />
                              <div>
                                <p className="text-sm font-semibold text-[#F1F5F9]">
                                  Requesting Camera Access
                                </p>
                                <p className="text-xs text-[#94A3B8] mt-1">
                                  Approve the browser permission prompt to begin live capture.
                                </p>
                              </div>
                            </div>
                          ) : image ? (
                            <div className="relative w-full h-full group">
                              <img
                                src={image}
                                className="w-full h-full object-cover"
                                alt="Captured road infrastructure"
                              />

                              {/* Sophisticated AI Scanning Overlay */}
                              {isAnalyzing && (
                                <div className="absolute inset-0 bg-[#080D16]/55 backdrop-blur-[1px] z-20 flex flex-col items-center justify-center overflow-hidden">
                                  <div
                                    className="rg-scan-beam absolute inset-x-0 top-0 h-20 pointer-events-none"
                                    style={{
                                      background:
                                        'linear-gradient(180deg, rgba(53,182,232,0) 0%, rgba(53,182,232,0.28) 85%, rgba(53,182,232,0.9) 100%)'
                                    }}
                                  />
                                  <div className="px-4 py-2.5 rounded-xl bg-[#080D16]/88 border border-[#35B6E8]/40 flex items-center gap-2.5 shadow-xl">
                                    <Loader2 className="w-4 h-4 text-[#35B6E8] animate-spin" />
                                    <span className="text-xs font-medium text-[#F1F5F9]">
                                      Inspecting roadway structure with AI...
                                    </span>
                                  </div>
                                </div>
                              )}

                              {!isAnalyzing && (
                                <div className="absolute inset-0 bg-[#080D16]/65 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 z-20">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startCamera();
                                    }}
                                    className="px-4 py-2 rounded-xl bg-[#35B6E8] hover:bg-[#4CC4F2] text-[#080D16] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Camera className="w-3.5 h-3.5" />
                                    <span>Retake Photo</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setImage(null);
                                      setReportResult(null);
                                      setNoDefectMessage(null);
                                      setNoDefectConfidence(null);
                                      setAnalysisError(null);
                                    }}
                                    className="px-4 py-2 rounded-xl bg-[#F06464] hover:bg-[#f27878] text-[#080D16] text-xs font-semibold cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              onClick={() => fileInputRef.current?.click()}
                              className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-3"
                            >
                              <div className="w-12 h-12 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/30 flex items-center justify-center mx-auto text-[#35B6E8]">
                                <Upload className="w-6 h-6" />
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-[#F1F5F9]">
                                  Upload or Drag & Drop Roadway Photo
                                </p>
                                <p className="text-xs text-[#94A3B8] mt-1">
                                  Potholes, surface fractures, waterlogging, exposed cables, or waste accumulation (JPEG / PNG)
                                </p>
                              </div>
                            </div>
                          )}

                          <canvas ref={canvasRef} className="hidden" />
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleFileUpload}
                            className="hidden"
                          />
                        </div>

                        {/* Camera Error Banner */}
                        {cameraError && (
                          <div className="p-4 rounded-xl bg-[#F2B84B]/10 border border-[#F2B84B]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 text-[#F2B84B] text-xs">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span className="leading-relaxed">{cameraError}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => startCamera()}
                                className="px-3 py-1.5 rounded-lg bg-[#F2B84B]/20 hover:bg-[#F2B84B]/30 text-[#F1F5F9] text-xs font-semibold cursor-pointer"
                              >
                                Retry
                              </button>
                              <button
                                type="button"
                                onClick={() => setCameraError(null)}
                                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                                title="Dismiss"
                                aria-label="Dismiss error"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Scanner Controls */}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2.5">
                            {!isCameraActive ? (
                              <button
                                type="button"
                                disabled={isCameraStarting}
                                onClick={() => startCamera()}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#101927] border border-slate-400/18 text-[#F1F5F9] hover:border-[#35B6E8]/45 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                {isCameraStarting ? (
                                  <Loader2 className="w-4 h-4 text-[#35B6E8] animate-spin" />
                                ) : (
                                  <Camera className="w-4 h-4 text-[#35B6E8]" />
                                )}
                                <span>{isCameraStarting ? 'Starting Camera...' : 'Use Live Camera'}</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={switchCamera}
                                  disabled={isCameraStarting}
                                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#101927] border border-slate-400/18 text-[#F1F5F9] hover:border-[#35B6E8]/45 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                >
                                  <RefreshCw className="w-4 h-4 text-[#35B6E8]" />
                                  <span>Flip Camera</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={stopCamera}
                                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F06464]/10 border border-[#F06464]/30 text-[#F06464] hover:bg-[#F06464]/18 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <X className="w-4 h-4" />
                                  <span>Close Camera</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#101927] border border-slate-400/18 text-[#F1F5F9] hover:border-[#35B6E8]/45 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Upload className="w-4 h-4 text-[#35B6E8]" />
                              <span>Select File</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={!image || isAnalyzing}
                            onClick={startAnalysis}
                            className={`px-6 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-2 transition-all whitespace-nowrap ${
                              !image || isAnalyzing
                                ? 'bg-slate-800/80 text-slate-500 cursor-not-allowed border border-slate-700/60'
                                : 'bg-[#35B6E8] hover:bg-[#4CC4F2] text-[#080D16] shadow-[0_10px_26px_-10px_rgba(53,182,232,0.7)] cursor-pointer'
                            }`}
                          >
                            {isAnalyzing ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Analyzing Image...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-4 h-4" />
                                <span>Run AI Inspection & Submit</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* GPS Location Bar */}
                      <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl rg-subsurface">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MapPin className="w-4 h-4 text-[#35B6E8] shrink-0" />
                          <span className="text-xs font-mono text-[#F1F5F9] truncate tabular-nums">
                            {locationName}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#64748B] shrink-0 hidden sm:inline">
                          Geo-tagged automatically
                        </span>
                      </div>

                      {/* AI Inspection Error Banner */}
                      {analysisError && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          role="alert"
                          className="p-5 rounded-2xl bg-[#F06464]/10 border border-[#F06464]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-3">
                            <AlertCircle className="w-5 h-5 text-[#F06464] shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <h4 className="font-display font-semibold text-[#F1F5F9] text-sm">
                                {reportResult?.id === 'unsaved' ? 'Report Submission Failed' : 'AI Inspection Failed'}
                              </h4>
                              <p className="text-xs text-[#F1F5F9]/85 leading-relaxed">
                                {analysisError}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={!image || isAnalyzing}
                              onClick={startAnalysis}
                              className="px-3.5 py-2 rounded-xl bg-[#F06464]/20 hover:bg-[#F06464]/30 text-[#F1F5F9] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              Retry Inspection
                            </button>
                            <button
                              type="button"
                              onClick={() => setAnalysisError(null)}
                              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                              aria-label="Dismiss inspection error"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </motion.div>
                      )}

                      {/* Detection Result Card */}
                      {reportResult && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-6 rounded-2xl bg-[#101927]/95 border border-[#35B6E8]/35 space-y-5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-400/12">
                            <div className="flex items-start gap-3">
                              <div className="w-9 h-9 rounded-xl bg-[#35C98B]/15 border border-[#35C98B]/30 flex items-center justify-center text-[#35C98B] shrink-0 mt-0.5">
                                <CheckCircle2 className="w-5 h-5" />
                              </div>
                              <div>
                                <h3 className="font-display text-lg font-bold text-[#F1F5F9]">
                                  {reportResult.type}
                                </h3>
                                <div className="text-xs text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span className="text-[#35B6E8] font-medium">{reportResult.department}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{reportResult.zone}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">#{String(reportResult.id).slice(0, 8)}</span>
                                </div>
                              </div>
                            </div>

                            <div className="sm:text-right shrink-0">
                              <div className="text-xs text-[#94A3B8]">Estimated Repair</div>
                              <div className="font-mono text-xl font-bold text-[#F1F5F9] tabular-nums">
                                ₹{(reportResult.estimatedCost ?? 0).toLocaleString()}
                              </div>
                            </div>
                          </div>

                          <p className="text-sm text-[#94A3B8] leading-relaxed">
                            {reportResult.riskLevel}
                          </p>

                          {/* Confidence & Severity Metrics */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                            <div className="p-3.5 rounded-xl rg-subsurface space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[#94A3B8]">AI Confidence</span>
                                <span className="font-mono font-semibold text-[#35C98B] tabular-nums">
                                  {reportResult.confidence}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#35C98B]"
                                  style={{ width: `${Math.min(100, Number(reportResult.confidence) || 90)}%` }}
                                />
                              </div>
                            </div>

                            <div className="p-3.5 rounded-xl rg-subsurface flex flex-col justify-between">
                              <span className="text-xs text-[#94A3B8]">Severity</span>
                              <span
                                className={`text-sm font-semibold mt-1 ${
                                  reportResult.severity === 'Critical'
                                    ? 'text-[#F06464]'
                                    : reportResult.severity === 'High'
                                    ? 'text-[#F2B84B]'
                                    : 'text-[#35B6E8]'
                                }`}
                              >
                                {reportResult.severity}
                              </span>
                            </div>

                            <div className="p-3.5 rounded-xl rg-subsurface flex flex-col justify-between">
                              <span className="text-xs text-[#94A3B8]">Dispatch Priority</span>
                              <span
                                className={`text-sm font-semibold mt-1 ${
                                  reportResult.priority === 'Emergency'
                                    ? 'text-[#F06464]'
                                    : reportResult.priority === 'High'
                                    ? 'text-[#F2B84B]'
                                    : 'text-[#F1F5F9]'
                                }`}
                              >
                                {reportResult.priority}
                              </span>
                            </div>
                          </div>

                          {reportResult.id === 'unsaved' ? (
                            <div className="flex items-center gap-2 pt-2 border-t border-slate-400/12 text-xs text-[#F2B84B]">
                              <AlertCircle className="w-4 h-4 shrink-0" />
                              <span>Inspection completed, but report could not be saved. Please retry.</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 pt-2 border-t border-slate-400/12 text-xs text-[#35C98B]">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Logged to Municipal Command Center & dispatched via Telegram Alert System.</span>
                            </div>
                          )}
                        </motion.div>
                      )}

                      {/* Clear Roadway Notice */}
                      {noDefectMessage && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-5 rounded-2xl bg-[#35C98B]/8 border border-[#35C98B]/30 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2 className="w-5 h-5 text-[#35C98B] shrink-0" />
                              <div>
                                <h4 className="font-display font-semibold text-[#F1F5F9] text-sm">
                                  Clear Roadway — No Issue Detected
                                </h4>
                                <p className="text-xs text-[#35C98B]">
                                  Inspection complete · Municipal Authority not notified
                                </p>
                              </div>
                            </div>
                            {noDefectConfidence !== null && (
                              <span className="font-mono text-xs font-semibold text-[#35C98B] tabular-nums shrink-0">
                                {noDefectConfidence}% confidence
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#94A3B8] leading-relaxed">{noDefectMessage}</p>
                        </motion.div>
                      )}
                    </div>
                  </motion.div>
                )}

                {activeTab === 'route' && (
                  <motion.div
                    key="route-tab"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-6"
                  >
                    <div className="rg-panel rounded-2xl p-6 space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-400/12">
                        <div>
                          <h2 className="font-display text-xl font-bold text-[#F1F5F9] flex items-center gap-2">
                            <Navigation className="w-5 h-5 text-[#35B6E8]" />
                            <span>Safe Route Navigator</span>
                          </h2>
                          <p className="text-xs text-[#94A3B8] mt-1">
                            Dynamic corridor routing that steers around verified roadway hazards.
                          </p>
                        </div>
                        <span className="text-xs font-medium text-[#35C98B]">
                          Live Hazard Avoidance Active
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={source}
                          onChange={(e) => setSource(e.target.value)}
                          placeholder="Current Location"
                          aria-label="Starting location"
                          className="w-full px-4 py-2.5 rounded-xl rg-input text-sm"
                        />
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={destination}
                            onChange={(e) => setDestination(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && destination.trim() && !isCalculatingRoute) {
                                e.preventDefault();
                                calculateSafeRoute();
                              }
                            }}
                            placeholder="Destination (e.g. Indiranagar)"
                            aria-label="Destination"
                            className="w-full px-4 py-2.5 rounded-xl rg-input text-sm"
                          />
                          <button
                            type="button"
                            onClick={calculateSafeRoute}
                            disabled={!destination.trim() || isCalculatingRoute}
                            className="px-5 py-2.5 rounded-xl bg-[#35B6E8] hover:bg-[#4CC4F2] text-[#080D16] text-xs font-semibold shrink-0 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            {isCalculatingRoute ? 'Calculating...' : 'Calculate'}
                          </button>
                        </div>
                      </div>

                      {/* Quick Destinations */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-[#94A3B8]">Quick destinations:</span>
                        {['Indiranagar 100ft Rd', 'Koramangala 5th Block', 'MG Road Metro', 'Whitefield ITPL'].map(
                          (preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setDestination(preset);
                                setRouteDestCoord(calculateSafeRouteDestination(location, preset));
                                setShowActiveRoute(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#101927] hover:bg-[#16263A] text-xs text-[#94A3B8] hover:text-[#F1F5F9] border border-slate-400/15 transition-colors cursor-pointer"
                            >
                              {preset}
                            </button>
                          )
                        )}
                      </div>

                      <div className="h-[430px] rounded-xl overflow-hidden">
                        <MapComponent
                          center={location}
                          reports={history}
                          height="100%"
                          showRoute={showActiveRoute}
                          destinationName={destination || 'Selected Destination'}
                          destinationCoord={routeDestCoord}
                        />
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'rewards' && (
                  <motion.div
                    key="rewards-tab"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-6"
                  >
                    {/* Digital Citizen Passport */}
                    <div className="rg-panel rounded-2xl p-6 sm:p-7 space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-400/12">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#35B6E8]/12 border border-[#35B6E8]/30 flex items-center justify-center text-[#35B6E8]">
                            <Shield className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-xs font-mono text-[#35B6E8]">Municipal Civil Identity</div>
                            <h2 className="font-display text-lg font-bold text-[#F1F5F9]">
                              RoadGuard AI Resident Passport
                            </h2>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#35C98B]">
                          <BadgeCheck className="w-4 h-4" />
                          <span>Verified Resident</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
                        <div className="flex flex-col items-center sm:items-start gap-2.5">
                          <img
                            src={
                              citizenSession?.avatarUrl ||
                              'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80'
                            }
                            referrerPolicy="no-referrer"
                            alt="Citizen Passport"
                            className="w-24 h-24 rounded-2xl border border-[#35B6E8]/40 object-cover"
                          />
                          <div className="text-xs font-semibold text-[#35B6E8]">
                            {citizenSession?.rank || 'Civic Scout'}
                          </div>
                        </div>

                        <div className="sm:col-span-2 grid grid-cols-2 gap-3">
                          <div className="p-3.5 rounded-xl rg-subsurface">
                            <span className="text-[11px] text-[#94A3B8] block">Full Name</span>
                            <span className="font-semibold text-[#F1F5F9] text-sm mt-0.5 block truncate">
                              {citizenSession?.name || 'Citizen'}
                            </span>
                          </div>
                          <div className="p-3.5 rounded-xl rg-subsurface">
                            <span className="text-[11px] text-[#94A3B8] block">Citizen Handle</span>
                            <span className="font-mono font-semibold text-[#35B6E8] text-sm mt-0.5 block truncate">
                              @{citizenSession?.id || 'citizen'}
                            </span>
                          </div>
                          <div className="p-3.5 rounded-xl rg-subsurface">
                            <span className="text-[11px] text-[#94A3B8] block">Assigned Zone</span>
                            <span className="font-semibold text-[#F1F5F9] text-sm mt-0.5 block">
                              {citizenSession?.zone || 'Central Zone'}
                            </span>
                          </div>
                          <div className="p-3.5 rounded-xl rg-subsurface">
                            <span className="text-[11px] text-[#94A3B8] block">Civic Points</span>
                            <span className="font-mono font-bold text-[#F2B84B] text-sm mt-0.5 block tabular-nums">
                              {citizenSession?.points || 100} PTS
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Rank Progress Bar */}
                      <div className="pt-4 border-t border-slate-400/12 space-y-2">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#94A3B8]">Next Rank Progression ({citizenProgress.rank})</span>
                          <span className="font-mono font-semibold text-[#35B6E8] tabular-nums">
                            {citizenSession?.points ?? 100} / {citizenProgress.nextThreshold} PTS
                          </span>
                        </div>
                        <div className="w-full h-2 bg-[#080D16] rounded-full overflow-hidden border border-slate-400/15">
                          <div
                            className="h-full bg-gradient-to-r from-[#168CBA] to-[#35B6E8] transition-all duration-500"
                            style={{ width: `${citizenProgress.progressPercent}%` }}
                          />
                        </div>
                        <p className="text-xs text-[#64748B]">
                          Earn +25 points for each verified hazard report and +50 points when municipal teams resolve it.
                        </p>
                      </div>
                    </div>

                    {/* Civic Badges Ledger */}
                    <div className="rg-panel rounded-2xl p-6 space-y-5">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-400/12">
                        <div>
                          <h3 className="font-display text-lg font-bold text-[#F1F5F9] flex items-center gap-2">
                            <Trophy className="w-5 h-5 text-[#F2B84B]" />
                            <span>Civic Merit Badges</span>
                          </h3>
                          <p className="text-xs text-[#94A3B8] mt-0.5">
                            Recognition milestones for active infrastructure reporting
                          </p>
                        </div>
                        <span className="text-xs font-mono text-[#35B6E8] tabular-nums">
                          {citizenProgress.unlockedCount} / {citizenProgress.badges.length} unlocked
                        </span>
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        {citizenProgress.badges.map((b) => {
                          const BadgeIcon =
                            b.id === 'pioneer'
                              ? Shield
                              : b.id === 'spotter'
                              ? Camera
                              : b.id === 'guardian'
                              ? Award
                              : Trophy;
                          return (
                            <div
                              key={b.id}
                              className={`p-4 rounded-xl border transition-all ${
                                b.active
                                  ? 'bg-[#F2B84B]/8 border-[#F2B84B]/30 text-[#F1F5F9]'
                                  : 'bg-[#080D16]/60 border-slate-400/12 text-[#64748B]'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-3">
                                <BadgeIcon className={`w-5 h-5 ${b.active ? 'text-[#F2B84B]' : 'text-slate-600'}`} />
                                {b.active && (
                                  <span className="text-[10px] font-mono font-semibold text-[#F2B84B]">
                                    Unlocked
                                  </span>
                                )}
                              </div>
                              <div className="font-display font-semibold text-xs">{b.title}</div>
                              <div className="text-[11px] text-[#94A3B8] mt-1 leading-snug">{b.desc}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Column: Live City Incidents Sidebar */}
            <div className="w-full lg:w-1/3">
              <div className="rg-panel rounded-2xl p-5 sticky top-20 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-400/12">
                  <h2 className="font-display text-sm font-semibold text-[#F1F5F9] flex items-center gap-2">
                    <History className="w-4 h-4 text-[#35B6E8]" />
                    <span>City Incidents</span>
                  </h2>
                  <div className="flex p-0.5 rounded-lg bg-[#080D16]/80 border border-slate-400/15 text-xs">
                    <button
                      type="button"
                      onClick={() => setHistoryFilter('all')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                        historyFilter === 'all'
                          ? 'bg-[#35B6E8] text-[#080D16]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      All ({history.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryFilter('mine')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                        historyFilter === 'mine'
                          ? 'bg-[#35B6E8] text-[#080D16]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Mine ({myReportsCount})
                    </button>
                  </div>
                </div>

                <div className="space-y-3 max-h-[68vh] overflow-y-auto pr-1">
                  {displayedReports.length === 0 ? (
                    <div className="text-center py-10 space-y-3">
                      <ImageIcon className="w-9 h-9 mx-auto text-slate-700" />
                      <p className="text-xs text-[#94A3B8]">
                        {historyFilter === 'mine'
                          ? 'You have not submitted any reports yet.'
                          : 'No active incidents recorded.'}
                      </p>
                      {historyFilter === 'mine' && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('report')}
                          className="px-3.5 py-2 rounded-lg bg-[#35B6E8]/15 border border-[#35B6E8]/30 text-[#35B6E8] text-xs font-semibold hover:bg-[#35B6E8]/25 transition-colors cursor-pointer"
                        >
                          Submit First Report (+25 PTS)
                        </button>
                      )}
                    </div>
                  ) : (
                    displayedReports.map((report) => (
                      <div
                        key={report.id}
                        className="p-4 rounded-xl rg-subsurface hover:border-[#35B6E8]/30 transition-colors space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                            #{String(report.id).slice(0, 8)}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              report.status === ReportStatus.RESOLVED
                                ? 'text-[#35C98B]'
                                : report.status === ReportStatus.IN_PROGRESS
                                ? 'text-[#35B6E8]'
                                : 'text-[#F2B84B]'
                            }`}
                          >
                            {report.status}
                          </span>
                        </div>

                        <div className="font-semibold text-sm text-[#F1F5F9] flex items-center justify-between gap-2">
                          <span className="truncate">{report.type}</span>
                          {report.priority === Priority.EMERGENCY && (
                            <span className="text-[11px] font-semibold text-[#F06464] shrink-0">
                              Emergency
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-[#94A3B8] flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#35B6E8] shrink-0" />
                          <span className="truncate">{report.locationName || 'City Location'}</span>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-400/10 text-[11px] font-mono text-[#64748B] tabular-nums">
                          <span>{new Date(report.timestamp).toLocaleDateString()}</span>
                          <span className="text-[#35B6E8] font-semibold">
                            ₹{(report.estimatedCost || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
