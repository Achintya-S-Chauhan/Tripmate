import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  MapPin,
  Plus,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Eye,
  EyeOff,
  Radio,
  Clock,
  CheckCircle2,
  X,
  Crosshair,
  Route,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import InteractiveMap from '../components/map/InteractiveMap';
import { searchLocation } from '../services/geocoding';

const EVENT_LABELS = {
  DANGER_WARNING_ENTERED: 'Danger Zone Warning',
  DANGER_ESCALATION_TRIGGERED: '60s Countdown Escalated',
  DANGER_EXITED: 'Danger Zone Exited',
  DANGER_WARNING_CANCELLED: 'Warning Cancelled',
  DANGER_CONFIRMED_SAFE: 'Marked Safe',
  ENTRY: 'Safe Zone Entered',
  EXIT: 'Safe Zone Exited',
};

export default function SafetyMapPage() {
  const {
    journeys,
    savedPlaces,
    dangerZones,
    activeDangerBreaches,
    geofenceEventLogs,
    clearGeofenceEventLogs,
    refreshGeofenceEvents,
    lastSafetyEventsSync,
    liveGpsState,
    reportLiveGpsUpdate,
    addDangerZone,
    editDangerZone,
    removeDangerZone,
    toggleDangerZone,
    addSavedPlace,
    removeSavedPlace,
    simulateDangerZoneEntry,
    confirmDangerZoneSafe,
    travelGroups,
    user,
    addToast,
  } = useApp();

  // Independent Map Layer Toggles
  const [visibleLayers, setVisibleLayers] = useState({
    safeZones: true,
    dangerZones: true,
    recentAlerts: true,
    userLocation: true,
    route: true,
    waypoints: true,
    groupMembers: true,
  });

  const [selectedRouteJourneyId, setSelectedRouteJourneyId] = useState(() => journeys[0]?.id || '');
  const [focusTarget, setFocusTarget] = useState(null);
  const [isRefreshingAlerts, setIsRefreshingAlerts] = useState(false);

  // Add Danger Zone Modal
  const [isAddDangerOpen, setIsAddDangerOpen] = useState(false);
  const [dangerForm, setDangerForm] = useState({
    name: '',
    description: '',
    lat: '',
    lng: '',
    radiusMeters: 300,
    severity: 'high',
    countdownSeconds: 60,
  });
  const [dangerGeoMatches, setDangerGeoMatches] = useState([]);

  // Add Safe Haven Modal
  const [isAddSafeOpen, setIsAddSafeOpen] = useState(false);
  const [safeForm, setSafeForm] = useState({
    name: '',
    city: 'Vidisha',
    category: 'Safe Zone',
    address: '',
    notes: '',
    lat: '',
    lng: '',
    radiusMeters: 250,
  });
  const [safeGeoMatches, setSafeGeoMatches] = useState([]);

  const safeHavens = useMemo(
    () => (savedPlaces || []).filter((p) => p.placeType === 'safe_zone' || p.isSafeZone),
    [savedPlaces]
  );

  const selectedRouteJourney = useMemo(
    () => journeys.find((j) => (j.id || j._id) === selectedRouteJourneyId) || null,
    [journeys, selectedRouteJourneyId]
  );

  const routeWaypoints = useMemo(() => {
    if (!visibleLayers.route || !selectedRouteJourney) return [];
    const pts = [];
    if (selectedRouteJourney.originCoords) {
      pts.push({
        id: 'route-origin',
        title: selectedRouteJourney.origin,
        coords: selectedRouteJourney.originCoords,
        isOrigin: true,
        category: 'Origin',
      });
    }
    if (selectedRouteJourney.destinationCoords) {
      pts.push({
        id: 'route-dest',
        title: selectedRouteJourney.destination,
        coords: selectedRouteJourney.destinationCoords,
        isDestination: true,
        category: 'Destination',
      });
    }
    return pts;
  }, [selectedRouteJourney, visibleLayers.route]);

  const groupMemberMarkers = useMemo(() => {
    const myId = String(user?.id || user?._id || '');
    const out = [];
    const seen = new Set();
    (travelGroups || []).forEach((g) => {
      (g.members || []).forEach((m) => {
        const uid = String(m.userId || '');
        if (!uid || uid === myId || seen.has(uid)) return;
        if (m.shareLocationWithGroup && m.location?.lat != null && m.location?.lng != null) {
          seen.add(uid);
          out.push({
            userId: uid,
            name: m.name,
            lat: m.location.lat,
            lng: m.location.lng,
            updatedAt: m.location.updatedAt,
          });
        }
      });
    });
    return out;
  }, [travelGroups, user]);

  const insideZoneIds = useMemo(
    () => new Set((activeDangerBreaches || []).map((b) => String(b.zoneId))),
    [activeDangerBreaches]
  );

  const toggleLayer = (key) => {
    setVisibleLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleManualRefreshAlerts = async () => {
    setIsRefreshingAlerts(true);
    try {
      await refreshGeofenceEvents();
      addToast('Recent safety alerts synced.', 'success');
    } finally {
      setIsRefreshingAlerts(false);
    }
  };

  const lookupCoordinates = async (query, setter) => {
    if (!query || query.trim().length < 2) return;
    try {
      const results = await searchLocation(query.trim(), 5);
      setter(results || []);
    } catch (_) {
      setter([]);
    }
  };

  const handleCreateDangerZone = async (e) => {
    e.preventDefault();
    const lat = Number(dangerForm.lat);
    const lng = Number(dangerForm.lng);
    if (!dangerForm.name.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      addToast('Name and valid lat/lng coordinates are required.', 'warning');
      return;
    }

    await addDangerZone({
      name: dangerForm.name.trim(),
      description: dangerForm.description.trim(),
      lat,
      lng,
      radiusMeters: Number(dangerForm.radiusMeters) || 300,
      severity: dangerForm.severity,
      countdownSeconds: Number(dangerForm.countdownSeconds) || 60,
      active: true,
    });
    setIsAddDangerOpen(false);
    setDangerForm({
      name: '',
      description: '',
      lat: '',
      lng: '',
      radiusMeters: 300,
      severity: 'high',
      countdownSeconds: 60,
    });
    setDangerGeoMatches([]);
  };

  const handleCreateSafeHaven = async (e) => {
    e.preventDefault();
    const lat = Number(safeForm.lat);
    const lng = Number(safeForm.lng);
    if (!safeForm.name.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      addToast('Safe haven name and valid coordinates are required.', 'warning');
      return;
    }

    await addSavedPlace({
      name: safeForm.name.trim(),
      city: safeForm.city.trim() || 'India',
      country: 'India',
      category: safeForm.category || 'Safe Zone',
      placeType: 'safe_zone',
      isSafeZone: true,
      radiusMeters: Number(safeForm.radiusMeters) || 250,
      address: safeForm.address.trim(),
      notes: safeForm.notes.trim(),
      lat,
      lng,
      coords: [lat, lng],
      source: 'manual',
    });
    setIsAddSafeOpen(false);
    setSafeForm({
      name: '',
      city: 'Vidisha',
      category: 'Safe Zone',
      address: '',
      notes: '',
      lat: '',
      lng: '',
      radiusMeters: 250,
    });
    setSafeGeoMatches([]);
  };

  return (
    <div className="space-y-6 text-travel-primary">
      {/* Header */}
      <div className="bg-travel-card border border-travel rounded-2xl p-5 sm:p-6 shadow-travel-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-travel-accent bg-travel-accent-soft px-2.5 py-0.5 rounded-full border border-travel">
            <ShieldAlert className="w-3.5 h-3.5" />
            Geofencing & Alert Operations
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-travel-primary tracking-tight">
            Safety Map — Safe Zones & Danger Zones
          </h1>
          <p className="text-xs sm:text-sm text-travel-secondary max-w-2xl">
            Monitor active danger perimeters, safe havens, live foreground GPS location, and recent triggered geofence alerts on an interactive map.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsAddSafeOpen(true)}
            className="btn-travel-secondary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-travel-success" />
            + Safe Haven
          </button>
          <button
            type="button"
            onClick={() => setIsAddDangerOpen(true)}
            className="btn-travel-primary px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            + Danger Zone
          </button>
        </div>
      </div>

      {/* Map Layer Toggles + Route Overlay Selector */}
      <div className="bg-travel-card border border-travel rounded-2xl p-4 shadow-travel-card flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-travel-muted mr-1">
            Layers:
          </span>
          {[
            { key: 'safeZones', label: `Safe Havens (${safeHavens.length})`, dot: 'bg-[#10b981]' },
            { key: 'dangerZones', label: `Danger Zones (${dangerZones.length})`, dot: 'bg-[#ef4444]' },
            { key: 'recentAlerts', label: `Recent Alerts (${geofenceEventLogs.length})`, dot: 'bg-[#f97316]' },
            { key: 'userLocation', label: 'My GPS', dot: 'bg-[var(--accent-primary)]' },
            { key: 'groupMembers', label: `Group Members (${groupMemberMarkers.length})`, dot: 'bg-[#0ea5e9]' },
          ].map((item) => {
            const active = visibleLayers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleLayer(item.key)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-travel-accent-soft text-travel-primary border-travel-accent'
                    : 'bg-travel-subtle text-travel-muted border-travel'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${active ? item.dot : 'bg-travel-muted opacity-50'}`} />
                <span>{item.label}</span>
                {active ? <Eye className="w-3 h-3 opacity-70" /> : <EyeOff className="w-3 h-3 opacity-70" />}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Route className="w-3.5 h-3.5 text-travel-accent shrink-0" />
          <select
            value={visibleLayers.route ? selectedRouteJourneyId : ''}
            onChange={(e) => {
              const val = e.target.value;
              setSelectedRouteJourneyId(val);
              setVisibleLayers((prev) => ({
                ...prev,
                route: Boolean(val),
                waypoints: Boolean(val),
              }));
            }}
            aria-label="Trip route overlay"
            className="bg-travel-subtle border border-travel rounded-xl px-2.5 py-1.5 text-xs text-travel-primary"
          >
            <option value="">No Trip Route Overlay</option>
            {journeys.map((j) => (
              <option key={j.id || j._id} value={j.id || j._id}>
                Route: {j.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Grid: Map + Recent Alerts Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 space-y-4">
          <InteractiveMap
            height="440px"
            waypoints={routeWaypoints}
            savedZones={safeHavens}
            dangerZones={dangerZones}
            recentAlerts={geofenceEventLogs}
            groupMemberMarkers={groupMemberMarkers}
            visibleLayers={visibleLayers}
            focusTarget={focusTarget}
            activeDestination={selectedRouteJourney?.destination || 'Vidisha, Madhya Pradesh'}
            onLiveGpsChange={reportLiveGpsUpdate}
          />

          {/* Live GPS & Active Breach Status Bar */}
          <div className="bg-travel-card border border-travel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Radio className={`w-4 h-4 ${liveGpsState?.liveGps ? 'text-travel-success' : 'text-travel-muted'}`} />
              <div>
                <span className="font-bold text-travel-primary">
                  {liveGpsState?.liveGps ? 'Foreground GPS Active' : 'GPS Inactive — Toggle Locate Me on Map'}
                </span>
                <p className="text-[11px] text-travel-secondary">
                  {liveGpsState?.liveGps
                    ? `Position: ${liveGpsState.liveGps.lat.toFixed(5)}, ${liveGpsState.liveGps.lng.toFixed(5)} (±${liveGpsState.liveGps.accuracy || '?'}m)`
                    : 'Turn on Locate Me in the map top-right bar to monitor geofence perimeters continuously in this tab.'}
                </p>
              </div>
            </div>

            {activeDangerBreaches?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {activeDangerBreaches.map((b) => (
                  <button
                    key={b.zoneId}
                    type="button"
                    onClick={() => confirmDangerZoneSafe(b.zoneId)}
                    className="px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-[11px] font-bold flex items-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Inside {b.zoneName} ({b.escalated ? 'Escalated' : `${b.secondsRemaining}s`}) • Confirm Safe
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RECENT ALERTS PANEL */}
        <div className="xl:col-span-4 bg-travel-card border border-travel rounded-2xl p-4 sm:p-5 shadow-travel-card flex flex-col max-h-[540px]">
          <div className="flex items-center justify-between pb-3 border-b border-travel">
            <div>
              <h2 className="text-sm font-bold text-travel-primary flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-travel-warning" />
                Recent Alerts ({geofenceEventLogs.length})
              </h2>
              <p className="text-[10px] text-travel-muted mt-0.5 tabular-nums-clean">
                {lastSafetyEventsSync
                  ? `Updated: ${new Date(lastSafetyEventsSync).toLocaleTimeString()}`
                  : 'Real persisted & active session events'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleManualRefreshAlerts}
                disabled={isRefreshingAlerts}
                className="btn-travel-secondary p-1.5 rounded-lg text-xs"
                title="Refresh alert feed"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingAlerts ? 'animate-spin' : ''}`} />
              </button>
              {geofenceEventLogs.length > 0 && (
                <button
                  type="button"
                  onClick={clearGeofenceEventLogs}
                  className="text-[10px] text-travel-muted hover:text-travel-error px-2 py-1 rounded border border-travel"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pt-3 pr-1">
            {geofenceEventLogs.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-travel-success/60 mx-auto" />
                <p className="text-xs font-semibold text-travel-primary">No Geofence Alerts Yet</p>
                <p className="text-[11px] text-travel-muted">
                  Entry warnings, cancelled countdowns, safe zone arrivals, and 60s escalations appear here in chronological order.
                </p>
              </div>
            ) : (
              geofenceEventLogs.map((ev, idx) => {
                const lat = ev.coordinates?.lat ?? ev.lat;
                const lng = ev.coordinates?.lng ?? ev.lng;
                const zId = ev.dangerZoneId || ev.zoneId;
                const isInsideNow = zId && insideZoneIds.has(String(zId));
                const evLabel = EVENT_LABELS[ev.eventType] || ev.eventType || 'Geofence Event';
                const isEscalated = ev.eventType === 'DANGER_ESCALATION_TRIGGERED';

                return (
                  <div
                    key={ev._id || ev.id || idx}
                    className={`p-3 rounded-xl border space-y-1.5 ${
                      isEscalated
                        ? 'bg-red-500/10 border-red-500/30'
                        : 'bg-travel-subtle border-travel'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-travel-primary block truncate">
                          {ev.zoneName || 'Zone Event'}
                        </span>
                        <span className="text-[11px] text-travel-secondary font-medium">{evLabel}</span>
                      </div>
                      {isInsideNow && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-600 text-white shrink-0">
                          Currently Inside
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-travel-muted tabular-nums-clean">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {ev.timestamp || (ev.triggeredAt ? new Date(ev.triggeredAt).toLocaleString() : 'Logged')}
                      </span>
                      <span>
                        {ev.isSimulated ? 'Simulated' : 'Foreground GPS'} •{' '}
                        {ev.alertSent
                          ? ev.alertOutcome || 'Alert Logged'
                          : ev.eventType === 'DANGER_WARNING_ENTERED'
                          ? 'Pending Countdown'
                          : 'Logged'}
                      </span>
                    </div>

                    {lat != null && lng != null && (
                      <button
                        type="button"
                        onClick={() =>
                          setFocusTarget({ lat: Number(lat), lng: Number(lng), zoom: 15, ts: Date.now() })
                        }
                        className="text-[11px] font-semibold text-travel-accent hover:underline inline-flex items-center gap-1 pt-0.5"
                      >
                        <Crosshair className="w-3 h-3" /> Center Map Here
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* DANGER ZONES & SAFE HAVENS MANAGEMENT */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Danger Zones */}
        <div className="bg-travel-card border border-travel rounded-2xl p-5 shadow-travel-card space-y-4">
          <div className="flex items-center justify-between border-b border-travel pb-3">
            <div>
              <h2 className="text-base font-bold text-travel-primary flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-travel-error" />
                Monitored Danger Zones ({dangerZones.length})
              </h2>
              <p className="text-xs text-travel-secondary">
                Immediate warning on entry; 60s uninterrupted dwelling escalates alert.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddDangerOpen(true)}
              className="btn-travel-secondary px-3 py-1.5 rounded-xl text-xs font-bold"
            >
              + Add
            </button>
          </div>

          {dangerZones.length === 0 ? (
            <div className="py-8 text-center text-xs text-travel-muted">
              No custom danger zones configured. Click "+ Danger Zone" to draw a monitored perimeter around transit hubs, restricted routes, or late-night caution points.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {dangerZones.map((dz) => {
                const id = dz.id || dz._id;
                const inside = insideZoneIds.has(String(id));
                return (
                  <div
                    key={id}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      inside ? 'bg-red-500/10 border-red-500/40' : 'bg-travel-subtle border-travel'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-travel-primary truncate">{dz.name}</span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-travel-card border border-travel text-travel-secondary">
                          {dz.severity} • {dz.radiusMeters || 300}m
                        </span>
                        <span className={`text-[10px] font-bold ${dz.active !== false ? 'text-travel-success' : 'text-travel-muted'}`}>
                          {dz.active !== false ? 'ARMED' : 'PAUSED'}
                        </span>
                      </div>
                      {dz.description && (
                        <p className="text-xs text-travel-secondary truncate">{dz.description}</p>
                      )}
                      <div className="text-[10px] font-mono text-travel-muted">
                        {Number(dz.lat).toFixed(4)}, {Number(dz.lng).toFixed(4)} • Countdown: {dz.countdownSeconds || 60}s
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setFocusTarget({ lat: Number(dz.lat), lng: Number(dz.lng), zoom: 15, ts: Date.now() })
                        }
                        className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                        title="Focus on map"
                      >
                        Locate
                      </button>
                      <button
                        type="button"
                        onClick={() => simulateDangerZoneEntry(id)}
                        className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                        title="Trigger controlled breach test"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleDangerZone(id)}
                        className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                      >
                        {dz.active !== false ? 'Pause' : 'Arm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeDangerZone(id)}
                        className="p-1.5 rounded-lg border border-travel text-travel-error hover:bg-travel-card"
                        aria-label="Delete danger zone"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Safe Havens */}
        <div className="bg-travel-card border border-travel rounded-2xl p-5 shadow-travel-card space-y-4">
          <div className="flex items-center justify-between border-b border-travel pb-3">
            <div>
              <h2 className="text-base font-bold text-travel-primary flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-travel-success" />
                Safe Havens & Checkpoints ({safeHavens.length})
              </h2>
              <p className="text-xs text-travel-secondary">
                Trusted hotels, police/help booths, railway stations, and family checkpoints.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddSafeOpen(true)}
              className="btn-travel-secondary px-3 py-1.5 rounded-xl text-xs font-bold"
            >
              + Add
            </button>
          </div>

          {safeHavens.length === 0 ? (
            <div className="py-8 text-center text-xs text-travel-muted">
              No Safe Havens configured yet. Add trusted stations, hotels, or emergency checkpoints so entry/exit boundaries monitor cleanly.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {safeHavens.map((zone) => {
                const id = zone.id || zone._id;
                const lat = zone.coords?.[0] ?? zone.lat;
                const lng = zone.coords?.[1] ?? zone.lng;
                return (
                  <div
                    key={id}
                    className="p-3.5 rounded-xl bg-travel-subtle border border-travel flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-travel-primary truncate">{zone.name}</span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-travel-success-soft text-travel-success border border-travel">
                          {zone.category || 'Safe Zone'} • {zone.radiusMeters || 250}m
                        </span>
                      </div>
                      <p className="text-xs text-travel-secondary truncate">
                        {[zone.city, zone.country].filter(Boolean).join(', ')}
                        {zone.notes ? ` — ${zone.notes}` : ''}
                      </p>
                      {lat != null && lng != null && (
                        <div className="text-[10px] font-mono text-travel-muted">
                          {Number(lat).toFixed(4)}, {Number(lng).toFixed(4)}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {lat != null && lng != null && (
                        <button
                          type="button"
                          onClick={() =>
                            setFocusTarget({ lat: Number(lat), lng: Number(lng), zoom: 15, ts: Date.now() })
                          }
                          className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                        >
                          Locate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeSavedPlace(id)}
                        className="p-1.5 rounded-lg border border-travel text-travel-error hover:bg-travel-card"
                        aria-label="Remove safe haven"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ADD DANGER ZONE MODAL */}
      {isAddDangerOpen && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsAddDangerOpen(false)}
        >
          <form
            onSubmit={handleCreateDangerZone}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-travel-card border border-travel rounded-2xl p-5 space-y-4 shadow-travel-elevated max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-travel pb-3">
              <h3 className="text-base font-bold text-travel-primary">Add Monitored Danger Zone</h3>
              <button type="button" onClick={() => setIsAddDangerOpen(false)} className="p-1.5 rounded-lg bg-travel-subtle">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-travel-secondary mb-1">Zone Label *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={dangerForm.name}
                    onChange={(e) => setDangerForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Old Bypass Low-Light Junction"
                    className="flex-1 bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                  />
                  <button
                    type="button"
                    onClick={() => lookupCoordinates(dangerForm.name, setDangerGeoMatches)}
                    className="btn-travel-secondary px-3 py-2 rounded-xl font-semibold shrink-0"
                  >
                    Lookup OSM
                  </button>
                </div>
              </div>

              {dangerGeoMatches.length > 0 && (
                <div className="sm:col-span-2 bg-travel-subtle p-2 rounded-xl border border-travel space-y-1 max-h-32 overflow-y-auto">
                  {dangerGeoMatches.map((m, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setDangerForm((p) => ({ ...p, lat: String(m.lat), lng: String(m.lng) }));
                        setDangerGeoMatches([]);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-travel-card text-[11px] text-travel-primary truncate"
                    >
                      {m.displayName}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Latitude *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={dangerForm.lat}
                  onChange={(e) => setDangerForm((p) => ({ ...p, lat: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Longitude *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={dangerForm.lng}
                  onChange={(e) => setDangerForm((p) => ({ ...p, lng: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Severity</label>
                <select
                  value={dangerForm.severity}
                  onChange={(e) => setDangerForm((p) => ({ ...p, severity: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Radius (Meters)</label>
                <input
                  type="number"
                  min={50}
                  max={10000}
                  value={dangerForm.radiusMeters}
                  onChange={(e) => setDangerForm((p) => ({ ...p, radiusMeters: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-travel-secondary mb-1">Safety Notes</label>
                <textarea
                  rows={2}
                  value={dangerForm.description}
                  onChange={(e) => setDangerForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe hazard or recommended alternate corridor..."
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-travel">
              <button
                type="button"
                onClick={() => setIsAddDangerOpen(false)}
                className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button type="submit" className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold">
                Create Danger Zone
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD SAFE HAVEN MODAL */}
      {isAddSafeOpen && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsAddSafeOpen(false)}
        >
          <form
            onSubmit={handleCreateSafeHaven}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-travel-card border border-travel rounded-2xl p-5 space-y-4 shadow-travel-elevated max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-travel pb-3">
              <h3 className="text-base font-bold text-travel-primary">Add Safe Haven / Checkpoint</h3>
              <button type="button" onClick={() => setIsAddSafeOpen(false)} className="p-1.5 rounded-lg bg-travel-subtle">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-travel-secondary mb-1">Safe Haven Name *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={safeForm.name}
                    onChange={(e) => setSafeForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Vidisha Police Help Post / Railway RPF Desk"
                    className="flex-1 bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                  />
                  <button
                    type="button"
                    onClick={() => lookupCoordinates(`${safeForm.name} ${safeForm.city}`, setSafeGeoMatches)}
                    className="btn-travel-secondary px-3 py-2 rounded-xl font-semibold shrink-0"
                  >
                    Lookup OSM
                  </button>
                </div>
              </div>

              {safeGeoMatches.length > 0 && (
                <div className="sm:col-span-2 bg-travel-subtle p-2 rounded-xl border border-travel space-y-1 max-h-32 overflow-y-auto">
                  {safeGeoMatches.map((m, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSafeForm((p) => ({
                          ...p,
                          name: m.name || p.name,
                          city: m.city || p.city,
                          address: m.displayName || '',
                          lat: String(m.lat),
                          lng: String(m.lng),
                        }));
                        setSafeGeoMatches([]);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-travel-card text-[11px] text-travel-primary truncate"
                    >
                      {m.displayName}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Latitude *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={safeForm.lat}
                  onChange={(e) => setSafeForm((p) => ({ ...p, lat: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Longitude *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={safeForm.lng}
                  onChange={(e) => setSafeForm((p) => ({ ...p, lng: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">City</label>
                <input
                  type="text"
                  value={safeForm.city}
                  onChange={(e) => setSafeForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Safe Radius (m)</label>
                <input
                  type="number"
                  min={50}
                  max={5000}
                  value={safeForm.radiusMeters}
                  onChange={(e) => setSafeForm((p) => ({ ...p, radiusMeters: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-travel-secondary mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={safeForm.notes}
                  onChange={(e) => setSafeForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Entry details or safe waiting area guidance..."
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-travel">
              <button
                type="button"
                onClick={() => setIsAddSafeOpen(false)}
                className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button type="submit" className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold">
                Add Safe Haven
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
