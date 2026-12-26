import { useState, useEffect, useMemo, FormEvent } from 'react';
import {
  Shield, LayoutDashboard, BarChart3, Map as MapIcon, CheckCircle2,
  Clock, AlertTriangle, RefreshCw, Smartphone,
  MapPin, Send, KeyRound, LogOut, Check,
  Eye, EyeOff, Lock, User, AlertCircle, ExternalLink, ChevronDown, ChevronUp,
  CheckCircle, Trash2, Loader2
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import MapComponent from '../MapComponent';
import { reportService } from '../../services/reportService';
import { Report, ReportStatus, Severity, Priority } from '../../types';
import { logout as fbLogout } from '../../lib/firebase';
import { portalAuth, AdminAuthData } from '../../services/portalAuth';
import { filterAndSortReports } from '../../utils/civicLogic';
import axios from 'axios';

const DEFAULT_MAP_CENTER = { lat: 12.9716, lng: 77.5946 };

export default function AuthorityPortal() {
  const [reports, setReports] = useState<Report[]>([]);
  const [filter, setFilter] = useState<ReportStatus | 'All'>('All');
  const [sortBy, setSortBy] = useState<'newest' | 'severity'>('newest');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [adminSession, setAdminSession] = useState<AdminAuthData | null>(portalAuth.getAdmin());
  const [activeTab, setActiveTab] = useState<'dashboard' | 'telegram'>('dashboard');

  // Login form state
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Telegram states
  const [tgStatus, setTgStatus] = useState<{
    isConfigured: boolean;
    activeChatId: string | null;
    chatTitle?: string;
    activeChatTitle?: string;
    hasToken?: boolean;
    botTokenMasked?: string;
    botInfo?: { username: string; first_name: string };
    botError?: string;
    deliveryLogs?: any[];
  }>({
    isConfigured: false,
    activeChatId: null
  });
  const [showTgLogs, setShowTgLogs] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [customToken, setCustomToken] = useState('');
  const [manualChatId, setManualChatId] = useState('');
  const [manualChatTitle, setManualChatTitle] = useState('');
  const [isSettingChat, setIsSettingChat] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [isUpdatingToken, setIsUpdatingToken] = useState(false);
  const [tokenNotice, setTokenNotice] = useState('');

  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    resolved: 0,
    inProgress: 0,
    critical: 0
  });

  const totalRepairCost = reports.reduce((sum, r) => sum + (r.estimatedCost || 0), 0);
  const averageConfidence =
    reports.length > 0
      ? reports.reduce((sum, r) => sum + (r.confidence || 0), 0) / reports.length
      : 0;

  // Derived real analytics charts from live reports
  const departmentChartData = useMemo(() => {
    const counts = new Map<string, number>();
    reports.forEach((r) => {
      const dept = (r.department || 'Roads & Infrastructure').split('&')[0].trim();
      counts.set(dept, (counts.get(dept) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [reports]);

  const statusChartData = useMemo(() => {
    const data = [
      { name: 'Pending', value: stats.pending, color: '#F2B84B' },
      {
        name: 'Verified',
        value: reports.filter((r) => r.status === ReportStatus.VERIFIED).length,
        color: '#35B6E8'
      },
      { name: 'In Progress', value: stats.inProgress, color: '#168CBA' },
      { name: 'Resolved', value: stats.resolved, color: '#35C98B' }
    ].filter((d) => d.value > 0);
    return data.length > 0 ? data : [{ name: 'No Data', value: 1, color: '#334155' }];
  }, [reports, stats]);

  useEffect(() => {
    const handleAuthChange = () => {
      setAdminSession(portalAuth.getAdmin());
    };
    window.addEventListener('roadguard_auth_change', handleAuthChange);
    return () => window.removeEventListener('roadguard_auth_change', handleAuthChange);
  }, []);

  const handleAdminLogin = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const res = await portalAuth.loginAdmin(loginId, loginPassword);
      if (res.success && res.data) {
        setAdminSession(res.data);
        checkTelegramStatus();
      } else {
        setLoginError(res.error || 'Authentication failed. Please verify Admin ID & Password.');
      }
    } catch (err: any) {
      setLoginError(err?.message || 'Unable to verify credentials. Please try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogout = () => {
    portalAuth.logoutAdmin();
    setAdminSession(null);
    setLoginId('');
    setLoginPassword('');
    setLoginError('');
    setActionError(null);
    fbLogout();
  };

  const checkTelegramStatus = async () => {
    try {
      const res = await axios.get('/api/telegram/status');
      setTgStatus(res.data);
      if (res.data.activeChatId && !manualChatId) {
        setManualChatId(res.data.activeChatId);
      }
      if ((res.data.chatTitle || res.data.activeChatTitle) && !manualChatTitle) {
        setManualChatTitle(res.data.chatTitle || res.data.activeChatTitle);
      }
    } catch {
      console.warn('Failed to check TG status');
    }
  };

  const handleUpdateToken = async () => {
    if (!customToken.trim()) return;
    setIsUpdatingToken(true);
    setTokenNotice('');
    try {
      const res = await axios.post('/api/telegram/update-token', { token: customToken.trim() });
      setTokenNotice(res.data.message || 'Bot token updated');
      setCustomToken('');
      checkTelegramStatus();
    } catch (e: any) {
      setTokenNotice(e.response?.data?.error || e.message);
    } finally {
      setIsUpdatingToken(false);
    }
  };

  const handleSetChat = async () => {
    if (!manualChatId.trim()) return;
    setIsSettingChat(true);
    setTokenNotice('');
    try {
      const res = await axios.post('/api/telegram/set-chat', {
        chatId: manualChatId.trim(),
        chatTitle: manualChatTitle.trim() || 'Command Center'
      });
      if (res.data.success) {
        setTokenNotice(res.data.message || 'Telegram chat linked successfully.');
        checkTelegramStatus();
      } else {
        setTokenNotice(res.data.error || 'Failed to save chat.');
      }
    } catch (e: any) {
      setTokenNotice('Error: ' + (e.response?.data?.error || e.message));
    } finally {
      setIsSettingChat(false);
    }
  };

  const syncTelegram = async () => {
    setIsSyncing(true);
    setTokenNotice('');
    try {
      const res = await axios.get('/api/telegram/setup');
      if (res.data.success) {
        setTgStatus((prev) => ({
          ...prev,
          isConfigured: true,
          activeChatId: res.data.chatId,
          chatTitle: res.data.chatTitle
        }));
        setManualChatId(res.data.chatId);
        setManualChatTitle(res.data.chatTitle || '');
        setTokenNotice(res.data.message || 'Telegram group synced successfully.');
      } else {
        setTokenNotice(res.data.message || 'No recent Telegram chat updates found.');
      }
    } catch {
      setTokenNotice('Notice: Send /start to @roadguardmessenger_bot or add it to your group first.');
    } finally {
      setIsSyncing(false);
      checkTelegramStatus();
    }
  };

  const handleSendTestAlert = async () => {
    setIsSendingTest(true);
    setTokenNotice('');
    try {
      const res = await axios.post('/api/telegram/test');
      if (res.data.success) {
        setTokenNotice('Test alert dispatched to Telegram chat successfully.');
      } else {
        setTokenNotice(res.data.message || 'Telegram test trigger failed.');
      }
    } catch (e: any) {
      setTokenNotice('Error: ' + (e.response?.data?.error || e.message));
    } finally {
      setIsSendingTest(false);
      checkTelegramStatus();
    }
  };

  const updateStats = (data: Report[]) => {
    setReports(data);
    setStats({
      total: data.length,
      pending: data.filter((r) => r.status === ReportStatus.PENDING).length,
      resolved: data.filter((r) => r.status === ReportStatus.RESOLVED).length,
      inProgress: data.filter((r) => r.status === ReportStatus.IN_PROGRESS).length,
      critical: data.filter((r) => r.priority === Priority.EMERGENCY || r.severity === Severity.CRITICAL).length
    });

    setSelectedReport((prev) => {
      if (!prev && data.length > 0) return data[0];
      if (prev) {
        const found = data.find((r) => r.id === prev.id);
        return found || (data.length > 0 ? data[0] : null);
      }
      return null;
    });
  };

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const latest = await reportService.getReports();
      updateStats(latest);
    } catch (e) {
      console.warn('Manual refresh notice:', e);
    } finally {
      setTimeout(() => setIsRefreshing(false), 450);
    }
  };

  useEffect(() => {
    checkTelegramStatus();
    const unsubscribe = reportService.subscribeToReports((data) => {
      updateStats(data);
    });
    return () => unsubscribe?.();
  }, []);

  const handleStatusChange = async (id: string, newStatus: ReportStatus) => {
    setActionError(null);
    const reportToUpdate = reports.find((r) => r.id === id);
    try {
      await reportService.updateReportStatus(id, newStatus, reportToUpdate?.userId);
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r)));
      if (selectedReport?.id === id) {
        setSelectedReport((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
    } catch (err: any) {
      setActionError(err?.response?.data?.error || err?.message || 'Failed to update report status.');
    }
  };

  const handleDeleteReport = async (id: string) => {
    if (!id) return;
    setActionError(null);
    try {
      await reportService.deleteReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
      if (selectedReport?.id === id) {
        setSelectedReport(null);
      }
    } catch (err: any) {
      setActionError(err?.response?.data?.error || err?.message || 'Failed to delete report.');
    }
  };

  const filteredReports = useMemo(
    () => filterAndSortReports(reports, filter, sortBy),
    [reports, filter, sortBy]
  );

  const isAuthorityAuthenticated = Boolean(adminSession);

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-[1640px] mx-auto space-y-6 min-h-[calc(100vh-4rem)] text-[#F1F5F9]">
      {!isAuthorityAuthenticated ? (
        <div className="min-h-[75vh] flex items-center justify-center py-4">
          <div className="w-full max-w-md p-7 sm:p-8 rounded-2xl rg-panel space-y-6">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-xl bg-[#F2B84B]/12 border border-[#F2B84B]/30 flex items-center justify-center mx-auto text-[#F2B84B]">
                <Shield className="w-6 h-6" />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#F1F5F9] tracking-tight">
                Municipal Authority Portal
              </h2>
              <p className="text-sm text-[#94A3B8]">
                Authenticate with your Commissioner credentials to manage city incidents.
              </p>
            </div>

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label htmlFor="authority-login-id" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Authority Admin ID
                </label>
                <input
                  id="authority-login-id"
                  type="text"
                  value={loginId}
                  onChange={(e) => {
                    setLoginId(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="Enter Admin ID (e.g. Junaid)"
                  required
                  autoFocus
                  autoComplete="username"
                  className="w-full px-4 py-3 rounded-xl rg-input text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="authority-login-password" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="authority-login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter Password"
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
                <div role="alert" className="p-3.5 rounded-xl bg-[#F06464]/10 border border-[#F06464]/30 text-[#F06464] text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full py-3.5 rounded-xl bg-[#F2B84B] hover:bg-[#f5c76d] disabled:opacity-60 text-[#080D16] font-semibold text-sm transition-all shadow-[0_12px_28px_-12px_rgba(242,184,75,0.6)] flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Credentials...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Authenticate as Commissioner</span>
                  </>
                )}
              </button>
            </form>

            <div className="pt-4 border-t border-slate-400/12">
              <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8] rg-subsurface px-3.5 py-2.5 rounded-xl">
                <div className="font-mono text-[11px] truncate">
                  ID: <strong className="text-[#F2B84B]">Junaid</strong> · Pass:{' '}
                  <strong className="text-[#F2B84B]">Junaid6969</strong>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLoginId('Junaid');
                    setLoginPassword('Junaid6969');
                    setLoginError('');
                  }}
                  className="text-[#F2B84B] hover:text-[#f6cb77] font-semibold whitespace-nowrap cursor-pointer"
                >
                  Quick Fill
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Command Header */}
          <div className="rg-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#F2B84B]/12 border border-[#F2B84B]/30 flex items-center justify-center text-[#F2B84B] shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F1F5F9]">
                  Command Intelligence Dashboard
                </h1>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  {adminSession?.name || 'Commissioner Junaid'} · {adminSession?.title || 'Chief Municipal Officer'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <div className="flex items-center p-1 bg-[#080D16]/75 border border-slate-400/15 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === 'dashboard'
                      ? 'bg-[#35B6E8] text-[#080D16] shadow-sm'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>Incidents & Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('telegram')}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === 'telegram'
                      ? 'bg-[#35B6E8] text-[#080D16] shadow-sm'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Telegram Dispatch</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      tgStatus.isConfigured ? 'bg-[#35C98B]' : 'bg-[#F2B84B]'
                    }`}
                  />
                </button>
              </div>

              {activeTab === 'telegram' && (
                <button
                  type="button"
                  onClick={handleSendTestAlert}
                  disabled={isSendingTest}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#F2B84B]/35 bg-[#F2B84B]/12 hover:bg-[#F2B84B]/20 text-xs font-semibold text-[#F2B84B] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSendingTest ? 'Sending Test...' : 'Send Test Alert'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleAdminLogout}
                title="Sign Out"
                aria-label="Sign Out"
                className="p-2.5 rounded-xl bg-[#080D16]/75 border border-slate-400/15 text-[#94A3B8] hover:text-[#F06464] hover:border-[#F06464]/35 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Tab 1: Telegram Bot Configuration */}
          {activeTab === 'telegram' && (
            <div className="rg-panel rounded-2xl p-6 space-y-6">
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 pb-5 border-b border-slate-400/12">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Smartphone className="w-5 h-5 text-[#35B6E8]" />
                    <h2 className="font-display text-lg font-bold text-[#F1F5F9]">
                      Telegram Alert Dispatch Settings
                    </h2>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      className={`text-xs font-semibold flex items-center gap-1.5 ${
                        tgStatus.isConfigured ? 'text-[#35C98B]' : 'text-[#F2B84B]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          tgStatus.isConfigured ? 'bg-[#35C98B] animate-pulse' : 'bg-[#F2B84B]'
                        }`}
                      />
                      {tgStatus.isConfigured ? 'Connected & Broadcasting' : 'Chat ID Required'}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8]">
                    Link municipal Telegram groups and manage automated emergency photo alerts.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSendTestAlert}
                    disabled={isSendingTest}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#F2B84B]/35 bg-[#F2B84B]/12 hover:bg-[#F2B84B]/20 text-xs font-semibold text-[#F2B84B] transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSendingTest ? 'Testing...' : 'Test Dispatch'}</span>
                  </button>

                  <a
                    href={`https://t.me/${tgStatus.botInfo?.username || 'roadguardmessenger_bot'}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/30 text-[#35B6E8] hover:bg-[#35B6E8]/20 text-xs font-mono transition-colors"
                  >
                    <span>@{tgStatus.botInfo?.username || 'roadguardmessenger_bot'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>

                  <button
                    type="button"
                    onClick={() => setShowTgLogs(!showTgLogs)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#101927] border border-slate-400/18 hover:border-slate-400/35 text-xs text-[#F1F5F9] transition-colors cursor-pointer"
                  >
                    <span>Delivery Logs</span>
                    {showTgLogs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Status Overview Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl rg-subsurface space-y-1">
                  <span className="text-xs text-[#94A3B8] block">Linked Authority Chat</span>
                  <div className="text-sm font-semibold text-[#F1F5F9] truncate">
                    {tgStatus.chatTitle ||
                      tgStatus.activeChatTitle ||
                      (tgStatus.activeChatId ? `Chat ${tgStatus.activeChatId}` : 'Not linked yet')}
                  </div>
                  {tgStatus.activeChatId && (
                    <span className="text-xs font-mono text-[#35B6E8] block tabular-nums">
                      ID: {tgStatus.activeChatId}
                    </span>
                  )}
                </div>

                <div className="p-4 rounded-xl rg-subsurface space-y-1">
                  <span className="text-xs text-[#94A3B8] block">Telegram Bot Status</span>
                  <div className="text-sm font-semibold text-[#F1F5F9] truncate">
                    {tgStatus.botInfo
                      ? `${tgStatus.botInfo.first_name} (@${tgStatus.botInfo.username})`
                      : tgStatus.botError
                      ? 'Bot Connection Issue'
                      : tgStatus.hasToken
                      ? 'Token Configured'
                      : 'Not Configured'}
                  </div>
                  {tgStatus.botError ? (
                    <span className="text-xs text-[#F06464] block truncate" title={tgStatus.botError}>
                      {tgStatus.botError}
                    </span>
                  ) : tgStatus.botInfo ? (
                    <span className="text-xs text-[#35C98B] block">Verified & Ready</span>
                  ) : (
                    <span className="text-xs text-[#F2B84B] block">
                      {tgStatus.hasToken ? 'Awaiting bot verification' : 'Add TELEGRAM_BOT_TOKEN'}
                    </span>
                  )}
                </div>

                <div className="p-4 rounded-xl rg-subsurface space-y-1">
                  <span className="text-xs text-[#94A3B8] block">Incident Delivery Mode</span>
                  <div className="text-sm font-semibold text-[#F1F5F9]">Instant Photo Push</div>
                  <span className="text-xs text-[#94A3B8] block">
                    Includes snapshot, coordinates & map link
                  </span>
                </div>
              </div>

              {/* Linking Setup Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="p-5 rounded-xl rg-subsurface space-y-4">
                  <div className="text-sm font-semibold text-[#F1F5F9]">
                    01. Auto-Detect from Recent Activity
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Open Telegram and send <code className="px-1.5 py-0.5 rounded bg-[#121E2D] text-[#F2B84B] font-mono">/start</code> to{' '}
                    <a
                      href="https://t.me/roadguardmessenger_bot"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#35B6E8] underline underline-offset-2 font-mono"
                    >
                      @roadguardmessenger_bot
                    </a>{' '}
                    (or add the bot to your municipal group and post a message), then click below.
                  </p>
                  <button
                    type="button"
                    onClick={syncTelegram}
                    disabled={isSyncing}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#35B6E8]/15 hover:bg-[#35B6E8]/25 border border-[#35B6E8]/35 text-[#35B6E8] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Scanning recent updates...' : 'Auto-Sync Active Chat / Group'}</span>
                  </button>
                </div>

                <div className="p-5 rounded-xl rg-subsurface space-y-4">
                  <div className="text-sm font-semibold text-[#F1F5F9]">
                    02. Direct Chat / Channel ID Link
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Enter a Telegram User ID or Group Chat ID directly to connect immediately:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualChatId}
                      onChange={(e) => setManualChatId(e.target.value)}
                      placeholder="Numeric Chat ID (e.g. -100123456)"
                      aria-label="Telegram Chat ID"
                      className="flex-1 px-3.5 py-2.5 rounded-xl rg-input text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleSetChat}
                      disabled={isSettingChat || !manualChatId.trim()}
                      className="px-5 py-2.5 rounded-xl bg-[#F2B84B] hover:bg-[#f5c76d] text-[#080D16] font-semibold text-xs transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {isSettingChat ? 'Saving...' : 'Link Chat'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Tip: Message @userinfobot on Telegram to find your numeric Chat ID.
                  </p>
                </div>
              </div>

              {/* Advanced Token */}
              <div className="p-4 rounded-xl rg-subsurface flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                <div className="text-xs text-[#94A3B8] flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#64748B]" />
                  <span>
                    Bot Token Configuration (Advanced)
                    {tgStatus.botTokenMasked && (
                      <span className="ml-2 font-mono text-[#35C98B]">· {tgStatus.botTokenMasked}</span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 w-full md:w-auto">
                  <input
                    type="password"
                    autoComplete="off"
                    value={customToken}
                    onChange={(e) => setCustomToken(e.target.value)}
                    placeholder={
                      tgStatus.hasToken
                        ? 'Paste new bot token to replace'
                        : 'Paste Telegram Bot Token'
                    }
                    aria-label="Telegram Bot Token"
                    className="px-3.5 py-2 rounded-xl rg-input text-xs font-mono w-full md:w-80"
                  />
                  <button
                    type="button"
                    onClick={handleUpdateToken}
                    disabled={isUpdatingToken || !customToken.trim()}
                    className="px-4 py-2 rounded-xl bg-[#121E2D] hover:bg-[#192B40] disabled:opacity-50 border border-slate-400/20 text-xs font-semibold shrink-0 transition-colors cursor-pointer text-[#F1F5F9]"
                  >
                    {isUpdatingToken ? 'Updating...' : 'Update Token'}
                  </button>
                </div>
              </div>

              {tokenNotice && (
                <div className="p-3.5 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/30 text-xs text-[#F1F5F9] flex items-center justify-between gap-4">
                  <span>{tokenNotice}</span>
                  <button
                    type="button"
                    onClick={() => setTokenNotice('')}
                    className="text-[#94A3B8] hover:text-[#F1F5F9] text-xs cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {showTgLogs && tgStatus.deliveryLogs && (
                <div className="p-4 rounded-xl rg-subsurface space-y-3 text-xs">
                  <div className="flex items-center justify-between text-[#94A3B8]">
                    <span className="font-semibold text-[#F1F5F9]">Recent Dispatch Logs</span>
                    <span className="font-mono tabular-nums">{tgStatus.deliveryLogs.length} events</span>
                  </div>
                  {tgStatus.deliveryLogs.length === 0 ? (
                    <div className="text-[#64748B] py-2">
                      No dispatches logged yet. Click &ldquo;Test Dispatch&rdquo; above.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-400/10 max-h-60 overflow-y-auto">
                      {tgStatus.deliveryLogs.slice(0, 10).map((log: any, idx: number) => {
                        const ok = log.status === 'Success' || log.success;
                        return (
                          <div key={idx} className="py-2.5 flex items-center justify-between gap-3 font-mono text-[11px]">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className={ok ? 'text-[#35C98B] font-semibold' : 'text-[#F06464] font-semibold'}>
                                {ok ? 'Delivered' : log.status || 'Notice'}
                              </span>
                              <span className="text-[#94A3B8] truncate">
                                {log.reportId ? `#${String(log.reportId).slice(0, 10)}` : log.type || 'Alert'}
                              </span>
                            </div>
                            <span className="text-[#64748B] shrink-0 tabular-nums">
                              {new Date(log.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Main Incidents, Analytics & Map Dashboard */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {actionError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#F06464]/10 border border-[#F06464]/35 text-[#F06464] text-xs flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{actionError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionError(null)}
                    className="text-[#F1F5F9] hover:text-[#F06464] font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* 6-KPI Telemetry Strip */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Active Incidents', value: stats.total, icon: LayoutDashboard, color: 'text-[#F1F5F9]' },
                  { label: 'Pending Review', value: stats.pending, icon: Clock, color: 'text-[#F2B84B]' },
                  { label: 'Emergency Alerts', value: stats.critical, icon: AlertTriangle, color: 'text-[#F06464]' },
                  {
                    label: 'Est. Repair Budget',
                    value: `₹${(totalRepairCost / 1000).toFixed(0)}K`,
                    icon: BarChart3,
                    color: 'text-[#35C98B]'
                  },
                  {
                    label: 'Avg. AI Confidence',
                    value: `${averageConfidence.toFixed(0)}%`,
                    icon: Shield,
                    color: 'text-[#35B6E8]'
                  },
                  {
                    label: 'Resolution Rate',
                    value: `${stats.total > 0 ? ((stats.resolved / stats.total) * 100).toFixed(0) : 0}%`,
                    icon: CheckCircle2,
                    color: 'text-[#35C98B]'
                  }
                ].map((stat, i) => (
                  <div key={i} className="rg-panel-interactive rounded-2xl p-4 sm:p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#94A3B8]">{stat.label}</span>
                      <stat.icon className={`w-4 h-4 ${stat.color} shrink-0`} />
                    </div>
                    <div className={`font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${stat.color}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
                {/* Left 3 Columns: Map, Analytics & Registry Table */}
                <div className="xl:col-span-3 space-y-6">
                  {/* Geospatial Map */}
                  <div className="rg-panel rounded-2xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#F1F5F9] flex items-center gap-2">
                          <MapIcon className="w-4 h-4 text-[#35B6E8]" />
                          <span>Infrastructure Incident Map</span>
                        </h2>
                        <p className="text-xs text-[#94A3B8] mt-0.5">
                          Live geospatial hazard coordinates and severity zones
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#F06464]" />
                          Emergency
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#F2B84B]" />
                          High
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#35B6E8]" />
                          Standard
                        </span>
                      </div>
                    </div>
                    <MapComponent center={DEFAULT_MAP_CENTER} reports={reports} height="420px" />
                  </div>

                  {/* Real-Time Data Analytics Row (Recharts) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="rg-panel rounded-2xl p-5 space-y-3">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                          Incidents by Department
                        </h3>
                        <p className="text-xs text-[#94A3B8]">Live workload distribution across municipal bureaus</p>
                      </div>
                      <div className="h-[190px] w-full min-w-0">
                        <ResponsiveContainer width="100%" height={190} minWidth={0}>
                          <BarChart data={departmentChartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                            <XAxis
                              dataKey="name"
                              tick={{ fill: '#94A3B8', fontSize: 11 }}
                              axisLine={{ stroke: 'rgba(148,163,184,0.16)' }}
                              tickLine={false}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fill: '#94A3B8', fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              cursor={{ fill: 'rgba(53, 182, 232, 0.08)' }}
                              contentStyle={{
                                backgroundColor: '#101927',
                                border: '1px solid rgba(148,163,184,0.2)',
                                borderRadius: '10px',
                                fontSize: '12px',
                                color: '#F1F5F9'
                              }}
                            />
                            <Bar dataKey="count" fill="#35B6E8" radius={[6, 6, 0, 0]} maxBarSize={36} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rg-panel rounded-2xl p-5 space-y-3">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                          Resolution Pipeline Breakdown
                        </h3>
                        <p className="text-xs text-[#94A3B8]">Current triage status across all logged reports</p>
                      </div>
                      <div className="h-[190px] w-full flex items-center justify-between gap-4">
                        <div className="w-1/2 h-[190px] min-w-0">
                          <ResponsiveContainer width="100%" height={190} minWidth={0}>
                            <PieChart>
                              <Pie
                                data={statusChartData}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={44}
                                outerRadius={70}
                                paddingAngle={3}
                                stroke="none"
                              >
                                {statusChartData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: '#101927',
                                  border: '1px solid rgba(148,163,184,0.2)',
                                  borderRadius: '10px',
                                  fontSize: '12px',
                                  color: '#F1F5F9'
                                }}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="w-1/2 space-y-2.5 text-xs">
                          {statusChartData.map((item) => (
                            <div key={item.name} className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-[#94A3B8]">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: item.color }}
                                />
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono font-semibold text-[#F1F5F9] tabular-nums">
                                {item.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live Incident Registry Table */}
                  <div className="rg-panel rounded-2xl overflow-hidden">
                    <div className="p-5 sm:p-6 border-b border-slate-400/12 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#F1F5F9] flex items-center gap-2">
                          <LayoutDashboard className="w-4 h-4 text-[#35B6E8]" />
                          <span>Live Incident Registry</span>
                        </h2>
                        <p className="text-xs text-[#94A3B8] mt-0.5 tabular-nums">
                          {filteredReports.length} incidents displayed · Synchronized with Citizen Portal & Telegram
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                        <button
                          type="button"
                          onClick={handleManualRefresh}
                          disabled={isRefreshing}
                          className="px-3.5 py-2 rounded-xl bg-[#080D16]/75 hover:bg-[#101927] text-xs font-medium text-[#F1F5F9] border border-slate-400/18 flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          title="Fetch latest reports immediately"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 text-[#35B6E8] ${isRefreshing ? 'animate-spin' : ''}`} />
                          <span>{isRefreshing ? 'Syncing...' : 'Sync Incidents'}</span>
                        </button>

                        <div className="flex items-center gap-1.5 bg-[#080D16]/75 border border-slate-400/18 rounded-xl px-3 py-2 text-xs">
                          <label htmlFor="authority-sort" className="text-[#94A3B8]">Sort:</label>
                          <select
                            id="authority-sort"
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as any)}
                            className="bg-transparent text-[#F1F5F9] font-medium focus:outline-none cursor-pointer"
                          >
                            <option value="newest" className="bg-[#101927] text-[#F1F5F9]">Newest First</option>
                            <option value="severity" className="bg-[#101927] text-[#F1F5F9]">Highest Priority</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5 bg-[#080D16]/75 border border-slate-400/18 rounded-xl px-3 py-2 text-xs">
                          <label htmlFor="authority-filter" className="text-[#94A3B8]">Status:</label>
                          <select
                            id="authority-filter"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value as any)}
                            className="bg-transparent text-[#F1F5F9] font-medium focus:outline-none cursor-pointer"
                          >
                            <option value="All" className="bg-[#101927] text-[#F1F5F9]">All ({reports.length})</option>
                            <option value={ReportStatus.PENDING} className="bg-[#101927] text-[#F1F5F9]">Pending ({stats.pending})</option>
                            <option value={ReportStatus.VERIFIED} className="bg-[#101927] text-[#F1F5F9]">Verified</option>
                            <option value={ReportStatus.IN_PROGRESS} className="bg-[#101927] text-[#F1F5F9]">In Progress ({stats.inProgress})</option>
                            <option value={ReportStatus.RESOLVED} className="bg-[#101927] text-[#F1F5F9]">Resolved ({stats.resolved})</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto max-h-[560px]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#080D16]/90 sticky top-0 text-[11px] font-medium text-[#94A3B8] border-b border-slate-400/12 z-10">
                          <tr>
                            <th className="px-4 py-3.5">Photo</th>
                            <th className="px-4 py-3.5">ID & Time</th>
                            <th className="px-4 py-3.5">Classification & Location</th>
                            <th className="px-4 py-3.5">Reporter</th>
                            <th className="px-4 py-3.5">Department</th>
                            <th className="px-4 py-3.5">Priority</th>
                            <th className="px-4 py-3.5 text-right">Est. Cost</th>
                            <th className="px-4 py-3.5">Status</th>
                            <th className="px-4 py-3.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-400/10">
                          {filteredReports.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="px-6 py-12 text-center text-[#94A3B8]">
                                No incident reports match the selected filter.
                              </td>
                            </tr>
                          ) : (
                            filteredReports.map((report) => {
                              const isSelected = selectedReport?.id === report.id;
                              return (
                                <tr
                                  key={report.id}
                                  onClick={() => setSelectedReport(report)}
                                  className={`cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'bg-[#35B6E8]/10'
                                      : 'hover:bg-slate-400/[0.05]'
                                  }`}
                                >
                                  <td className="px-4 py-3">
                                    <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#080D16] border border-slate-400/15 shrink-0">
                                      {report.imageUrl ? (
                                        <img
                                          src={report.imageUrl}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                          alt={report.type || 'Hazard'}
                                          onError={(e: any) => {
                                            e.target.style.display = 'none';
                                          }}
                                        />
                                      ) : (
                                        <div className="w-full h-full flex items-center justify-center text-[#64748B]">
                                          <AlertTriangle className="w-4 h-4" />
                                        </div>
                                      )}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums">
                                    <div className="font-semibold text-[#F1F5F9]">#{report.id.slice(0, 8)}</div>
                                    <div className="text-[11px] text-[#64748B] mt-0.5">
                                      {new Date(report.timestamp || Date.now()).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit'
                                      })}{' '}
                                      ·{' '}
                                      {new Date(report.timestamp || Date.now()).toLocaleDateString([], {
                                        month: 'short',
                                        day: 'numeric'
                                      })}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3 max-w-[240px]">
                                    <div className="font-semibold text-[#F1F5F9] truncate">{report.type}</div>
                                    <div className="text-[11px] text-[#94A3B8] truncate mt-0.5">
                                      {report.locationName || 'Geo Coordinates'}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <div className="font-medium text-[#35B6E8]">{report.userName || 'Citizen'}</div>
                                    <div className="text-[11px] text-[#64748B] font-mono">
                                      {report.userId || 'resident'}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <div className="text-[#F1F5F9]">{report.department}</div>
                                    <div className="text-[11px] text-[#64748B]">{report.zone}</div>
                                  </td>

                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <div
                                      className={`font-semibold ${
                                        report.priority === Priority.EMERGENCY
                                          ? 'text-[#F06464]'
                                          : report.priority === Priority.HIGH
                                          ? 'text-[#F2B84B]'
                                          : 'text-[#F1F5F9]'
                                      }`}
                                    >
                                      {report.priority}
                                    </div>
                                    <div className="text-[11px] text-[#64748B]">{report.severity}</div>
                                  </td>

                                  <td className="px-4 py-3 text-right font-mono font-semibold text-[#F1F5F9] whitespace-nowrap tabular-nums">
                                    ₹{(report.estimatedCost || 0).toLocaleString()}
                                  </td>

                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1.5 font-semibold ${
                                        report.status === ReportStatus.RESOLVED
                                          ? 'text-[#35C98B]'
                                          : report.status === ReportStatus.IN_PROGRESS
                                          ? 'text-[#168CBA]'
                                          : report.status === ReportStatus.VERIFIED
                                          ? 'text-[#35B6E8]'
                                          : 'text-[#F2B84B]'
                                      }`}
                                    >
                                      {report.status === ReportStatus.RESOLVED && <CheckCircle className="w-3.5 h-3.5" />}
                                      {report.status}
                                    </span>
                                  </td>

                                  <td className="px-4 py-3 text-right whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-1.5">
                                      {report.status !== ReportStatus.RESOLVED && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleStatusChange(report.id, ReportStatus.RESOLVED);
                                          }}
                                          className="p-2 rounded-lg bg-[#35C98B]/12 hover:bg-[#35C98B]/25 text-[#35C98B] border border-[#35C98B]/30 transition-colors cursor-pointer"
                                          title="Mark Resolved"
                                          aria-label="Mark Resolved"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteReport(report.id);
                                        }}
                                        className="p-2 rounded-lg bg-[#F06464]/10 hover:bg-[#F06464]/20 text-[#F06464] border border-[#F06464]/25 transition-colors cursor-pointer"
                                        title="Delete Report"
                                        aria-label="Delete Report"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Right Column: Sticky Incident Dossier Inspector */}
                <div className="xl:col-span-1">
                  <div className="rg-panel rounded-2xl p-5 sm:p-6 sticky top-20 space-y-5">
                    {selectedReport ? (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between pb-3.5 border-b border-slate-400/12">
                          <span className="font-display text-sm font-semibold text-[#F1F5F9]">
                            Incident Dossier
                          </span>
                          <span className="text-xs font-mono text-[#35B6E8] tabular-nums">
                            #{selectedReport.id.slice(0, 8)}
                          </span>
                        </div>

                        <div className="aspect-video rounded-xl overflow-hidden border border-slate-400/15 bg-[#080D16] flex items-center justify-center">
                          {selectedReport.imageUrl ? (
                            <img
                              src={selectedReport.imageUrl}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              alt={selectedReport.type || 'Incident'}
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <AlertTriangle className="w-6 h-6 text-[#64748B]" />
                          )}
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-base font-bold text-[#F1F5F9] leading-snug">
                              {selectedReport.type}
                            </h3>
                            <span
                              className={`text-xs font-semibold shrink-0 ${
                                selectedReport.priority === Priority.EMERGENCY
                                  ? 'text-[#F06464]'
                                  : selectedReport.priority === Priority.HIGH
                                  ? 'text-[#F2B84B]'
                                  : 'text-[#35B6E8]'
                              }`}
                            >
                              {selectedReport.priority}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8] leading-relaxed">
                            {selectedReport.riskLevel}
                          </p>
                        </div>

                        {/* Reporter & Timestamp */}
                        <div className="p-3.5 rounded-xl rg-subsurface space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[#94A3B8]">Citizen Reporter</span>
                            <span className="font-semibold text-[#F1F5F9]">
                              {selectedReport.userName || 'Citizen'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between font-mono text-[11px]">
                            <span className="text-[#64748B]">Handle</span>
                            <span className="text-[#35B6E8]">{selectedReport.userId || 'resident'}</span>
                          </div>
                          <div className="flex items-center justify-between font-mono text-[11px] pt-1.5 border-t border-slate-400/10 text-[#64748B] tabular-nums">
                            <span>Logged</span>
                            <span>{new Date(selectedReport.timestamp || Date.now()).toLocaleString()}</span>
                          </div>
                        </div>

                        {/* Cost & AI Confidence */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3.5 rounded-xl rg-subsurface">
                            <div className="text-[11px] text-[#94A3B8]">Est. Repair Cost</div>
                            <div className="font-mono font-bold text-[#F1F5F9] text-sm mt-1 tabular-nums">
                              ₹{(selectedReport.estimatedCost || 0).toLocaleString()}
                            </div>
                          </div>
                          <div className="p-3.5 rounded-xl rg-subsurface space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#94A3B8]">AI Match</span>
                              <span className="font-mono font-semibold text-[#35C98B] tabular-nums">
                                {selectedReport.confidence}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#35C98B]"
                                style={{ width: `${Math.min(100, Number(selectedReport.confidence) || 90)}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Status Transitions */}
                        <div className="space-y-2.5">
                          <div className="text-xs font-medium text-[#94A3B8]">Update Workflow Status</div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleStatusChange(selectedReport.id, ReportStatus.VERIFIED)}
                              className={`py-2.5 rounded-xl text-xs font-semibold transition-colors border cursor-pointer ${
                                selectedReport.status === ReportStatus.VERIFIED
                                  ? 'bg-[#F2B84B] text-[#080D16] border-[#F2B84B]'
                                  : 'bg-[#080D16]/75 border-slate-400/18 text-[#F1F5F9] hover:border-[#F2B84B]/50'
                              }`}
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(selectedReport.id, ReportStatus.IN_PROGRESS)}
                              className={`py-2.5 rounded-xl text-xs font-semibold transition-colors border cursor-pointer ${
                                selectedReport.status === ReportStatus.IN_PROGRESS
                                  ? 'bg-[#35B6E8] text-[#080D16] border-[#35B6E8]'
                                  : 'bg-[#080D16]/75 border-slate-400/18 text-[#F1F5F9] hover:border-[#35B6E8]/50'
                              }`}
                            >
                              Deploy Team
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(selectedReport.id, ReportStatus.RESOLVED)}
                              className={`py-2.5 rounded-xl text-xs font-semibold transition-colors border col-span-2 cursor-pointer ${
                                selectedReport.status === ReportStatus.RESOLVED
                                  ? 'bg-[#35C98B] text-[#080D16] border-[#35C98B]'
                                  : 'bg-[#080D16]/75 border-slate-400/18 text-[#F1F5F9] hover:border-[#35C98B]/50'
                              }`}
                            >
                              Mark as Resolved
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-slate-400/12">
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${selectedReport.location?.lat ?? DEFAULT_MAP_CENTER.lat},${selectedReport.location?.lng ?? DEFAULT_MAP_CENTER.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full py-2.5 rounded-xl bg-[#35B6E8]/12 border border-[#35B6E8]/35 text-[#35B6E8] hover:bg-[#35B6E8]/22 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Open in Google Maps</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleDeleteReport(selectedReport.id)}
                            className="w-full py-2.5 rounded-xl bg-[#F06464]/10 border border-[#F06464]/30 text-[#F06464] hover:bg-[#F06464]/20 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove Report</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="py-16 text-center space-y-3">
                        <LayoutDashboard className="w-9 h-9 text-slate-700 mx-auto" />
                        <div>
                          <p className="text-sm font-semibold text-[#94A3B8]">Select an Incident</p>
                          <p className="text-xs text-[#64748B] mt-1">
                            Click any row in the registry to inspect details and update status.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
