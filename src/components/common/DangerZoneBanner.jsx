import React from 'react';
import {
  AlertTriangle,
  ShieldCheck,
  MapPin,
  Clock,
  ArrowRight,
  Radio,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function DangerZoneBanner() {
  const {
    activeDangerBreach,
    activeDangerBreaches = [],
    confirmDangerZoneSafe,
    dismissDangerBreach,
    setActivePage,
    isDemoMode,
  } = useApp();

  const breachesToDisplay = activeDangerBreaches.length > 0
    ? activeDangerBreaches
    : activeDangerBreach
    ? [activeDangerBreach]
    : [];

  if (breachesToDisplay.length === 0) {
    return null;
  }

  return (
    <div className="relative z-50">
      {breachesToDisplay.map((breach) => {
        const { zone, remainingSeconds, status } = breach;
        const zoneId = zone.id || zone._id;
        const isEscalated = status === 'escalated';
        const isInterrupted = status === 'interrupted';

        return (
          <aside
            key={zoneId}
            role="alert"
            aria-live="assertive"
            className={`border-b text-white text-xs px-4 py-2.5 shadow-md transition-colors animate-slide-down ${
              isEscalated
                ? 'bg-rose-950 border-rose-700/80 shadow-rose-950/40'
                : isInterrupted
                ? 'bg-neutral-900 border-amber-500/50 shadow-black/40'
                : 'bg-amber-950 border-amber-600/70 shadow-amber-950/40'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 max-w-7xl mx-auto">
              {/* Hazard Title & Countdown */}
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold tracking-wider text-[10px] uppercase ${
                    isEscalated
                      ? 'bg-rose-500 text-white'
                      : 'bg-amber-400 text-neutral-950'
                  }`}
                >
                  {isEscalated ? (
                    <Radio className="w-3 h-3" />
                  ) : (
                    <AlertTriangle className="w-3 h-3" />
                  )}
                  {isEscalated
                    ? 'ESCALATION LOGGED'
                    : isInterrupted
                    ? 'MONITORING INTERRUPTED'
                    : 'DANGER ZONE BREACH'}
                </span>

                <div className="flex items-center gap-1.5 font-bold text-sm text-white">
                  <span>{zone.name}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-black/40 border border-white/20 text-amber-200 uppercase font-medium">
                    {zone.hazardType || 'Hazard'}
                  </span>
                </div>

                {isEscalated ? (
                  <div className="flex items-center gap-1.5 tabular-nums-clean text-[11px] bg-rose-900/80 px-2.5 py-0.5 rounded-md border border-rose-500/50 text-rose-100">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-300" />
                    <span>
                      {isDemoMode
                        ? '60s Expired: Demo Escalation Logged'
                        : '60s Expired: Escalation Logged (Notification Service Unavailable)'}
                    </span>
                  </div>
                ) : isInterrupted ? (
                  <div className="flex items-center gap-1.5 text-[11px] bg-black/50 px-2.5 py-0.5 rounded-md border border-amber-500/40 text-amber-100">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    <span>Live tracking interrupted on reload/suspension — confirm safety or re-enable GPS</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 tabular-nums-clean text-[11px] bg-black/40 px-2.5 py-0.5 rounded-md border border-amber-500/40 text-amber-100">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Safety Timer: <strong>{remainingSeconds}s</strong> remaining</span>
                  </div>
                )}

                <div className="hidden lg:flex items-center gap-1 text-[11px] text-white/80 tabular-nums-clean">
                  <MapPin className="w-3 h-3 text-amber-400" />
                  <span>Perimeter: {zone.radiusMeters}m radius</span>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => confirmDangerZoneSafe(zoneId)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>I'm Safe</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivePage('saved-places');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition flex items-center gap-1"
                >
                  <span>Leave Zone</span>
                  <ArrowRight className="w-3 h-3" />
                </button>

                <button
                  type="button"
                  onClick={() => dismissDangerBreach(zoneId)}
                  className="text-white/75 hover:text-white p-1.5 rounded-lg transition"
                  title="Dismiss banner"
                  aria-label="Dismiss alert"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="text-[10px] text-white/70 text-center pt-1 font-mono">
              {isDemoMode
                ? '* Demo Sandbox: 60s expiry simulates local distress telemetry. Real 112 emergency services are not dialed.'
                : '* Foreground Hazard Geofencing: Requires active browser tab & Live GPS. External SMS notification service is unavailable; 60s escalation is logged locally without contacting contacts or 112.'}
            </div>
          </aside>
        );
      })}
    </div>
  );
}
