import React from 'react';
import {
  ShieldAlert,
  AlertOctagon,
  MapPin,
  Radio,
  Clock,
  StopCircle,
  AlertTriangle,
  XCircle,
  Users,
  PhoneCall,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function SosModal() {
  const {
    isSosConfirmOpen,
    closeSosConfirmation,
    isSosModalOpen,
    sosCountdown,
    cancelSosSimulation,
    closeSosModal,
    startEmergencySession,
    endEmergencySession,
    emergencySession,
    trustedContacts,
    travelGroups,
    liveGpsState,
    isDemoMode,
  } = useApp();

  const isEmergency = emergencySession?.isActive;

  const formatElapsed = (sec = 0) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // 1. Accidental Activation Prevention Confirmation Step
  if (isSosConfirmOpen) {
    const notifyContacts = trustedContacts.filter((c) => c.notifyOnSos !== false);
    const consentedGroupCount = (travelGroups || []).length;

    return (
      <div
        className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px] overscroll-contain animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-label="Confirm Emergency SOS"
      >
        <div className="relative w-full max-w-md bg-travel-card border border-travel rounded-2xl shadow-travel-elevated overflow-hidden z-10 flex flex-col text-travel-primary animate-scale-in max-h-[90vh]">
          <div className="p-5 text-center border-b border-travel bg-travel-subtle relative shrink-0">
            <div className="w-12 h-12 mx-auto rounded-xl bg-red-500/10 border border-red-500/25 flex items-center justify-center mb-2.5">
              <ShieldAlert className="w-6 h-6 text-red-600 dark:text-red-400" />
            </div>

            <span className="inline-block px-2.5 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 text-[10px] font-bold uppercase tracking-wider mb-1">
              Accidental Activation Guard
            </span>

            <h2 className="text-base sm:text-lg font-bold text-travel-primary tracking-tight">
              {isDemoMode ? 'Confirm Emergency SOS Simulator' : 'Confirm Manual Emergency SOS'}
            </h2>

            <p className="text-xs text-travel-secondary mt-0.5 max-w-sm mx-auto">
              {isDemoMode
                ? 'Triggers a local demo emergency session without touching live services.'
                : 'Logs an in-app SOS event, notifies travel groups where you opted in, and displays direct 112 / 139 / 108 call numbers.'}
            </p>
          </div>

          <div className="p-5 space-y-3 text-xs overflow-y-auto">
            <div className="p-3 rounded-xl bg-travel-subtle border border-travel space-y-1">
              <div className="flex items-center gap-2 text-travel-primary font-bold text-xs uppercase tracking-wide">
                <AlertTriangle className="w-3.5 h-3.5 text-travel-warning shrink-0" />
                {isDemoMode ? 'Demonstration Sandbox Notice' : 'External Gateway Limitations'}
              </div>
              <p className="text-travel-secondary text-[11px] leading-relaxed">
                {isDemoMode ? (
                  <>This triggers a <strong>simulated emergency session</strong>. Emergency lines (112 / 108 / 139) and live SMS gateways are <strong>never contacted</strong>.</>
                ) : (
                  <>External carrier SMS, automated phone calls, and direct 112 dispatch gateways are <strong>not configured</strong>. In-app group safety broadcasts are delivered only to Travel Groups where you explicitly opted in.</>
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-travel-subtle rounded-xl p-2.5 border border-travel">
                <span className="text-[10px] font-bold uppercase text-travel-muted block">GPS Telemetry</span>
                <span className="text-[11px] font-semibold text-travel-primary mt-0.5 block">
                  {liveGpsState?.liveGps ? `${liveGpsState.liveGps.lat.toFixed(4)}, ${liveGpsState.liveGps.lng.toFixed(4)}` : 'Location Unavailable'}
                </span>
              </div>
              <div className="bg-travel-subtle rounded-xl p-2.5 border border-travel">
                <span className="text-[10px] font-bold uppercase text-travel-muted block">Connected Groups</span>
                <span className="text-[11px] font-semibold text-travel-primary mt-0.5 block">
                  {consentedGroupCount} travel {consentedGroupCount === 1 ? 'group' : 'groups'}
                </span>
              </div>
            </div>

            <div className="bg-travel-subtle rounded-xl p-3 border border-travel space-y-2">
              <div className="text-[11px] font-bold text-travel-primary uppercase tracking-wider flex items-center justify-between">
                <span>Trusted Contacts (Call Directly):</span>
                <span className="text-travel-accent font-mono">{notifyContacts.length}</span>
              </div>
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {notifyContacts.length === 0 ? (
                  <p className="text-[11px] text-travel-muted italic py-1">
                    No trusted contacts configured yet.
                  </p>
                ) : (
                  notifyContacts.map((c) => (
                    <div key={c.id || c._id} className="flex items-center justify-between bg-travel-card px-2.5 py-1.5 rounded-lg border border-travel text-[11px]">
                      <span className="font-semibold text-travel-primary truncate">{c.name} ({c.relation})</span>
                      <a href={`tel:${c.phone}`} className="font-mono text-travel-accent hover:underline text-[10px] flex items-center gap-1">
                        <PhoneCall className="w-3 h-3" /> {c.phone}
                      </a>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => startEmergencySession(true)}
                className="w-full btn-travel-emergency py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{isDemoMode ? 'Activate Simulated SOS Now' : 'Activate Manual SOS Session'}</span>
              </button>

              <button
                type="button"
                onClick={() => startEmergencySession(false)}
                className="w-full btn-travel-secondary py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Start 5-Second Cancelable Countdown</span>
              </button>

              <button
                type="button"
                onClick={closeSosConfirmation}
                className="w-full py-1.5 text-center text-xs font-medium text-travel-muted hover:text-travel-primary transition"
              >
                Cancel / Close
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isSosModalOpen && !isEmergency) return null;

  const isEscalation = emergencySession?.triggerType === 'DANGER_ZONE_ESCALATION';

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px] overscroll-contain animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Emergency SOS Session"
    >
      <div className="relative w-full max-w-md bg-travel-card border border-travel rounded-2xl shadow-travel-elevated overflow-hidden z-10 flex flex-col text-travel-primary animate-scale-in max-h-[90vh]">
        <div className="p-5 text-center border-b border-travel bg-travel-subtle relative shrink-0">
          <div className="w-12 h-12 mx-auto rounded-xl bg-travel-error-soft border border-travel flex items-center justify-center mb-2.5">
            {isEmergency ? (
              <AlertOctagon className="w-6 h-6 text-travel-error" />
            ) : (
              <Radio className="w-6 h-6 text-travel-error" />
            )}
          </div>

          <div className="inline-block px-2.5 py-0.5 rounded-full bg-travel-error-soft border border-travel text-[10px] font-bold uppercase tracking-wider mb-1">
            {isDemoMode
              ? 'Simulated Emergency Routine'
              : isEscalation
              ? 'Danger Zone Escalation'
              : 'Manual Emergency SOS'}
          </div>

          <h2 className="text-base sm:text-lg font-bold text-travel-primary">
            {isEmergency
              ? isDemoMode
                ? 'Simulated Emergency Session Active'
                : isEscalation
                ? 'Danger-Zone Escalation Active'
                : 'Manual SOS Session Active'
              : 'Starting SOS Countdown...'}
          </h2>

          <p className="text-xs text-travel-secondary mt-0.5 max-w-sm mx-auto">
            {isEmergency
              ? isDemoMode
                ? 'Simulation sandbox active. External services are never contacted.'
                : 'External SMS/112 carrier gateways are unavailable. Call India 112 / 108 / 139 or trusted contacts directly below.'
              : 'Cancel within countdown if triggered accidentally.'}
          </p>
        </div>

        <div className="p-5 space-y-3.5 overflow-y-auto text-xs">
          {!isEmergency && sosCountdown !== null && (
            <div className="text-center py-4">
              <div className="text-5xl font-bold tabular-nums-clean text-travel-error tracking-tight">
                00:0{sosCountdown}
              </div>
              <p className="text-xs text-travel-secondary mt-2">
                SOS session activating in {sosCountdown}s
              </p>

              <button
                type="button"
                onClick={cancelSosSimulation}
                className="mt-5 w-full btn-travel-secondary py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2"
              >
                <XCircle className="w-4 h-4" />
                Cancel Emergency Countdown
              </button>
            </div>
          )}

          {isEmergency && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-travel-subtle p-3 rounded-xl border border-travel">
                  <span className="text-[10px] text-travel-muted uppercase font-bold block">Session Elapsed</span>
                  <span className="font-bold tabular-nums-clean text-travel-primary text-base block mt-0.5">
                    {formatElapsed(emergencySession.elapsedSeconds)}
                  </span>
                  <span className="text-[10px] text-travel-muted tabular-nums-clean">Started: {emergencySession.startedAt}</span>
                </div>

                <div className="bg-travel-subtle p-3 rounded-xl border border-travel">
                  <span className="text-[10px] text-travel-muted uppercase font-bold block">SMS / Push Gateway</span>
                  <span className="font-bold text-travel-warning text-xs block mt-1">
                    {isDemoMode ? 'Sandbox Mode' : 'Unavailable'}
                  </span>
                  <span className="text-[10px] text-travel-muted">
                    {isDemoMode ? 'No external dispatch' : 'In-app & direct call only'}
                  </span>
                </div>
              </div>

              {/* Direct Call Strip */}
              <div className="bg-red-500/10 border border-red-500/25 rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase text-red-600 dark:text-red-400 block">
                    India Official Emergency
                  </span>
                  <span className="text-[11px] text-travel-primary font-semibold">
                    Unified 112 • Rail 139 • Ambulance 108
                  </span>
                </div>
                <a
                  href="tel:112"
                  className="btn-travel-emergency px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> Call 112
                </a>
              </div>

              {/* GPS Telemetry */}
              <div className="bg-travel-subtle rounded-xl p-3 border border-travel space-y-1">
                <div className="flex items-center justify-between text-travel-muted text-[10px] uppercase font-bold">
                  <span className="flex items-center gap-1 text-travel-accent">
                    <MapPin className="w-3 h-3" /> Location Status
                  </span>
                  <span className="tabular-nums-clean font-semibold text-travel-primary">
                    {emergencySession.sampleLocation?.accuracy || 'Unavailable'}
                  </span>
                </div>
                <div className="text-travel-primary font-bold text-xs truncate">
                  {emergencySession.sampleLocation?.name || 'Location Unknown'}
                </div>
                <div className="text-travel-muted text-[11px] tabular-nums-clean">
                  {emergencySession.sampleLocation?.coords
                    ? `Coords: ${emergencySession.sampleLocation.coords.join(', ')}`
                    : 'No foreground GPS fix acquired'}
                </div>
              </div>

              {/* Consented Groups Notified */}
              {(emergencySession.consentedGroupsNotified?.length || 0) > 0 && (
                <div className="bg-travel-subtle rounded-xl p-3 border border-travel space-y-1.5">
                  <div className="text-[10px] font-bold text-travel-success uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>In-App Alerts Delivered ({emergencySession.consentedGroupsNotified.length} Opted-In Group{emergencySession.consentedGroupsNotified.length === 1 ? '' : 's'})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {emergencySession.consentedGroupsNotified.map((g, i) => (
                      <span key={g.groupId || i} className="text-[11px] bg-travel-card border border-travel px-2 py-0.5 rounded-md font-semibold text-travel-primary">
                        {g.groupName}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions Performed Log */}
              {(emergencySession.actionsPerformed?.length || 0) > 0 && (
                <div className="bg-travel-subtle rounded-xl p-3 border border-travel space-y-1.5">
                  <span className="text-[10px] font-bold text-travel-muted uppercase tracking-wider block">
                    Exact Actions Recorded
                  </span>
                  <ul className="space-y-1 text-[11px] text-travel-secondary list-disc pl-4">
                    {emergencySession.actionsPerformed.map((act, idx) => (
                      <li key={idx}>{act}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Trusted Contacts Quick Dial */}
              <div className="bg-travel-subtle rounded-xl p-3 border border-travel space-y-2">
                <div className="text-[10px] font-bold text-travel-muted uppercase tracking-wider flex items-center justify-between">
                  <span>Trusted Contacts Status</span>
                  <span className="text-travel-warning">External SMS Not Connected</span>
                </div>
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {(!emergencySession.mockAlertDeliveries || emergencySession.mockAlertDeliveries.length === 0) ? (
                    <p className="text-[11px] text-travel-muted italic">No trusted contacts configured.</p>
                  ) : (
                    emergencySession.mockAlertDeliveries.map((item, idx) => (
                      <div key={idx} className="bg-travel-card p-2 rounded-lg border border-travel flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-travel-primary text-[11px] truncate">{item.name}</div>
                          <div className="text-[10px] text-travel-muted">{item.status}</div>
                        </div>
                        <a
                          href={`tel:${item.phone}`}
                          className="btn-travel-secondary px-2 py-1 rounded text-[10px] font-bold shrink-0"
                        >
                          Call {item.phone}
                        </a>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={endEmergencySession}
                  className="flex-1 py-2.5 px-4 rounded-xl btn-travel-emergency text-xs font-bold transition flex items-center justify-center gap-2"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>End Emergency Session</span>
                </button>

                <button
                  type="button"
                  onClick={closeSosModal}
                  className="py-2.5 px-4 rounded-xl btn-travel-secondary text-xs font-semibold transition"
                >
                  Minimize
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
