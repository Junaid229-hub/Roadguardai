import { Link, useLocation } from 'react-router-dom';
import { Shield, User, Menu, X, LogOut, KeyRound, Compass } from 'lucide-react';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, logout, onAuthStateChanged } from '../../lib/firebase';
import type { User as FirebaseUser } from 'firebase/auth';
import { portalAuth, CitizenAuthData, AdminAuthData } from '../../services/portalAuth';

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [citizen, setCitizen] = useState<CitizenAuthData | null>(portalAuth.getCitizen());
  const [admin, setAdmin] = useState<AdminAuthData | null>(portalAuth.getAdmin());
  const location = useLocation();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    const handleAuthEvent = () => {
      setCitizen(portalAuth.getCitizen());
      setAdmin(portalAuth.getAdmin());
    };
    window.addEventListener('roadguard_auth_change', handleAuthEvent);
    return () => {
      unsub();
      window.removeEventListener('roadguard_auth_change', handleAuthEvent);
    };
  }, []);

  const handleGlobalLogout = () => {
    portalAuth.logoutCitizen();
    portalAuth.logoutAdmin();
    logout();
  };

  const navLinks = [
    { name: 'Overview', path: '/', icon: Compass },
    { name: 'Citizen Portal', path: '/citizen', icon: User },
    { name: 'Authority Portal', path: '/authority', icon: Shield },
  ];

  return (
    <header className="fixed top-0 inset-x-0 z-50 bg-[#080D16]/78 backdrop-blur-xl border-b border-slate-400/12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-8 h-16">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 group whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-[#121E2D] border border-[#35B6E8]/35 flex items-center justify-center text-[#35B6E8] group-hover:border-[#35B6E8]/70 transition-colors">
              <Shield className="w-4 h-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-[#F1F5F9]">
              RoadGuard <span className="text-[#35B6E8]">AI</span>
            </span>
          </Link>

          {/* Zone 2: Primary Navigation Links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                    isActive
                      ? 'text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  <link.icon className={`w-4 h-4 ${isActive ? 'text-[#35B6E8]' : 'text-[#64748B]'}`} />
                  <span>{link.name}</span>
                  {isActive && (
                    <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#35B6E8] rounded-full" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Session / Primary Action */}
          <div className="hidden md:flex items-center shrink-0">
            {((location.pathname.startsWith('/authority') && admin) || (!citizen && admin)) ? (
              <div className="flex items-center gap-3 pl-3.5 pr-1.5 py-1.5 rounded-xl bg-[#101927]/90 border border-slate-400/15">
                <div className="flex items-center gap-2 text-xs whitespace-nowrap">
                  <span className="font-semibold text-[#F1F5F9] max-w-[140px] truncate">{admin.name}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-[#F2B84B] font-medium">Authority</span>
                </div>
                <button
                  type="button"
                  onClick={handleGlobalLogout}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F06464] hover:bg-[#F06464]/10 transition-colors cursor-pointer"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : citizen ? (
              <div className="flex items-center gap-3 pl-3.5 pr-1.5 py-1.5 rounded-xl bg-[#101927]/90 border border-slate-400/15">
                <div className="flex items-center gap-2 text-xs whitespace-nowrap">
                  <span className="font-semibold text-[#F1F5F9] max-w-[120px] truncate">{citizen.name}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-[#35B6E8] font-medium">Citizen</span>
                </div>
                <button
                  type="button"
                  onClick={handleGlobalLogout}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F06464] hover:bg-[#F06464]/10 transition-colors cursor-pointer"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : user ? (
              <div className="flex items-center gap-3 pl-3 pr-1.5 py-1.5 rounded-xl bg-[#101927]/90 border border-slate-400/15">
                <div className="flex items-center gap-2 text-xs whitespace-nowrap">
                  {user.photoURL && (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover border border-slate-600"
                    />
                  )}
                  <span className="font-semibold text-[#F1F5F9] max-w-[120px] truncate">
                    {user.displayName?.split(' ')[0]}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleGlobalLogout}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F06464] hover:bg-[#F06464]/10 transition-colors cursor-pointer"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <Link
                to="/citizen"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#35B6E8] hover:bg-[#4CC4F2] text-[#080D16] text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 shadow-[0_8px_22px_-8px_rgba(53,182,232,0.65)]"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <div className="md:hidden">
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isOpen}
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#121E2D] border border-transparent hover:border-slate-400/15 transition-colors cursor-pointer"
            >
              {isOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="md:hidden bg-[#0D1522]/96 backdrop-blur-2xl border-b border-slate-400/15 overflow-hidden"
          >
            <div className="px-4 py-4 space-y-1.5">
              {navLinks.map((link) => {
                const isActive = location.pathname === link.path;
                return (
                  <Link
                    key={link.path}
                    to={link.path}
                    onClick={() => setIsOpen(false)}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      isActive
                        ? 'text-[#35B6E8] bg-[#35B6E8]/10 border border-[#35B6E8]/25'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#121E2D]'
                    }`}
                  >
                    <link.icon className="w-4 h-4" />
                    <span>{link.name}</span>
                  </Link>
                );
              })}

              {(citizen || admin || user) ? (
                <div className="pt-3 mt-2 border-t border-slate-400/12 flex items-center justify-between gap-3">
                  <div className="text-xs text-[#94A3B8] truncate">
                    Signed in as <strong className="text-[#F1F5F9]">{citizen?.name || admin?.name || user?.displayName}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleGlobalLogout();
                      setIsOpen(false);
                    }}
                    className="flex items-center gap-1.5 text-xs font-medium text-[#F06464] bg-[#F06464]/10 border border-[#F06464]/25 px-3 py-2 rounded-lg shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="pt-3 mt-2 border-t border-slate-400/12">
                  <Link
                    to="/citizen"
                    onClick={() => setIsOpen(false)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#35B6E8] text-[#080D16] text-sm font-semibold"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Sign In to Portal</span>
                  </Link>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
