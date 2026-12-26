import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ShieldCheck,
  MapPin,
  Bell,
  Camera,
  Navigation,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Users,
  Activity
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { reportService } from '../../services/reportService';
import { ReportStatus } from '../../types';

export default function LandingPage() {
  const [stats, setStats] = useState({
    resolved: 0,
    total: 0,
    active: 0,
    citizens: 0
  });

  useEffect(() => {
    const unsub = reportService.subscribeToReports((reports) => {
      const resolved = reports.filter(r => r.status === ReportStatus.RESOLVED).length;
      const total = reports.length;
      const active = reports.filter(r => r.status !== ReportStatus.RESOLVED).length;
      const uniqueUsers = new Set(reports.map(r => r.userId)).size;

      setStats({
        resolved,
        total,
        active,
        citizens: uniqueUsers || 0
      });
    });
    return () => unsub();
  }, []);

  const capabilities = [
    {
      index: '01',
      icon: Camera,
      title: 'Computer Vision Diagnostics',
      desc: 'Gemini-powered image inspection identifies potholes, asphalt fractures, waterlogging, exposed cables, and sanitation hazards while filtering out false positives automatically.'
    },
    {
      index: '02',
      icon: MapPin,
      title: 'Precision Geospatial Mapping',
      desc: 'Automatic GPS coordinate tagging maps every verified defect to municipal zones, enabling hazard-aware routing for commuters and pinpoint field dispatch.'
    },
    {
      index: '03',
      icon: Bell,
      title: 'Automated Command Dispatch',
      desc: 'Verified incidents stream immediately to the Authority Command Center and linked Telegram groups with repair cost estimates, severity ratings, and map navigation links.'
    }
  ];

  const workflowSteps = [
    {
      step: '01',
      title: 'Citizen Field Capture',
      desc: 'Residents snap a live photo or upload roadway imagery with GPS metadata from the Citizen Portal.'
    },
    {
      step: '02',
      title: 'AI Structural Classification',
      desc: 'RoadGuard AI classifies defect type, confidence score, hazard weight, department routing, and estimated INR repair budget.'
    },
    {
      step: '03',
      title: 'Municipal Resolution & Tracking',
      desc: 'Command officers verify, deploy field crews, and mark issues resolved while citizens earn civic points and status updates.'
    }
  ];

  return (
    <div className="relative">
      {/* Hero Section */}
      <section className="relative pt-16 pb-20 sm:pt-24 sm:pb-28 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl mx-auto text-center"
          >
            <p className="text-xs font-mono tracking-[0.18em] uppercase text-[#35B6E8] mb-5">
              Smart City Infrastructure Intelligence
            </p>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F1F5F9] leading-[1.08] [text-wrap:balance] mb-6">
              Monitor Urban Roads with{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#35B6E8] via-[#7DD7F8] to-[#35B6E8]">
                Intelligent Vision
              </span>
            </h1>

            <p className="max-w-2xl mx-auto text-[#94A3B8] text-base sm:text-lg leading-relaxed mb-10">
              RoadGuard AI unifies citizen field reporting, automated computer-vision inspection,
              and municipal geospatial dispatch into a single real-time command platform.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
              <Link
                to="/citizen"
                className="group inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#35B6E8] hover:bg-[#4CC4F2] text-[#080D16] font-semibold text-sm transition-all w-full sm:w-auto shadow-[0_14px_34px_-12px_rgba(53,182,232,0.65)] whitespace-nowrap"
              >
                <span>Open Citizen Portal</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </Link>
              <Link
                to="/authority"
                className="group inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#121E2D]/80 hover:bg-[#16263A] border border-slate-400/20 hover:border-[#35B6E8]/40 text-[#F1F5F9] font-semibold text-sm backdrop-blur-md transition-all w-full sm:w-auto whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 text-[#35B6E8]" />
                <span>Authority Command Login</span>
              </Link>
            </div>
          </motion.div>

          {/* Live City Pulse Metrics Strip */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            className="mt-16 sm:mt-20 rg-panel rounded-2xl overflow-hidden"
          >
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-400/12">
              {[
                {
                  label: 'Issues Resolved',
                  value: stats.resolved,
                  icon: CheckCircle2,
                  accent: 'text-[#35C98B]',
                  note: 'Verified municipal repairs'
                },
                {
                  label: 'Active Alerts',
                  value: stats.active,
                  icon: AlertTriangle,
                  accent: 'text-[#F2B84B]',
                  note: 'Pending or in-progress'
                },
                {
                  label: 'Total Reports Logged',
                  value: stats.total,
                  icon: Activity,
                  accent: 'text-[#35B6E8]',
                  note: 'Live synchronized registry'
                },
                {
                  label: 'Active Contributors',
                  value: stats.citizens,
                  icon: Users,
                  accent: 'text-[#F1F5F9]',
                  note: 'Verified citizen reporters'
                }
              ].map((stat, i) => (
                <div key={i} className="p-6 sm:p-7 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-2 min-h-[2rem]">
                    <span className="text-xs font-medium text-[#94A3B8] leading-snug">{stat.label}</span>
                    <stat.icon className={`w-4 h-4 shrink-0 ${stat.accent}`} />
                  </div>
                  <div>
                    <div className={`font-display text-3xl sm:text-4xl font-bold tabular-nums tracking-tight ${stat.accent}`}>
                      {stat.value}
                    </div>
                    <p className="text-xs text-[#64748B] mt-1">{stat.note}</p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Core Capabilities Section */}
      <section className="relative py-20 px-4 sm:px-6 lg:px-8 border-t border-slate-400/10 bg-[#080D16]/45 backdrop-blur-[2px]">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#35B6E8] mb-3">
              Platform Architecture
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F5F9] [text-wrap:balance]">
              Built for high-trust civic operations from street level to command room
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {capabilities.map((feature, i) => (
              <motion.div
                key={feature.index}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: i * 0.08 }}
                viewport={{ once: true }}
                className="rg-panel-interactive rounded-2xl p-7 flex flex-col justify-between gap-6"
              >
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="w-11 h-11 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/25 flex items-center justify-center text-[#35B6E8]">
                      <feature.icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs text-[#64748B] tabular-nums">{feature.index}</span>
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#F1F5F9] mb-2.5">
                      {feature.title}
                    </h3>
                    <p className="text-sm text-[#94A3B8] leading-relaxed">
                      {feature.desc}
                    </p>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Operational Pipeline & Dual Portal Entry */}
      <section className="relative py-20 px-4 sm:px-6 lg:px-8 border-t border-slate-400/10">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Workflow Pipeline */}
          <div className="lg:col-span-7 rg-panel rounded-2xl p-7 sm:p-9 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-[#35B6E8] mb-3">
                <Layers className="w-3.5 h-3.5" />
                <span>End-to-End Dispatch Loop</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F1F5F9] mb-8">
                From roadside photograph to verified repair work order
              </h2>

              <div className="divide-y divide-slate-400/12">
                {workflowSteps.map((item) => (
                  <div key={item.step} className="py-5 first:pt-0 last:pb-0 flex items-start gap-5">
                    <span className="font-mono text-xs font-semibold text-[#35B6E8] bg-[#35B6E8]/10 border border-[#35B6E8]/25 rounded-lg px-2.5 py-1.5 shrink-0 tabular-nums">
                      {item.step}
                    </span>
                    <div>
                      <h3 className="font-display text-base font-semibold text-[#F1F5F9] mb-1">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[#94A3B8] leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Dedicated Portals */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="rg-panel-interactive rounded-2xl p-7 flex-1 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#35B6E8]/10 border border-[#35B6E8]/25 flex items-center justify-center text-[#35B6E8]">
                  <Navigation className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-bold text-[#F1F5F9]">
                  Citizen Reporting & Safe Routing
                </h3>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Capture road defects with live camera or photo upload, navigate hazard-free city
                  corridors, and earn civic merit recognition as issues are resolved.
                </p>
              </div>
              <Link
                to="/citizen"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#35B6E8] hover:text-[#66CCF2] transition-colors"
              >
                <span>Launch Citizen Portal</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="rg-panel-interactive rounded-2xl p-7 flex-1 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-[#F2B84B]/10 border border-[#F2B84B]/25 flex items-center justify-center text-[#F2B84B]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="font-display text-xl font-bold text-[#F1F5F9]">
                  Municipal Authority Command Center
                </h3>
                <p className="text-sm text-[#94A3B8] leading-relaxed">
                  Triage incoming AI-verified incidents on a live geospatial map, inspect citizen
                  dossiers, update field crew status, and configure Telegram emergency alerts.
                </p>
              </div>
              <Link
                to="/authority"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#F2B84B] hover:text-[#F6CB77] transition-colors"
              >
                <span>Access Authority Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="relative border-t border-slate-400/12 py-8 px-4 sm:px-6 lg:px-8 bg-[#080D16]/75">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <div className="flex items-center gap-2 text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-[#35B6E8]" />
            <span className="font-display font-semibold text-[#F1F5F9]">RoadGuard AI</span>
            <span aria-hidden="true">·</span>
            <span>Civic Infrastructure Monitoring Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/citizen" className="hover:text-[#F1F5F9] transition-colors">Citizen Portal</Link>
            <Link to="/authority" className="hover:text-[#F1F5F9] transition-colors">Authority Command</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
