/**
 * TripMate Pure Danger-Zone Geofence & Escalation State Engine
 *
 * Implements deterministic perimeter math, GPS accuracy tolerance,
 * hysteresis on exit, multi-zone overlap tracking, wall-clock dwell countdowns,
 * and safe reconciliation across browser reloads / tab suspensions.
 *
 * NOTE ON PLATFORM LIMITATIONS:
 * Browser foreground web applications rely on navigator.geolocation.watchPosition
 * and foreground JS timers. When a tab is closed, backgrounded, or suspended by
 * the OS/browser, location callbacks and timers pause. Because no server push or
 * external SMS gateway is configured in this architecture, notifications are logged
 * locally / to the user database with explicit service-unavailable status.
 */

export const DWELL_DURATION_SECONDS = 60;
export const SUPPRESSION_DURATION_MS = 15 * 60 * 1000;
export const MAX_GEOFENCE_ACCURACY_METERS = 100;
export const MAX_ACCURACY_TOLERANCE_METERS = 25;
export const EXIT_HYSTERESIS_METERS = 15;
export const SUSPENSION_GAP_THRESHOLD_MS = 15000;
export const NOTIFICATION_UNAVAILABLE_STATUS =
  'Not sent — notification service unavailable (No external SMS gateway configured)';

/**
 * Create a clean initial geofence runtime state.
 */
export function createInitialGeofenceState() {
  return {
    insideZoneIds: new Set(),
    suppressedUntilByZoneId: new Map(),
    escalatedZoneIds: new Set(),
    activeBreaches: [],
  };
}

/**
 * Haversine distance in meters between two [lat, lng] coordinates.
 */
export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Normalize zone identifier across backend (_id) and client (id) objects.
 */
export function getZoneId(zone) {
  return zone?.id || zone?._id || '';
}

/**
 * Normalize zone [lat, lng] coordinates.
 */
export function getZoneCoords(zone) {
  if (!zone) return null;
  if (Array.isArray(zone.coords) && zone.coords.length === 2) {
    const lat = Number(zone.coords[0]);
    const lng = Number(zone.coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
  }
  if (zone.lat != null && zone.lng != null) {
    const lat = Number(zone.lat);
    const lng = Number(zone.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
  }
  return null;
}

function formatClock(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Evaluate a GPS reading against all active danger zones.
 * Handles accuracy filtering, GPS accuracy tolerance, exit hysteresis,
 * overlapping zones, and idempotent entry/exit transitions.
 */
export function evaluateGpsAgainstDangerZones(
  prevState,
  {
    coords,
    accuracy = 20,
    dangerZones = [],
    nowMs = Date.now(),
    isDemoMode = false,
    accountId = 'guest',
  }
) {
  if (
    !Array.isArray(coords) ||
    coords.length !== 2 ||
    !Number.isFinite(Number(coords[0])) ||
    !Number.isFinite(Number(coords[1]))
  ) {
    return { skipped: true, reason: 'invalid_coords', state: prevState, newEvents: [], toasts: [] };
  }

  const uLat = Number(coords[0]);
  const uLng = Number(coords[1]);

  if (uLat < -90 || uLat > 90 || uLng < -180 || uLng > 180) {
    return { skipped: true, reason: 'out_of_range', state: prevState, newEvents: [], toasts: [] };
  }

  // Reject coarse/unreliable GPS accuracy so it neither triggers false entries nor falsely cancels countdowns
  if (!Number.isFinite(Number(accuracy)) || Number(accuracy) < 0 || Number(accuracy) > MAX_GEOFENCE_ACCURACY_METERS) {
    return { skipped: true, reason: 'poor_accuracy', state: prevState, newEvents: [], toasts: [] };
  }

  const acc = Number(accuracy);
  const accuracyTolerance = Math.min(Math.max(acc, 0), MAX_ACCURACY_TOLERANCE_METERS);

  const insideZoneIds = new Set(prevState.insideZoneIds);
  const suppressedUntilByZoneId = new Map(prevState.suppressedUntilByZoneId);
  const escalatedZoneIds = new Set(prevState.escalatedZoneIds);
  let activeBreaches = [...(prevState.activeBreaches || [])];

  const newEvents = [];
  const toasts = [];
  const timeStr = formatClock(nowMs);
  const activeZoneIdSet = new Set();

  for (const zone of dangerZones) {
    const zoneId = getZoneId(zone);
    if (!zoneId) continue;

    // Paused zones are ignored and cleared from active inside tracking
    if (zone.isActive === false) {
      if (insideZoneIds.has(zoneId)) {
        insideZoneIds.delete(zoneId);
        escalatedZoneIds.delete(zoneId);
        activeBreaches = activeBreaches.filter((b) => getZoneId(b.zone) !== zoneId);
      }
      continue;
    }

    const zoneCoords = getZoneCoords(zone);
    if (!zoneCoords) continue;

    activeZoneIdSet.add(zoneId);

    const radius = Number(zone.radiusMeters) || 300;
    const dist = calculateDistanceMeters(uLat, uLng, zoneCoords[0], zoneCoords[1]);
    const entryBoundary = radius + accuracyTolerance;
    const exitBoundary = entryBoundary + EXIT_HYSTERESIS_METERS;

    const wasInside = insideZoneIds.has(zoneId);
    const isWithinEntry = dist <= entryBoundary;
    const isOutsideExit = dist > exitBoundary;

    if (isWithinEntry && !wasInside) {
      insideZoneIds.add(zoneId);

      const suppressUntil = suppressedUntilByZoneId.get(zoneId) || 0;
      const isSuppressed = nowMs < suppressUntil;

      if (!isSuppressed) {
        const entryEvent = {
          id: `geo-${nowMs}-${zoneId}-entry`,
          placeId: zoneId,
          placeName: zone.name,
          category: 'Danger Zone',
          hazardType: zone.hazardType || 'Hazard Zone',
          eventType: 'DANGER_ENTRY',
          timestamp: `Today, ${timeStr}`,
          occurredAt: new Date(nowMs).toISOString(),
          radiusMeters: radius,
          coords: [uLat, uLng],
          note: `WARNING: Entered hazard zone "${zone.name}" (${zone.hazardType || 'Hazard'}, ${radius}m radius, ±${Math.round(acc)}m accuracy). ${DWELL_DURATION_SECONDS}s safety countdown initiated.`,
          isSimulated: Boolean(isDemoMode),
        };
        newEvents.push(entryEvent);

        // Add independent breach record (supports multiple overlapping danger zones)
        const existingIdx = activeBreaches.findIndex((b) => getZoneId(b.zone) === zoneId);
        const breachRecord = {
          zone: { ...zone, id: zoneId, coords: zoneCoords, radiusMeters: radius },
          zoneId,
          accountId,
          enteredAt: timeStr,
          enteredAtMs: nowMs,
          expiresAtMs: nowMs + DWELL_DURATION_SECONDS * 1000,
          remainingSeconds: DWELL_DURATION_SECONDS,
          status: 'warning',
          isSimulated: Boolean(isDemoMode),
        };

        if (existingIdx >= 0) {
          // Do not reset an already-warning or escalated breach on re-evaluation
          if (activeBreaches[existingIdx].status === 'interrupted') {
            activeBreaches[existingIdx] = breachRecord;
          }
        } else {
          activeBreaches.push(breachRecord);
        }

        toasts.push({
          title: '⚠️ DANGER ZONE DETECTED',
          message: `Entered ${zone.name} (${zone.hazardType || 'Hazard'}). ${DWELL_DURATION_SECONDS}s safety countdown active.`,
          type: 'warning',
        });
      }
    } else if (isOutsideExit && wasInside) {
      insideZoneIds.delete(zoneId);
      escalatedZoneIds.delete(zoneId);

      const hadBreach = activeBreaches.some((b) => getZoneId(b.zone) === zoneId);
      activeBreaches = activeBreaches.filter((b) => getZoneId(b.zone) !== zoneId);

      const exitEvent = {
        id: `geo-${nowMs}-${zoneId}-exit`,
        placeId: zoneId,
        placeName: zone.name,
        category: 'Danger Zone',
        hazardType: zone.hazardType || 'Hazard Zone',
        eventType: 'DANGER_EXIT',
        timestamp: `Today, ${timeStr}`,
        occurredAt: new Date(nowMs).toISOString(),
        radiusMeters: radius,
        coords: [uLat, uLng],
        note: `Departed hazard zone "${zone.name}". ${hadBreach ? 'Pending countdown cancelled safely.' : 'Boundary exited.'}`,
        isSimulated: Boolean(isDemoMode),
      };
      newEvents.push(exitEvent);

      toasts.push({
        title: 'Departed Danger Zone',
        message: `You moved outside ${zone.name}. Safety timer cancelled.`,
        type: 'info',
      });
    } else if (wasInside && isWithinEntry) {
      // Still inside: if a breach had been marked interrupted after reload/suspension, resume or reconcile notice
      activeBreaches = activeBreaches.map((b) => {
        if (b.zoneId === zoneId && b.status === 'interrupted') {
          return {
            ...b,
            enteredAtMs: nowMs,
            expiresAtMs: nowMs + DWELL_DURATION_SECONDS * 1000,
            remainingSeconds: DWELL_DURATION_SECONDS,
            status: 'warning',
          };
        }
        return b;
      });
    }
  }

  // Prune any breaches whose danger zone was deleted
  activeBreaches = activeBreaches.filter((b) => activeZoneIdSet.has(getZoneId(b.zone)));
  for (const zid of [...insideZoneIds]) {
    if (!activeZoneIdSet.has(zid)) {
      insideZoneIds.delete(zid);
      escalatedZoneIds.delete(zid);
    }
  }

  return {
    skipped: false,
    state: {
      insideZoneIds,
      suppressedUntilByZoneId,
      escalatedZoneIds,
      activeBreaches,
    },
    newEvents,
    toasts,
  };
}

/**
 * Advance wall-clock countdowns for active danger-zone breaches.
 * Guarantees at most ONE escalation per stay per zone and protects against
 * stale triggers after tab suspension.
 */
export function tickActiveBreaches(
  prevState,
  { nowMs = Date.now(), lastTickMs = null, isDemoMode = false, isLiveTracking = true }
) {
  const activeBreaches = prevState.activeBreaches || [];
  if (activeBreaches.length === 0) {
    return { state: prevState, newEvents: [], toasts: [] };
  }

  const escalatedZoneIds = new Set(prevState.escalatedZoneIds);
  const newEvents = [];
  const toasts = [];
  const timeStr = formatClock(nowMs);
  const wasSuspended = lastTickMs != null && nowMs - lastTickMs > SUSPENSION_GAP_THRESHOLD_MS;

  const nextBreaches = activeBreaches.map((breach) => {
    if (breach.status !== 'warning') return breach;

    const zoneId = getZoneId(breach.zone);
    const zoneCoords = getZoneCoords(breach.zone);
    const radius = Number(breach.zone?.radiusMeters) || 300;
    const isStillInside = prevState.insideZoneIds.has(zoneId);

    // Guard against stale timers when user is no longer recorded inside
    if (!isStillInside) {
      return null;
    }

    // If live tracking was turned off (except explicit demo simulation test triggers), cancel rather than blindly escalate
    if (!isLiveTracking && !breach.isSimulatedTest) {
      newEvents.push({
        id: `geo-${nowMs}-${zoneId}-int`,
        placeId: zoneId,
        placeName: breach.zone.name,
        category: 'Danger Zone',
        hazardType: breach.zone.hazardType || 'Hazard Zone',
        eventType: 'COUNTDOWN_INTERRUPTED',
        timestamp: `Today, ${timeStr}`,
        occurredAt: new Date(nowMs).toISOString(),
        radiusMeters: radius,
        coords: zoneCoords,
        note: `Safety countdown cancelled for "${breach.zone.name}" because live location tracking was disabled.`,
        isSimulated: Boolean(isDemoMode),
      });
      return null;
    }

    // If browser suspended timers/geolocation across the deadline, do not fire stale escalation blindly
    if (wasSuspended && nowMs >= breach.expiresAtMs) {
      newEvents.push({
        id: `geo-${nowMs}-${zoneId}-susp`,
        placeId: zoneId,
        placeName: breach.zone.name,
        category: 'Danger Zone',
        hazardType: breach.zone.hazardType || 'Hazard Zone',
        eventType: 'COUNTDOWN_INTERRUPTED',
        timestamp: `Today, ${timeStr}`,
        occurredAt: new Date(nowMs).toISOString(),
        radiusMeters: radius,
        coords: zoneCoords,
        note: `60s countdown expired while browser tab was suspended for "${breach.zone.name}". Stale escalation cancelled — confirm safety or wait for fresh GPS fix.`,
        isSimulated: Boolean(isDemoMode),
      });
      return {
        ...breach,
        remainingSeconds: 0,
        status: 'interrupted',
      };
    }

    const remainingSeconds = Math.max(0, Math.ceil((breach.expiresAtMs - nowMs) / 1000));

    if (nowMs >= breach.expiresAtMs) {
      if (!escalatedZoneIds.has(zoneId)) {
        escalatedZoneIds.add(zoneId);
        const deliveryStatus = isDemoMode
          ? 'Simulated relay only (Demo Mode)'
          : NOTIFICATION_UNAVAILABLE_STATUS;

        newEvents.push({
          id: `geo-${nowMs}-${zoneId}-esc`,
          placeId: zoneId,
          placeName: breach.zone.name,
          category: 'Danger Zone',
          hazardType: breach.zone.hazardType || 'Hazard Zone',
          eventType: 'ESCALATION_TRIGGERED',
          timestamp: `Today, ${timeStr}`,
          occurredAt: new Date(nowMs).toISOString(),
          radiusMeters: radius,
          coords: zoneCoords,
          deliveryStatus,
          note: `AUTOMATIC ESCALATION: 60s safety timer expired without confirmation in hazard zone "${breach.zone.name}" (${breach.zone.hazardType || 'Hazard'}). ${deliveryStatus}.`,
          isSimulated: Boolean(isDemoMode),
        });

        toasts.push({
          title: 'DANGER-ZONE ESCALATION LOGGED',
          message: isDemoMode
            ? `60s expired in "${breach.zone.name}". Demo escalation logged.`
            : `60s expired in "${breach.zone.name}". Event logged; external SMS notification service unavailable.`,
          type: 'error',
        });
      }

      return {
        ...breach,
        remainingSeconds: 0,
        status: 'escalated',
      };
    }

    return {
      ...breach,
      remainingSeconds,
    };
  }).filter(Boolean);

  return {
    state: {
      ...prevState,
      escalatedZoneIds,
      activeBreaches: nextBreaches,
    },
    newEvents,
    toasts,
  };
}

/**
 * Confirm safety inside an active breach (or specific zoneId) and suppress re-alerts for 15 minutes.
 */
export function confirmBreachSafe(prevState, { zoneId, nowMs = Date.now(), isDemoMode = false }) {
  const breach = (prevState.activeBreaches || []).find((b) => getZoneId(b.zone) === zoneId);
  if (!breach) {
    return { state: prevState, newEvents: [], toasts: [] };
  }

  const suppressedUntilByZoneId = new Map(prevState.suppressedUntilByZoneId);
  suppressedUntilByZoneId.set(zoneId, nowMs + SUPPRESSION_DURATION_MS);

  const escalatedZoneIds = new Set(prevState.escalatedZoneIds);
  escalatedZoneIds.delete(zoneId);

  const nextBreaches = prevState.activeBreaches.filter((b) => getZoneId(b.zone) !== zoneId);
  const timeStr = formatClock(nowMs);

  const safeEvent = {
    id: `geo-${nowMs}-${zoneId}-safe`,
    placeId: zoneId,
    placeName: breach.zone.name,
    category: 'Danger Zone',
    hazardType: breach.zone.hazardType || 'Hazard Zone',
    eventType: 'SAFETY_CONFIRMED',
    timestamp: `Today, ${timeStr}`,
    occurredAt: new Date(nowMs).toISOString(),
    radiusMeters: Number(breach.zone.radiusMeters) || 300,
    coords: getZoneCoords(breach.zone),
    note: `User confirmed safety in hazard zone "${breach.zone.name}". Escalation suppressed for 15 minutes.`,
    isSimulated: Boolean(isDemoMode),
  };

  return {
    state: {
      ...prevState,
      suppressedUntilByZoneId,
      escalatedZoneIds,
      activeBreaches: nextBreaches,
    },
    newEvents: [safeEvent],
    toasts: [
      {
        title: 'Safety Confirmed',
        message: `You marked yourself safe in ${breach.zone.name}. Alerts paused for 15 minutes.`,
        type: 'success',
      },
    ],
  };
}

/**
 * Reconcile persisted pending breaches after a page reload or app restart.
 * Ensures cross-account isolation and prevents stale auto-escalation when live GPS
 * stopped across reload.
 */
export function reconcilePersistedBreaches(
  persistedList = [],
  { currentAccountId, nowMs = Date.now(), isDemoMode = false }
) {
  if (!Array.isArray(persistedList) || persistedList.length === 0) {
    return { breaches: [], events: [] };
  }

  const reconciled = [];
  const events = [];
  const timeStr = formatClock(nowMs);

  for (const item of persistedList) {
    if (!item || item.accountId !== currentAccountId) {
      // Strictly discard breaches belonging to any other account
      continue;
    }

    const zoneId = getZoneId(item.zone) || item.zoneId;
    if (!zoneId) continue;

    if (item.status === 'escalated') {
      reconciled.push(item);
      continue;
    }

    if (item.status === 'warning') {
      // On browser reload, watchPosition stopped and timers were lost.
      // Never auto-escalate without active foreground GPS; safely transition to 'interrupted'.
      events.push({
        id: `geo-${nowMs}-${zoneId}-reload`,
        placeId: zoneId,
        placeName: item.zone?.name || 'Danger Zone',
        category: 'Danger Zone',
        hazardType: item.zone?.hazardType || 'Hazard Zone',
        eventType: 'COUNTDOWN_INTERRUPTED',
        timestamp: `Today, ${timeStr}`,
        occurredAt: new Date(nowMs).toISOString(),
        radiusMeters: Number(item.zone?.radiusMeters) || 300,
        coords: getZoneCoords(item.zone),
        note: `Page reloaded while hazard warning was active for "${item.zone?.name || 'Danger Zone'}". Live GPS tracking paused; stale timer cancelled to avoid false escalation.`,
        isSimulated: Boolean(isDemoMode),
      });

      reconciled.push({
        ...item,
        remainingSeconds: 0,
        status: 'interrupted',
      });
    }
  }

  return { breaches: reconciled, events };
}
