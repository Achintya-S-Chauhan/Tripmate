import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import api, { getToken, setToken, removeToken } from '../services/api';
import {
  createInitialGeofenceState,
  evaluateGpsAgainstDangerZones,
  tickActiveBreaches,
  confirmBreachSafe,
  reconcilePersistedBreaches,
  getZoneId,
  DWELL_DURATION_SECONDS,
  NOTIFICATION_UNAVAILABLE_STATUS,
} from '../utils/geofenceEngine';
import {
  INITIAL_USER,
  INITIAL_SETTINGS,
  INITIAL_JOURNEYS,
  INITIAL_SAVED_PLACES,
  INITIAL_SUMMARY_STATS,
  INITIAL_RECENT_JOURNEYS,
  INITIAL_TRUSTED_CONTACTS,
  INITIAL_GEOFENCE_LOGS,
  INITIAL_DANGER_ZONES,
} from '../data/mockData';

const AppContext = createContext(null);

const STORAGE_KEYS = {
  JOURNEYS: 'tripmate_demo_journeys',
  SAVED_PLACES: 'tripmate_demo_saved_places',
  SETTINGS: 'tripmate_demo_settings',
  CHECK_INS: 'tripmate_demo_checkins',
  SOS_LOGS: 'tripmate_demo_sos_logs',
  LIVE_STATE: 'tripmate_demo_live_state',
  RECENT_JOURNEYS: 'tripmate_demo_recent_journeys',
  SUMMARY_STATS: 'tripmate_demo_summary_stats',
  TRUSTED_CONTACTS: 'tripmate_demo_trusted_contacts',
  EMERGENCY_SESSION: 'tripmate_demo_emergency_session',
  GEOFENCE_LOGS: 'tripmate_demo_geofence_logs',
  DANGER_ZONES: 'tripmate_demo_danger_zones',
  PENDING_BREACHES_PREFIX: 'tripmate_pending_breaches_',
};

const EMPTY_EMERGENCY_SESSION = {
  isActive: false,
  startedAt: null,
  startedTimestamp: null,
  elapsedSeconds: 0,
  sampleLocation: null,
  mockAlertDeliveries: [],
  medicalIceSummary: '',
};

export function AppProvider({ children }) {
  // Navigation
  const [activePage, setActivePage] = useState(() => {
    try {
      const hash = window.location.hash.replace('#', '');
      if (['landing', 'overview', 'journeys', 'trip-details', 'insights', 'safety', 'safety-map', 'saved-places', 'groups', 'settings'].includes(hash)) {
        return hash;
      }
    } catch {}
    return getToken() ? 'overview' : 'landing';
  });
  const [activeJourneyId, setActiveJourneyId] = useState(() => {
    return getToken() ? '' : 'journey-bhopal-jaipur-demo';
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  // Authentication & Cloud Sync
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!getToken());
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [isBackendConnected, setIsBackendConnected] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');

  const openAuthModal = (mode = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };
  const closeAuthModal = () => setIsAuthModalOpen(false);

  // Sync hash routing
  useEffect(() => {
    const handleHashChange = () => {
      try {
        const hash = window.location.hash.replace('#', '');
        if (['landing', 'overview', 'journeys', 'trip-details', 'insights', 'safety', 'safety-map', 'saved-places', 'groups', 'settings'].includes(hash)) {
          setActivePage(hash);
        }
      } catch {}
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    try {
      if (window.location.hash !== `#${activePage}`) {
        window.location.hash = activePage;
      }
    } catch {}
  }, [activePage]);

  // User Profile
  const [user, setUser] = useState(() => {
    return getToken()
      ? { name: 'Traveler', email: '', homeCity: 'Vidisha, Madhya Pradesh', homeCountry: 'India' }
      : INITIAL_USER;
  });

  // Settings
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!saved) return INITIAL_SETTINGS;
      const parsed = JSON.parse(saved);
      return parsed && typeof parsed === 'object' ? { ...INITIAL_SETTINGS, ...parsed } : INITIAL_SETTINGS;
    } catch {
      return INITIAL_SETTINGS;
    }
  });

  // Synchronize document root theme family & appearance
  useEffect(() => {
    const family = settings?.themeFamily || 'forest';
    const appearanceSetting = settings?.appearance || (settings?.theme === 'light' ? 'light' : 'dark');

    const resolveAppearance = () => {
      if (appearanceSetting === 'system') {
        if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
          return 'dark';
        }
        return 'light';
      }
      return appearanceSetting === 'light' ? 'light' : 'dark';
    };

    const effectiveAppearance = resolveAppearance();

    // Apply attributes to document root
    document.documentElement.setAttribute('data-theme-family', family);
    document.documentElement.setAttribute('data-appearance', effectiveAppearance);
    document.documentElement.setAttribute('data-theme', effectiveAppearance);

    if (effectiveAppearance === 'dark') {
      document.documentElement.classList.remove('light');
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }

    // Listen for system changes if system appearance is chosen
    if (appearanceSetting === 'system' && typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handleChange = (e) => {
        const sysMode = e.matches ? 'dark' : 'light';
        document.documentElement.setAttribute('data-appearance', sysMode);
        document.documentElement.setAttribute('data-theme', sysMode);
        if (sysMode === 'dark') {
          document.documentElement.classList.remove('light');
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
        }
      };
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
  }, [settings?.themeFamily, settings?.appearance, settings?.theme]);

  // Journeys
  const [journeys, setJourneys] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.JOURNEYS);
      if (!saved) return INITIAL_JOURNEYS;
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_JOURNEYS;
      return parsed;
    } catch {
      return INITIAL_JOURNEYS;
    }
  });

  // Saved Places
  const [savedPlaces, setSavedPlaces] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SAVED_PLACES);
      if (!saved) return INITIAL_SAVED_PLACES;
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_SAVED_PLACES;
    } catch {
      return INITIAL_SAVED_PLACES;
    }
  });

  // Check-ins & SOS Logs
  const [checkInLogs, setCheckInLogs] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CHECK_INS);
      if (!saved) return [
        {
          id: 'chk-1',
          timestamp: 'Today, 10:15 AM',
          location: 'Bhopal Junction, Madhya Pradesh',
          status: 'Demo Check-in',
          note: 'Boarded Pink City Express platform sector (Demo).',
          battery: '88%',
        },
      ];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [sosLogs, setSosLogs] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SOS_LOGS);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Overview Summary Statistics
  const [summaryStats, setSummaryStats] = useState(() => {
    if (getToken()) return { totalDistanceKm: 0, totalDurationHours: 0, totalCo2Kg: 0, journeysCompleted: 0 };
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SUMMARY_STATS);
      if (!saved) return INITIAL_SUMMARY_STATS;
      const parsed = JSON.parse(saved);
      return parsed && typeof parsed === 'object' ? { ...INITIAL_SUMMARY_STATS, ...parsed } : INITIAL_SUMMARY_STATS;
    } catch {
      return INITIAL_SUMMARY_STATS;
    }
  });

  // Recent Journeys Log
  const [recentJourneys, setRecentJourneys] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.RECENT_JOURNEYS);
      if (!saved) return INITIAL_RECENT_JOURNEYS;
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_RECENT_JOURNEYS;
    } catch {
      return INITIAL_RECENT_JOURNEYS;
    }
  });

  // Active / Live Journey State
  const [journeyLiveState, setJourneyLiveState] = useState(() => {
    if (getToken()) return { status: 'idle', activeSegmentIndex: 0, journeyId: null };
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LIVE_STATE);
      if (!saved) return {
        status: 'in_progress', // 'in_progress' | 'idle' | 'completed'
        startTime: '08:30 PM',
        startedDate: '2026-10-28',
        activeSegmentIndex: 0,
        elapsedMinutes: 45,
        journeyId: 'journey-bhopal-jaipur-demo',
      };
      const parsed = JSON.parse(saved);
      return parsed && typeof parsed === 'object' ? parsed : {
        status: 'in_progress',
        startTime: '08:30 PM',
        startedDate: '2026-10-28',
        activeSegmentIndex: 0,
        elapsedMinutes: 45,
        journeyId: 'journey-bhopal-jaipur-demo',
      };
    } catch {
      return {
        status: 'in_progress',
        startTime: '08:30 PM',
        startedDate: '2026-10-28',
        activeSegmentIndex: 0,
        elapsedMinutes: 45,
        journeyId: 'journey-bhopal-jaipur-demo',
      };
    }
  });

  // Trusted Contacts Management
  const [trustedContacts, setTrustedContacts] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.TRUSTED_CONTACTS);
      if (!saved) return INITIAL_TRUSTED_CONTACTS;
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_TRUSTED_CONTACTS;
    } catch {
      return INITIAL_TRUSTED_CONTACTS;
    }
  });

  // Simulated Emergency Session State (strictly Demo Mode Only)
  const DEFAULT_EMERGENCY_SESSION = {
    isActive: false,
    startedAt: null,
    startedTimestamp: null,
    elapsedSeconds: 0,
    sampleLocation: {
      name: "Bhopal Junction Railway Complex (Demo)",
      address: "Platform 1, Bhopal Junction, Madhya Pradesh",
      coords: [23.2689, 77.4126],
      accuracy: "±8m (Demo Simulation)",
      region: "Madhya Pradesh, India (Demo Mode)",
      obtained: true,
    },
    mockAlertDeliveries: [
      {
        contactId: "tc-in-1",
        name: "Ananya Sharma (Demo)",
        phone: "+91 98260 00001",
        channel: "Demo Simulation Only",
        status: "Delivered (Demo Mode Only)",
        timestamp: "Just now",
        payloadPreview: "TRIPMATE DEMO SOS: Simulated emergency alert preview at 23.2689, 77.4126 (Bhopal). No real SMS sent.",
      },
    ],
    consentedGroupsNotified: [],
    actionsPerformed: [],
    medicalIceSummary: "Blood: O+ | Regional Helpline: 112 (India ERSS) | Demo Vault",
  };

  const [emergencySession, setEmergencySession] = useState(() => {
    if (getToken()) return EMPTY_EMERGENCY_SESSION;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EMERGENCY_SESSION);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.sampleLocation) {
          if (parsed.isActive && parsed.startedTimestamp) {
            const elapsed = Math.max(0, Math.floor((Date.now() - parsed.startedTimestamp) / 1000));
            return { ...parsed, elapsedSeconds: elapsed };
          }
          return parsed;
        }
      }
      return DEFAULT_EMERGENCY_SESSION;
    } catch {
      return DEFAULT_EMERGENCY_SESSION;
    }
  });

  // Geofence Event History Logs (isolated per user account, starts clean)
  const [geofenceEventLogs, setGeofenceEventLogs] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.GEOFENCE_LOGS);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Purge any legacy demo geofence events for authenticated accounts
  useEffect(() => {
    if (isAuthenticated) {
      setGeofenceEventLogs((prev) =>
        prev.filter((log) => {
          const note = (log.note || '').toLowerCase();
          const name = (log.placeName || '').toLowerCase();
          return !log.isSimulated && !note.includes('kyoto') && !name.includes('kyoto') && !note.includes('japan');
        })
      );
    }
  }, [isAuthenticated, user?._id]);

  // Monitored Danger Zones (account-isolated: authenticated accounts start clean from DB)
  const [dangerZones, setDangerZones] = useState(() => {
    if (getToken()) return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.DANGER_ZONES);
      if (!saved) return INITIAL_DANGER_ZONES;
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : INITIAL_DANGER_ZONES;
    } catch {
      return INITIAL_DANGER_ZONES;
    }
  });

  // Active Danger Zone Breaches & Live GPS Tracking State
  const [activeDangerBreaches, setActiveDangerBreaches] = useState([]);
  const activeDangerBreach = activeDangerBreaches[0] || null;
  const geofenceRuntimeRef = useRef(createInitialGeofenceState());
  const lastTickMsRef = useRef(null);
  const lastToastRecordRef = useRef({ key: '', time: 0 });

  const [liveGpsState, setLiveGpsState] = useState({
    isTracking: false,
    gpsStatus: 'idle',
    liveGps: null,
    gpsError: null,
  });
  const [trackingResetNonce, setTrackingResetNonce] = useState(0);

  // Accidental Activation Confirmation Modal State
  const [isSosConfirmOpen, setIsSosConfirmOpen] = useState(false);

  // Emergency SOS Modal / Timer State
  const [isSosModalOpen, setIsSosModalOpen] = useState(false);
  const [sosCountdown, setSosCountdown] = useState(null); // null or number (5 to 0)
  const [sosActive, setSosActive] = useState(false);

  // Travel Groups & Real In-App Notifications State (Authenticated Users Only)
  const [travelGroups, setTravelGroups] = useState([]);
  const [pendingGroupInvites, setPendingGroupInvites] = useState([]);
  const [groupNotifications, setGroupNotifications] = useState([]);
  const [lastSafetyEventsSync, setLastSafetyEventsSync] = useState(null);

  // Toast notifications
  const [toasts, setToasts] = useState([]);

  const getCurrentAccountId = useCallback(() => {
    if (isAuthenticated && (user?._id || user?.id)) {
      return String(user._id || user.id);
    }
    if (isDemoMode) return 'demo';
    return 'guest';
  }, [isAuthenticated, user?._id, user?.id, isDemoMode]);

  const persistPendingBreaches = useCallback((breaches, accountIdOverride = null) => {
    const accId = accountIdOverride || getCurrentAccountId();
    try {
      const key = `${STORAGE_KEYS.PENDING_BREACHES_PREFIX}${accId}`;
      if (!breaches || breaches.length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(breaches));
      }
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [getCurrentAccountId]);

  const persistGeofenceEvents = useCallback(async (events = []) => {
    if (!Array.isArray(events) || events.length === 0) return;

    setGeofenceEventLogs((prev) => {
      const existingIds = new Set(prev.map((e) => e.id || e._id));
      const fresh = events.filter((e) => !existingIds.has(e.id));
      if (fresh.length === 0) return prev;
      return [...fresh.reverse(), ...prev];
    });

    if (isAuthenticated && isBackendConnected) {
      for (const evt of events) {
        if (evt.isSimulated) continue;
        try {
          await api.geofenceEvents.create({
            placeId: evt.placeId,
            placeName: evt.placeName,
            category: evt.category,
            hazardType: evt.hazardType,
            eventType: evt.eventType,
            timestamp: evt.timestamp,
            radiusMeters: evt.radiusMeters,
            coords: evt.coords,
            note: evt.note,
            deliveryStatus: evt.deliveryStatus || '',
          });

          // Broadcast safety events ONLY to Travel Groups where caller explicitly opted in
          if (['DANGER_ENTRY', 'ESCALATION_TRIGGERED'].includes(evt.eventType)) {
            api.groups
              .broadcastSafetyEvent({
                severity: evt.eventType === 'ESCALATION_TRIGGERED' ? 'escalation' : 'warning',
                zoneName: evt.placeName,
                hazardType: evt.hazardType,
                note: evt.note,
                coords: evt.coords,
              })
              .catch(() => {});
          }
        } catch (err) {
          console.warn('Failed to persist geofence event to DB:', err.message);
        }
      }
      setLastSafetyEventsSync(new Date().toISOString());
    }
  }, [isAuthenticated, isBackendConnected]);

  // Sync to local storage (only in guest/demo mode for seed collections, strictly account-scoped otherwise)
  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.JOURNEYS, JSON.stringify(journeys));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [journeys, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.SAVED_PLACES, JSON.stringify(savedPlaces));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [savedPlaces, isAuthenticated]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [settings]);

  useEffect(() => {
    const accId = getCurrentAccountId();
    try {
      const key = isAuthenticated ? `tripmate_checkins_${accId}` : STORAGE_KEYS.CHECK_INS;
      localStorage.setItem(key, JSON.stringify(checkInLogs));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [checkInLogs, isAuthenticated, getCurrentAccountId]);

  useEffect(() => {
    const accId = getCurrentAccountId();
    try {
      const key = isAuthenticated ? `tripmate_sos_logs_${accId}` : STORAGE_KEYS.SOS_LOGS;
      localStorage.setItem(key, JSON.stringify(sosLogs));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [sosLogs, isAuthenticated, getCurrentAccountId]);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.SUMMARY_STATS, JSON.stringify(summaryStats));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [summaryStats, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.RECENT_JOURNEYS, JSON.stringify(recentJourneys));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [recentJourneys, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.LIVE_STATE, JSON.stringify(journeyLiveState));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [journeyLiveState, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.TRUSTED_CONTACTS, JSON.stringify(trustedContacts));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [trustedContacts, isAuthenticated]);

  useEffect(() => {
    const accId = getCurrentAccountId();
    try {
      const key = isAuthenticated ? `tripmate_emergency_session_${accId}` : STORAGE_KEYS.EMERGENCY_SESSION;
      localStorage.setItem(key, JSON.stringify(emergencySession));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [emergencySession, isAuthenticated, getCurrentAccountId]);

  useEffect(() => {
    if (isAuthenticated && !user?._id && !user?.id) return;
    const accId = getCurrentAccountId();
    try {
      const key = isAuthenticated ? `tripmate_geofence_logs_${accId}` : STORAGE_KEYS.GEOFENCE_LOGS;
      localStorage.setItem(key, JSON.stringify(geofenceEventLogs));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [geofenceEventLogs, isAuthenticated, user?._id, user?.id, getCurrentAccountId]);

  useEffect(() => {
    if (isAuthenticated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.DANGER_ZONES, JSON.stringify(dangerZones));
    } catch (e) {
      console.warn('LocalStorage save failed', e);
    }
  }, [dangerZones, isAuthenticated]);

  // 60-second Wall-Clock Safety Countdown Timer & Visibility Suspension Reconciliation
  const hasActiveWarningBreach = activeDangerBreaches.some((b) => b.status === 'warning');

  useEffect(() => {
    if (!hasActiveWarningBreach) {
      lastTickMsRef.current = null;
      return;
    }

    lastTickMsRef.current = Date.now();

    const runTick = () => {
      const nowMs = Date.now();
      const result = tickActiveBreaches(geofenceRuntimeRef.current, {
        nowMs,
        lastTickMs: lastTickMsRef.current,
        isDemoMode,
        isLiveTracking: liveGpsState.isTracking,
      });
      lastTickMsRef.current = nowMs;

      geofenceRuntimeRef.current = result.state;
      setActiveDangerBreaches(result.state.activeBreaches);
      persistPendingBreaches(result.state.activeBreaches);

      if (result.newEvents.length > 0) {
        persistGeofenceEvents(result.newEvents);
      }
      if (result.toasts.length > 0) {
        const t = result.toasts[0];
        addToast(t.title, t.message, t.type);
      }
    };

    const interval = setInterval(runTick, 1000);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        runTick();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [hasActiveWarningBreach, isDemoMode, liveGpsState.isTracking, persistPendingBreaches, persistGeofenceEvents]);

  // Live ticking timer for SIMULATED EMERGENCY SESSION
  useEffect(() => {
    let interval = null;
    if (emergencySession.isActive && emergencySession.startedTimestamp) {
      interval = setInterval(() => {
        const now = Date.now();
        const elapsed = Math.max(0, Math.floor((now - emergencySession.startedTimestamp) / 1000));
        setEmergencySession((prev) => ({
          ...prev,
          elapsedSeconds: elapsed,
        }));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [emergencySession.isActive, emergencySession.startedTimestamp]);

  // Keyboard shortcut for Cmd+K search modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Toast handler with deduplication and sensible single-item cap (3s auto-dismiss)
  const addToast = (title, message, type = 'info') => {
    const now = Date.now();
    const key = `${title}__${message}`;
    // Deduplicate identical notifications emitted within 3000ms
    if (lastToastRecordRef.current.key === key && now - lastToastRecordRef.current.time < 3000) {
      return;
    }
    lastToastRecordRef.current = { key, time: now };

    const id = 't-' + now + '-' + Math.random().toString(36).substring(2, 6);
    // Sensible cap: maximum 1 active toast at a time
    setToasts([{ id, title, message, type }]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  };

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Helper to reset all in-memory safety/tracking state across auth transitions
  const resetRuntimeSafetyState = useCallback((clearStoredPendingForAcc = null) => {
    geofenceRuntimeRef.current = createInitialGeofenceState();
    lastTickMsRef.current = null;
    setActiveDangerBreaches([]);
    setLiveGpsState({
      isTracking: false,
      gpsStatus: 'idle',
      liveGps: null,
      gpsError: null,
    });
    setTrackingResetNonce((n) => n + 1);
    setIsSosConfirmOpen(false);
    setIsSosModalOpen(false);
    setSosCountdown(null);
    setSosActive(false);

    if (clearStoredPendingForAcc) {
      try {
        localStorage.removeItem(`${STORAGE_KEYS.PENDING_BREACHES_PREFIX}${clearStoredPendingForAcc}`);
      } catch {}
    }
  }, []);

  // Backend & Cloud Data Synchronization
  const fetchGroupInbox = useCallback(async () => {
    if (!getToken()) return;
    try {
      const [groupsRes, notifRes] = await Promise.all([
        api.groups.getAll().catch(() => null),
        api.groups.getNotifications().catch(() => null),
      ]);
      if (groupsRes && Array.isArray(groupsRes.groups)) {
        setTravelGroups(groupsRes.groups);
        setPendingGroupInvites(Array.isArray(groupsRes.pendingInvitations) ? groupsRes.pendingInvitations : []);
      }
      if (notifRes && Array.isArray(notifRes.notifications)) {
        setGroupNotifications(notifRes.notifications);
      }
    } catch {}
  }, []);

  // Adaptive background polling for real Travel Group invites & in-app notifications (every 15s when signed in)
  useEffect(() => {
    if (!isAuthenticated || !isBackendConnected) return;
    const timer = setInterval(() => {
      fetchGroupInbox();
    }, 15000);
    return () => clearInterval(timer);
  }, [isAuthenticated, isBackendConnected, fetchGroupInbox]);

  const refreshGeofenceEvents = useCallback(async () => {
    if (!isAuthenticated || !isBackendConnected) {
      setLastSafetyEventsSync(new Date().toISOString());
      return;
    }
    try {
      const eventsRes = await api.geofenceEvents.getAll();
      if (Array.isArray(eventsRes?.events)) {
        setGeofenceEventLogs(eventsRes.events);
        setLastSafetyEventsSync(new Date().toISOString());
      }
    } catch {}
  }, [isAuthenticated, isBackendConnected]);

  const fetchCloudData = useCallback(async (explicitAccountId = null) => {
    try {
      const [journeysRes, placesRes, contactsRes, dangerZonesRes, eventsRes, groupsRes, notifRes] = await Promise.all([
        api.journeys.getAll().catch(() => null),
        api.savedPlaces.getAll().catch(() => null),
        api.trustedContacts.getAll().catch(() => null),
        api.dangerZones.getAll().catch(() => null),
        api.geofenceEvents.getAll().catch(() => null),
        api.groups.getAll().catch(() => null),
        api.groups.getNotifications().catch(() => null),
      ]);

      if (Array.isArray(journeysRes?.journeys)) {
        setJourneys(journeysRes.journeys);

        // Check if user has an actively underway journey in Atlas
        const inProgressJourney = journeysRes.journeys.find(
          (j) => j.status === 'In Progress' || j.status === 'in_progress' || j.status === 'Active'
        );

        if (inProgressJourney) {
          const jId = inProgressJourney.id || inProgressJourney._id;
          setActiveJourneyId(jId);
          const segments = inProgressJourney.segments || inProgressJourney.travelSegments || [];
          const activeIdx = segments.findIndex(
            (s) => s.status === 'In Progress' || s.status === 'in_progress'
          );
          setJourneyLiveState({
            status: 'in_progress',
            startTime: segments[0]?.startTime || '09:00 AM',
            startedDate: inProgressJourney.travelDate || inProgressJourney.startDate || new Date().toISOString().split('T')[0],
            activeSegmentIndex: activeIdx >= 0 ? activeIdx : 0,
            elapsedMinutes: 30,
            journeyId: jId,
          });
        } else if (journeysRes.journeys.length > 0) {
          setActiveJourneyId(journeysRes.journeys[0].id || journeysRes.journeys[0]._id);
          // Set live tracking to idle if no journey is actually in progress
          setJourneyLiveState((prev) => {
            if (prev?.status === 'in_progress') {
              const matched = journeysRes.journeys.find((j) => (j.id || j._id) === prev.journeyId);
              if (!matched || (matched.status !== 'In Progress' && matched.status !== 'in_progress' && matched.status !== 'Active')) {
                return { status: 'idle', activeSegmentIndex: 0, journeyId: null };
              }
            }
            return prev;
          });
        } else {
          setActiveJourneyId('');
          setJourneyLiveState({ status: 'idle', activeSegmentIndex: 0, journeyId: null });
        }
      }
      if (Array.isArray(placesRes?.places)) {
        setSavedPlaces(placesRes.places);
      }
      if (Array.isArray(contactsRes?.contacts)) {
        setTrustedContacts(contactsRes.contacts);
      }
      if (Array.isArray(dangerZonesRes?.dangerZones)) {
        const normalizedZones = dangerZonesRes.dangerZones.map((z) => ({
          ...z,
          id: z.id || z._id,
          coords: z.coords || [z.lat, z.lng],
        }));
        setDangerZones(normalizedZones);
      }

      const accId = explicitAccountId || (user?._id || user?.id ? String(user._id || user.id) : null);

      if (Array.isArray(eventsRes?.events)) {
        setGeofenceEventLogs(eventsRes.events);
        setLastSafetyEventsSync(new Date().toISOString());
      } else if (accId) {
        try {
          const savedLogs = localStorage.getItem(`tripmate_geofence_logs_${accId}`);
          setGeofenceEventLogs(savedLogs ? JSON.parse(savedLogs) : []);
        } catch {
          setGeofenceEventLogs([]);
        }
      }

      if (groupsRes && Array.isArray(groupsRes.groups)) {
        setTravelGroups(groupsRes.groups);
        setPendingGroupInvites(Array.isArray(groupsRes.pendingInvitations) ? groupsRes.pendingInvitations : []);
      }
      if (notifRes && Array.isArray(notifRes.notifications)) {
        setGroupNotifications(notifRes.notifications);
      }

      if (accId) {
        try {
          const savedCheckins = localStorage.getItem(`tripmate_checkins_${accId}`);
          setCheckInLogs(savedCheckins ? JSON.parse(savedCheckins) : []);
          const savedSos = localStorage.getItem(`tripmate_sos_logs_${accId}`);
          setSosLogs(savedSos ? JSON.parse(savedSos) : []);

          // Reconcile any interrupted pending breach from page reload for THIS account only
          const rawPending = localStorage.getItem(`${STORAGE_KEYS.PENDING_BREACHES_PREFIX}${accId}`);
          if (rawPending) {
            const parsedPending = JSON.parse(rawPending);
            const { breaches, events } = reconcilePersistedBreaches(parsedPending, {
              currentAccountId: accId,
              nowMs: Date.now(),
              isDemoMode: false,
            });
            geofenceRuntimeRef.current = {
              ...createInitialGeofenceState(),
              activeBreaches: breaches,
            };
            setActiveDangerBreaches(breaches);
            persistPendingBreaches(breaches, accId);
            if (events.length > 0) {
              setGeofenceEventLogs((prev) => [...events, ...prev]);
            }
          }
        } catch {}
      }
    } catch (err) {
      console.warn('⚠️ [TripMate] Cloud data sync error:', err.message);
    }
  }, [user?._id, user?.id, persistPendingBreaches]);

  // Health check & session verification on startup
  useEffect(() => {
    let mounted = true;

    api.health
      .check()
      .then((healthRes) => {
        if (!mounted) return;
        const dbConnected = healthRes?.database?.isConnected ?? true;
        setIsBackendConnected(dbConnected);

        if (!dbConnected) {
          addToast(
            'Database Disconnected',
            'Backend server is reachable, but MongoDB is disconnected. Please start local MongoDB.',
            'warning'
          );
        }

        // If a JWT token exists in localStorage, verify session
        const token = getToken();
        if (token) {
          api.auth
            .getMe()
            .then((res) => {
              if (!mounted) return;
              if (res.user) {
                setUser(res.user);
                setIsAuthenticated(true);
                setIsDemoMode(false);
                const accId = String(res.user._id || res.user.id || '');
                fetchCloudData(accId);
              }
            })
            .catch(() => {
              if (!mounted) return;
              removeToken();
              resetRuntimeSafetyState();
              setIsAuthenticated(false);
              setActivePage('landing');
            });
        }
      })
      .catch(() => {
        if (!mounted) return;
        setIsBackendConnected(false);
      });

    const handleAuthExpired = () => {
      const currentAcc = getCurrentAccountId();
      resetRuntimeSafetyState(currentAcc);
      setIsAuthenticated(false);
      setIsDemoMode(false);
      setDangerZones([]);
      setGeofenceEventLogs([]);
      setEmergencySession(EMPTY_EMERGENCY_SESSION);
      setActivePage('landing');
      addToast('Session Expired', 'Your cloud session expired. Please sign in again.', 'warning');
    };
    window.addEventListener('tripmate:auth-expired', handleAuthExpired);

    return () => {
      mounted = false;
      window.removeEventListener('tripmate:auth-expired', handleAuthExpired);
    };
  }, [fetchCloudData, resetRuntimeSafetyState, getCurrentAccountId]);

  // Auth Action Handlers
  const loginUser = async (email, password) => {
    setIsAuthLoading(true);
    try {
      const res = await api.auth.login({ email, password });
      if (res.token) {
        const previousAcc = getCurrentAccountId();
        resetRuntimeSafetyState(previousAcc);
        setToken(res.token);
        setUser(res.user);
        setIsAuthenticated(true);
        setIsDemoMode(false);
        // Reset local safety and geofence logs to isolate user account
        setCheckInLogs([]);
        setSosLogs([]);
        setGeofenceEventLogs([]);
        setDangerZones([]);
        setEmergencySession(EMPTY_EMERGENCY_SESSION);
        const nextAcc = String(res.user._id || res.user.id || '');
        await fetchCloudData(nextAcc);
        setActivePage('overview');
        return res;
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  const registerUser = async (formData) => {
    setIsAuthLoading(true);
    try {
      const res = await api.auth.register(formData);
      if (res.token) {
        const previousAcc = getCurrentAccountId();
        resetRuntimeSafetyState(previousAcc);
        setToken(res.token);
        setUser(res.user);
        setIsAuthenticated(true);
        setIsDemoMode(false);
        // Reset local safety and geofence logs to isolate user account
        setCheckInLogs([]);
        setSosLogs([]);
        setGeofenceEventLogs([]);
        setDangerZones([]);
        setEmergencySession(EMPTY_EMERGENCY_SESSION);
        const nextAcc = String(res.user._id || res.user.id || '');
        await fetchCloudData(nextAcc);
        setActivePage('overview');
        return res;
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  const logoutUser = () => {
    const currentAcc = getCurrentAccountId();
    // Privacy-first: explicitly stop group location sharing on backend before clearing JWT token
    if (isAuthenticated && isBackendConnected) {
      api.groups.stopAllLocationSharing().catch(() => {});
    }
    api.auth.logout();
    resetRuntimeSafetyState(currentAcc);
    setIsAuthenticated(false);
    setIsDemoMode(false);
    setUser({ name: 'Traveler', email: '', homeCity: 'Vidisha, Madhya Pradesh', homeCountry: 'India' });
    setJourneys([]);
    setSavedPlaces([]);
    setTrustedContacts([]);
    setDangerZones([]);
    setTravelGroups([]);
    setPendingGroupInvites([]);
    setGroupNotifications([]);
    setLastSafetyEventsSync(null);
    setSummaryStats({ totalDistanceKm: 0, totalDurationHours: 0, totalCo2Kg: 0, journeysCompleted: 0 });
    setRecentJourneys([]);
    setCheckInLogs([]);
    setSosLogs([]);
    setGeofenceEventLogs([]);
    setEmergencySession(EMPTY_EMERGENCY_SESSION);
    setJourneyLiveState({ status: 'idle', activeSegmentIndex: 0, journeyId: null });
    setActiveJourneyId('');
    setActivePage('landing');
    try {
      localStorage.removeItem(STORAGE_KEYS.CHECK_INS);
      localStorage.removeItem(STORAGE_KEYS.SOS_LOGS);
      localStorage.removeItem(STORAGE_KEYS.EMERGENCY_SESSION);
      localStorage.removeItem(STORAGE_KEYS.LIVE_STATE);
      localStorage.removeItem(STORAGE_KEYS.GEOFENCE_LOGS);
      localStorage.removeItem(`${STORAGE_KEYS.PENDING_BREACHES_PREFIX}${currentAcc}`);
    } catch {}
    addToast('Signed Out', 'You have been signed out of your cloud account.', 'info');
  };

  // Explicit Guest Demo Mode initialization
  const enterDemoMode = () => {
    resetRuntimeSafetyState();
    setIsDemoMode(true);
    setIsAuthenticated(false);
    setUser(INITIAL_USER);
    setJourneys(INITIAL_JOURNEYS);
    setSavedPlaces(INITIAL_SAVED_PLACES);
    setTrustedContacts(INITIAL_TRUSTED_CONTACTS);
    setDangerZones(INITIAL_DANGER_ZONES);
    setGeofenceEventLogs(INITIAL_GEOFENCE_LOGS);
    setEmergencySession(DEFAULT_EMERGENCY_SESSION);
    setSummaryStats(INITIAL_SUMMARY_STATS);
    setRecentJourneys(INITIAL_RECENT_JOURNEYS);
    setTravelGroups([]);
    setPendingGroupInvites([]);
    setGroupNotifications([]);
    setCheckInLogs([
      {
        id: 'chk-1',
        timestamp: 'Today, 10:15 AM',
        location: 'Bhopal Junction, Madhya Pradesh',
        status: 'Demo Check-in',
        note: 'Boarded Pink City Express platform sector (Demo).',
        battery: '88%',
      },
    ]);
    setActiveJourneyId('journey-bhopal-jaipur-demo');
    setJourneyLiveState({
      status: 'in_progress',
      startTime: '08:30 PM',
      startedDate: '2026-10-28',
      activeSegmentIndex: 0,
      elapsedMinutes: 45,
      journeyId: 'journey-bhopal-jaipur-demo',
    });
    setActivePage('overview');
  };

  // Active journey helper
  const activeJourney =
    journeys.find((j) => (j.id || j._id) === activeJourneyId) || journeys[0] || null;

  const navigateToJourney = (journeyId) => {
    setActiveJourneyId(journeyId);
    setActivePage('trip-details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Itinerary & Packing updates
  const togglePackingItem = async (journeyId, itemId) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const updatedList = (journey.packingList || []).map((item) =>
      item.id === itemId || item._id === itemId ? { ...item, checked: !item.checked } : item
    );

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, packingList: updatedList } : j))
    );

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { packingList: updatedList });
      } catch (e) {
        console.warn('Backend packing update failed', e.message);
      }
    }
  };

  const addPackingItem = async (journeyId, itemData) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const newItem = {
      id: 'pk-' + Date.now(),
      item: itemData.item,
      category: itemData.category || 'Gear',
      checked: false,
      mandatory: Boolean(itemData.mandatory),
    };
    const updatedList = [...(journey.packingList || []), newItem];

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, packingList: updatedList } : j))
    );
    addToast('Packing Item Added', `${itemData.item} added to trip packing list.`, 'success');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { packingList: updatedList });
      } catch (e) {
        console.warn('Backend packing item add failed', e.message);
      }
    }
  };

  const toggleItineraryItem = async (journeyId, dayNumber, itemIndex) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const updatedDays = (journey.itineraryDays || []).map((d) => {
      if (d.day !== dayNumber) return d;
      const updatedItems = [...d.items];
      updatedItems[itemIndex] = {
        ...updatedItems[itemIndex],
        done: !updatedItems[itemIndex].done,
      };
      return { ...d, items: updatedItems };
    });

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, itineraryDays: updatedDays } : j))
    );

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { itineraryDays: updatedDays });
      } catch (e) {
        console.warn('Backend itinerary toggle failed', e.message);
      }
    }
  };

  const addExpenseToJourney = async (journeyId, expenseData) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const amountVal = parseFloat(expenseData.amount) || 0;
    const newExpense = {
      id: 'exp-' + Date.now(),
      title: expenseData.title || 'Trip Expense',
      amount: amountVal,
      originalAmount: amountVal,
      currency: expenseData.currency || journey.currency || settings.currency || 'USD',
      originalCurrency: expenseData.currency || journey.currency || settings.currency || 'USD',
      category: expenseData.category || 'Other',
      date: expenseData.date || new Date().toISOString().split('T')[0],
      linkedType: expenseData.linkedType || 'none',
      linkedId: expenseData.linkedId || null,
      notes: expenseData.notes || '',
      receiptUrl: expenseData.receiptUrl || '',
    };
    const updatedExpenses = [newExpense, ...(journey.expenses || [])];
    const updatedSpent = parseFloat(((journey.spent || 0) + amountVal).toFixed(2));

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, expenses: updatedExpenses, spent: updatedSpent } : j))
    );
    addToast('Expense Recorded', `${newExpense.currency} ${newExpense.amount} added under ${newExpense.category}.`, 'success');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { expenses: updatedExpenses, spent: updatedSpent });
      } catch (e) {
        console.warn('Backend expense add failed', e.message);
      }
    }
  };

  const deleteExpenseFromJourney = async (journeyId, expenseId) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const target = (journey.expenses || []).find((e) => e.id === expenseId || e._id === expenseId);
    const updatedExpenses = (journey.expenses || []).filter((e) => e.id !== expenseId && e._id !== expenseId);
    const updatedSpent = Math.max(0, parseFloat(((journey.spent || 0) - (target?.amount || 0)).toFixed(2)));

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, expenses: updatedExpenses, spent: updatedSpent } : j))
    );
    addToast('Expense Removed', 'Expense record was removed.', 'info');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { expenses: updatedExpenses, spent: updatedSpent });
      } catch (e) {
        console.warn('Backend expense delete failed', e.message);
      }
    }
  };

  // Accommodation / Stays handlers
  const addStayToJourney = async (journeyId, stayData) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const newStay = {
      id: 'stay-' + Date.now(),
      name: stayData.name || 'Lodging Stay',
      propertyType: stayData.propertyType || 'hotel',
      address: stayData.address || '',
      coords: stayData.coords || undefined,
      checkInDate: stayData.checkInDate || journey.startDate || '',
      checkInTime: stayData.checkInTime || '14:00',
      checkOutDate: stayData.checkOutDate || journey.endDate || '',
      checkOutTime: stayData.checkOutTime || '11:00',
      nights: parseInt(stayData.nights, 10) || 1,
      totalPrice: parseFloat(stayData.totalPrice) || 0,
      currency: stayData.currency || journey.currency || settings.currency || 'USD',
      bookingStatus: stayData.bookingStatus || 'planned',
      bookingUrl: stayData.bookingUrl || '',
      confirmationNumber: stayData.confirmationNumber || '',
      phone: stayData.phone || '',
      notes: stayData.notes || '',
      source: stayData.source || 'manual',
    };
    const updatedStays = [...(journey.stays || []), newStay];

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, stays: updatedStays } : j))
    );
    addToast('Stay Added', `Added ${newStay.name} to accommodations.`, 'success');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { stays: updatedStays });
      } catch (e) {
        console.warn('Backend stay add failed', e.message);
      }
    }
  };

  const deleteStayFromJourney = async (journeyId, stayId) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const updatedStays = (journey.stays || []).filter((s) => s.id !== stayId && s._id !== stayId);

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, stays: updatedStays } : j))
    );
    addToast('Stay Removed', 'Accommodation record removed.', 'info');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { stays: updatedStays });
      } catch (e) {
        console.warn('Backend stay delete failed', e.message);
      }
    }
  };

  // Places & Activities handlers
  const addPlaceToJourney = async (journeyId, placeData) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const newPlace = {
      id: 'place-' + Date.now(),
      title: placeData.title,
      category: placeData.category || 'attraction',
      address: placeData.address || '',
      coords: placeData.coords || undefined,
      day: parseInt(placeData.day, 10) || 1,
      visitDate: placeData.visitDate || journey.startDate || '',
      visitTime: placeData.visitTime || '',
      notes: placeData.notes || '',
      visited: false,
      source: placeData.source || 'manual',
    };
    const updatedPlaces = [...(journey.places || []), newPlace];

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, places: updatedPlaces } : j))
    );
    addToast('Place Added', `Added "${newPlace.title}" to itinerary places.`, 'success');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { places: updatedPlaces });
      } catch (e) {
        console.warn('Backend place add failed', e.message);
      }
    }
  };

  const addSavedPlaceToTrip = async (savedPlace, targetJourneyId) => {
    const journey = journeys.find((j) => (j.id || j._id) === targetJourneyId);
    if (!journey || !savedPlace) return null;

    const catRaw = (savedPlace.category || '').toLowerCase();
    const mappedCat = catRaw.includes('rest') || catRaw.includes('din')
      ? 'restaurant'
      : catRaw.includes('shop')
      ? 'shopping'
      : catRaw.includes('transit') || catRaw.includes('check') || catRaw.includes('hotel')
      ? 'other'
      : 'attraction';

    const existingTripPlaces = journey.places || [];
    const duplicateInTrip = existingTripPlaces.some(
      (p) => (p.title || '').trim().toLowerCase() === (savedPlace.name || '').trim().toLowerCase()
    );
    if (duplicateInTrip) {
      addToast('Already in Trip', `"${savedPlace.name}" is already linked in "${journey.title}".`, 'info');
      return journey;
    }

    await addPlaceToJourney(targetJourneyId, {
      title: savedPlace.name,
      category: mappedCat,
      address: savedPlace.address || `${savedPlace.city || ''}${savedPlace.country ? `, ${savedPlace.country}` : ''}`,
      coords: savedPlace.coords || (savedPlace.lat != null && savedPlace.lng != null ? [savedPlace.lat, savedPlace.lng] : undefined),
      notes: savedPlace.notes || '',
      source: savedPlace.source || 'saved_place',
    });

    const spId = savedPlace.id || savedPlace._id;
    const jTitle = journey.title || 'Selected Trip';
    if (spId) {
      await editSavedPlace(spId, { tripId: targetJourneyId, tripTitle: jTitle }).catch(() => {});
    }
    return journey;
  };

  const togglePlaceVisited = async (journeyId, placeId) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const updatedPlaces = (journey.places || []).map((p) => {
      if (p.id === placeId || p._id === placeId) {
        return { ...p, visited: !p.visited };
      }
      return p;
    });

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, places: updatedPlaces } : j))
    );

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { places: updatedPlaces });
      } catch (e) {
        console.warn('Backend place toggle failed', e.message);
      }
    }
  };

  const deletePlaceFromJourney = async (journeyId, placeId) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const updatedPlaces = (journey.places || []).filter((p) => p.id !== placeId && p._id !== placeId);

    setJourneys((prev) =>
      prev.map((j) => (j.id === journeyId || j._id === journeyId ? { ...j, places: updatedPlaces } : j))
    );
    addToast('Place Removed', 'Place removed from itinerary.', 'info');

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(journeyId, { places: updatedPlaces });
      } catch (e) {
        console.warn('Backend place delete failed', e.message);
      }
    }
  };

  // Duplicate Journey
  const duplicateJourney = async (journeyId) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.journeys.duplicate(journeyId);
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) => [cloudJ, ...prev]);
          setActiveJourneyId(cloudJ.id);
          addToast('Trip Duplicated', `"${cloudJ.title}" ready to plan.`, 'success');
          return cloudJ;
        }
      } catch (err) {
        console.error('Backend duplicate failed:', err);
        addToast('Duplicate Failed', err.message || 'Could not duplicate trip.', 'error');
      }
    }

    const original = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!original) return;
    const duplicated = {
      ...JSON.parse(JSON.stringify(original)),
      id: `trip-${Date.now()}`,
      title: `${original.title} (Copy)`,
      status: 'Draft',
      createdAt: new Date().toISOString(),
    };

    setJourneys((prev) => [duplicated, ...prev]);
    setActiveJourneyId(duplicated.id);
    addToast('Trip Duplicated', `"${duplicated.title}" ready to plan.`, 'success');
    return duplicated;
  };

  // Update User Preferences
  const updateUserSettings = async (newSettings, { silent = false } = {}) => {
    const merged = { ...settings, ...newSettings };
    setSettings(merged);
    setUser((prev) => ({ ...prev, settings: merged }));
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(merged));
    } catch {}

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.auth.updateProfile({ settings: merged });
        if (!silent) {
          addToast('Preferences Synced', 'Updated regional formatting and travel settings.', 'success');
        }
      } catch (err) {
        console.warn('Backend settings update failed:', err);
      }
    } else {
      if (!silent) {
        addToast('Preferences Saved', 'Updated local display settings.', 'info');
      }
    }
  };

  // Helper to recalculate journey distance, duration and CO2 totals
  const calculateJourneyTotals = (segments = []) => {
    // Deduplicate distinct segments by signature so route distance is never multiplied by duplicate records
    const seen = new Set();
    const distinct = [];
    for (const s of segments) {
      if (!s) continue;
      const origin = (s.origin || s.from || '').trim().toLowerCase();
      const destination = (s.destination || s.to || '').trim().toLowerCase();
      const mode = (s.transportMode || s.mode || s.type || '').trim().toLowerCase();
      const dist = parseFloat(s.distanceKm) || 0;
      const key = `${origin}-->${destination}::${mode}::${dist.toFixed(1)}`;
      if (!seen.has(key)) {
        seen.add(key);
        distinct.push(s);
      }
    }

    const totalDistanceKm = parseFloat(
      distinct.reduce((acc, s) => acc + (parseFloat(s.distanceKm) || 0), 0).toFixed(1)
    );
    const totalDurationMinutes = distinct.reduce(
      (acc, s) => acc + (parseInt(s.durationMinutes, 10) || 0),
      0
    );
    const estimatedCo2Kg = parseFloat(
      distinct.reduce((acc, s) => acc + (parseFloat(s.co2SavedKg) || 0), 0).toFixed(1)
    );
    return { totalDistanceKm, totalDurationMinutes, estimatedCo2Kg };
  };

  // Create new journey with structured trip chain support
  const createJourney = async (journeyData) => {
    // If authenticated, persist to backend
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.journeys.create(journeyData);
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) => [cloudJ, ...prev]);
          setActiveJourneyId(cloudJ.id);
          setActivePage('trip-details');
          addToast('Saved to Database', `"${cloudJ.title}" synced to your cloud account.`, 'success');
          try { confetti({ particleCount: 50, spread: 60, origin: { y: 0.8 } }); } catch {}
          return cloudJ;
        }
      } catch (err) {
        console.error('Backend journey create failed:', err);
        addToast('Journey Creation Failed', err.message || 'Could not save journey to cloud.', 'error');
        throw err;
      }
    }

    const origin = journeyData.origin || 'City Departure Point';
    const destination = journeyData.destination || 'Destination Point';
    const finalTitle = journeyData.title && journeyData.title.trim() ? journeyData.title.trim() : `${origin} ➔ ${destination}`;
    const newId = (journeyData.destination || 'trip').toLowerCase().replace(/[^a-z0-9]/g, '-') + '-' + Date.now();
    const startDate = journeyData.startDate || journeyData.travelDate || '';
    const endDate = journeyData.endDate || '';
    const isUndated = Boolean(journeyData.isUndated || (!startDate && !endDate));
    const mode = journeyData.primaryTransportMode || 'Multi-Modal';
    const status = journeyData.status || 'Upcoming';

    // Start with explicitly passed segments, or clean empty array for new trips
    const initialSegments = Array.isArray(journeyData.segments || journeyData.initialSegments)
      ? (journeyData.segments || journeyData.initialSegments)
      : [];

    const totals = calculateJourneyTotals(initialSegments);

    const newJourney = {
      id: newId,
      title: finalTitle,
      origin: origin,
      destination: destination,
      travelDate: startDate || '',
      startDate: startDate || '',
      endDate: endDate || '',
      isUndated: isUndated,
      currentDay: 1,
      totalDays: 1,
      status: status,
      countryCode: journeyData.countryCode || 'INT',
      currency: journeyData.currency || settings.currency || 'USD',
      primaryTransportMode: mode,
      transitTypes: ['multi-modal'],
      totalDistanceKm: totals.totalDistanceKm,
      totalDurationMinutes: totals.totalDurationMinutes,
      estimatedCo2Kg: totals.estimatedCo2Kg,
      isDemoData: false,
      coverImage: journeyData.coverImage || 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=1200&q=80',
      summary: journeyData.summary || '',
      notes: journeyData.notes || '',
      budget: parseFloat(journeyData.budget) || 0,
      spent: 0,
      center: journeyData.center || [20, 0],
      zoom: 12,
      waypoints: Array.isArray(journeyData.waypoints) ? journeyData.waypoints : [],
      routeGeometry: Array.isArray(journeyData.routeGeometry) ? journeyData.routeGeometry : [],
      segments: initialSegments,
      travelSegments: initialSegments,
      stays: Array.isArray(journeyData.stays) ? journeyData.stays : [],
      places: Array.isArray(journeyData.places) ? journeyData.places : [],
      itineraryDays: [],
      packingList: [],
      expenses: [],
    };

    setJourneys((prev) => [newJourney, ...prev]);
    setActiveJourneyId(newId);
    setActivePage('trip-details');
    addToast('Journey Created!', `"${newJourney.title}" added to your trip chains.`, 'success');

    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.8 },
      });
    } catch {}
  };

  // Edit Journey metadata
  const editJourney = async (journeyId, updatedData) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.journeys.update(journeyId, updatedData);
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) =>
            prev.map((j) => (j.id === journeyId || j._id === journeyId ? cloudJ : j))
          );
          addToast('Saved to Database', 'Your trip chain details were saved successfully.', 'success');
          return cloudJ;
        }
      } catch (err) {
        console.error('Backend journey update failed:', err);
        addToast('Journey Update Failed', err.message || 'Could not save changes to cloud.', 'error');
        throw err;
      }
    }

    setJourneys((prev) =>
      prev.map((j) => {
        if (j.id !== journeyId && j._id !== journeyId) return j;
        const updated = {
          ...j,
          ...updatedData,
          title: updatedData.title || j.title,
          origin: updatedData.origin !== undefined ? updatedData.origin : j.origin,
          destination: updatedData.destination || j.destination,
          travelDate: updatedData.travelDate || j.travelDate || updatedData.startDate || j.startDate,
          startDate: updatedData.travelDate || updatedData.startDate || j.startDate,
          status: updatedData.status || j.status,
          primaryTransportMode: updatedData.primaryTransportMode || j.primaryTransportMode,
          summary: updatedData.summary !== undefined ? updatedData.summary : j.summary,
        };
        return updated;
      })
    );
    addToast('Journey Updated', 'Your trip chain details were saved successfully.', 'success');
  };

  // Delete Journey
  const deleteJourney = async (journeyId) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.delete(journeyId);
      } catch (err) {
        console.error('Backend journey delete failed:', err);
        addToast('Journey Delete Failed', err.message || 'Could not delete journey from cloud.', 'error');
        throw err;
      }
    }

    const target = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    setJourneys((prev) => {
      const nextList = prev.filter((j) => j.id !== journeyId && j._id !== journeyId);
      if (activeJourneyId === journeyId) {
        setActiveJourneyId(nextList[0]?.id || nextList[0]?._id || '');
      }
      return nextList;
    });
    addToast('Journey Deleted', `"${target?.title || 'Journey'}" was removed from your library.`, 'info');
  };

  // Add Segment to Journey
  const addSegmentToJourney = async (journeyId, segmentData) => {
    const originStr = segmentData.origin || segmentData.from || 'Origin';
    const destStr = segmentData.destination || segmentData.to || 'Destination';
    const dist = parseFloat(segmentData.distanceKm) || 0;
    const dur = parseInt(segmentData.durationMinutes, 10) || 0;
    const mode = segmentData.transportMode || segmentData.mode || 'Walking';
    const type = segmentData.type || segmentData.modeType || 'walking';
    const isStop = segmentData.isStop !== undefined ? segmentData.isStop : (type === 'cafe_stop' || type === 'activity');
    const co2Saved = segmentData.co2SavedKg !== undefined 
      ? parseFloat(segmentData.co2SavedKg) 
      : parseFloat((dist * (type === 'walking' || type === 'bicycle' ? 0.21 : 0.14)).toFixed(1));

    // Prevent duplicate legs from being added to the same journey
    const targetJourney = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (targetJourney) {
      const existing = targetJourney.segments || targetJourney.travelSegments || [];
      const newOrigin = originStr.trim().toLowerCase();
      const newDest = destStr.trim().toLowerCase();
      const newMode = (mode || type).trim().toLowerCase();

      const isDuplicate = existing.some((s) => {
        const o = (s.origin || s.from || '').trim().toLowerCase();
        const d = (s.destination || s.to || '').trim().toLowerCase();
        const m = (s.transportMode || s.mode || s.type || '').trim().toLowerCase();
        const sDist = parseFloat(s.distanceKm) || 0;
        return o === newOrigin && d === newDest && (m === newMode || Math.abs(sDist - dist) < 0.1);
      });

      if (isDuplicate) {
        addToast('Leg Already in Itinerary', `"${originStr} ➔ ${destStr}" is already part of this itinerary.`, 'info');
        return targetJourney;
      }
    }

    if (isAuthenticated && isBackendConnected) {
      try {
        const payload = {
          title: segmentData.title || `${mode} Leg`,
          origin: segmentData.origin || segmentData.from || 'Origin',
          destination: segmentData.destination || segmentData.to || 'Destination',
          type,
          mode,
          transportMode: mode,
          distanceKm: dist,
          durationMinutes: dur,
          startTime: segmentData.startTime || '10:00 AM',
          endTime: segmentData.endTime || (dur > 0 ? '10:30 AM' : '10:00 AM'),
          transitLine: segmentData.transitLine || null,
          co2SavedKg: co2Saved,
          isStop,
          notes: segmentData.notes || '',
          status: segmentData.status || 'Scheduled',
        };
        const res = await api.journeys.addSegment(journeyId, payload);
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) => prev.map((j) => (j.id === journeyId || j._id === journeyId ? cloudJ : j)));
          addToast('Saved to Database', `Added leg: ${payload.origin} ➔ ${payload.destination}.`, 'success');
          return cloudJ;
        }
      } catch (err) {
        console.error('Failed to add segment on backend:', err);
        addToast('Segment Add Failed', err.message || 'Could not add segment on server.', 'error');
        throw err;
      }
    }

    setJourneys((prev) =>
      prev.map((journey) => {
        if (journey.id !== journeyId && journey._id !== journeyId) return journey;
        const currentSegments = journey.segments || journey.travelSegments || [];
        const newOrder = currentSegments.length + 1;
        const newSeg = {
          id: 'seg-' + Date.now(),
          order: newOrder,
          type: type,
          modeType: type,
          mode: mode,
          transportMode: mode,
          title: segmentData.title || `${mode} Leg`,
          from: segmentData.origin || segmentData.from || 'Origin',
          origin: segmentData.origin || segmentData.from || 'Origin',
          to: segmentData.destination || segmentData.to || 'Destination',
          destination: segmentData.destination || segmentData.to || 'Destination',
          distanceKm: dist,
          distanceMi: parseFloat((dist * 0.621371).toFixed(1)),
          durationMinutes: dur,
          duration: dur > 0 ? `${dur}m` : '0m',
          startTime: segmentData.startTime || '10:00 AM',
          endTime: segmentData.endTime || (dur > 0 ? '10:30 AM' : '10:00 AM'),
          transitLine: segmentData.transitLine || null,
          co2SavedKg: co2Saved,
          isStop: isStop,
          notes: segmentData.notes || '',
          status: segmentData.status || 'Scheduled',
          telemetry: 'Demo Simulated Segment • Added by User',
        };

        const updatedSegments = [...currentSegments, newSeg];
        const totals = calculateJourneyTotals(updatedSegments);

        return {
          ...journey,
          segments: updatedSegments,
          travelSegments: updatedSegments,
          totalDistanceKm: totals.totalDistanceKm,
          totalDurationMinutes: totals.totalDurationMinutes,
          estimatedCo2Kg: totals.estimatedCo2Kg,
        };
      })
    );

    addToast('Segment Added', `Added leg: ${segmentData.origin} ➔ ${segmentData.destination}.`, 'success');
  };

  // Edit Segment in Journey
  const editSegmentInJourney = async (journeyId, segmentId, updatedData) => {
    const dist = parseFloat(updatedData.distanceKm) || 0;
    const dur = parseInt(updatedData.durationMinutes, 10) || 0;
    const mode = updatedData.transportMode || updatedData.mode || 'Walking';
    const type = updatedData.type || updatedData.modeType || 'walking';
    const isStop = updatedData.isStop !== undefined ? updatedData.isStop : (type === 'cafe_stop' || type === 'activity');

    if (isAuthenticated && isBackendConnected) {
      try {
        const payload = {
          ...updatedData,
          type,
          mode,
          transportMode: mode,
          distanceKm: dist,
          durationMinutes: dur,
          isStop,
        };
        const res = await api.journeys.updateSegment(journeyId, segmentId, payload);
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) => prev.map((j) => (j.id === journeyId || j._id === journeyId ? cloudJ : j)));
          addToast('Saved to Database', 'Segment in trip chain successfully modified.', 'success');
          return cloudJ;
        }
      } catch (err) {
        console.error('Failed to update segment on backend:', err);
        addToast('Segment Update Failed', err.message || 'Could not update segment on server.', 'error');
        throw err;
      }
    }

    setJourneys((prev) =>
      prev.map((journey) => {
        if (journey.id !== journeyId && journey._id !== journeyId) return journey;
        const currentSegments = journey.segments || journey.travelSegments || [];
        const updatedSegments = currentSegments.map((s) => {
          if (s.id !== segmentId && s._id !== segmentId) return s;
          const co2Saved = updatedData.co2SavedKg !== undefined
            ? parseFloat(updatedData.co2SavedKg)
            : parseFloat((dist * (type === 'walking' || type === 'bicycle' ? 0.21 : 0.14)).toFixed(1));

          return {
            ...s,
            ...updatedData,
            type: type,
            modeType: type,
            mode: mode,
            transportMode: mode,
            title: updatedData.title || s.title,
            from: updatedData.origin || updatedData.from || s.from,
            origin: updatedData.origin || updatedData.from || s.origin,
            to: updatedData.destination || updatedData.to || s.to,
            destination: updatedData.destination || updatedData.to || s.destination,
            distanceKm: dist,
            distanceMi: parseFloat((dist * 0.621371).toFixed(1)),
            durationMinutes: dur,
            duration: dur > 0 ? `${dur}m` : '0m',
            startTime: updatedData.startTime || s.startTime,
            endTime: updatedData.endTime || s.endTime,
            transitLine: updatedData.transitLine !== undefined ? updatedData.transitLine : s.transitLine,
            notes: updatedData.notes !== undefined ? updatedData.notes : s.notes,
            status: updatedData.status || s.status,
            co2SavedKg: co2Saved,
            isStop: isStop,
          };
        });

        const totals = calculateJourneyTotals(updatedSegments);

        return {
          ...journey,
          segments: updatedSegments,
          travelSegments: updatedSegments,
          totalDistanceKm: totals.totalDistanceKm,
          totalDurationMinutes: totals.totalDurationMinutes,
          estimatedCo2Kg: totals.estimatedCo2Kg,
        };
      })
    );

    addToast('Segment Updated', 'Segment in trip chain successfully modified.', 'success');
  };

  // Delete Segment from Journey
  const deleteSegmentFromJourney = async (journeyId, segmentId) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.journeys.deleteSegment(journeyId, segmentId);
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) => prev.map((j) => (j.id === journeyId || j._id === journeyId ? cloudJ : j)));
          addToast('Saved to Database', 'Segment removed and trip chain re-ordered.', 'info');
          return cloudJ;
        }
      } catch (err) {
        console.error('Failed to delete segment on backend:', err);
        addToast('Segment Delete Failed', err.message || 'Could not remove segment from server.', 'error');
        throw err;
      }
    }

    setJourneys((prev) =>
      prev.map((journey) => {
        if (journey.id !== journeyId && journey._id !== journeyId) return journey;
        const currentSegments = journey.segments || journey.travelSegments || [];
        const filtered = currentSegments.filter((s) => s.id !== segmentId && s._id !== segmentId);
        const reindexed = filtered.map((s, idx) => ({ ...s, order: idx + 1 }));
        const totals = calculateJourneyTotals(reindexed);

        return {
          ...journey,
          segments: reindexed,
          travelSegments: reindexed,
          totalDistanceKm: totals.totalDistanceKm,
          totalDurationMinutes: totals.totalDurationMinutes,
          estimatedCo2Kg: totals.estimatedCo2Kg,
        };
      })
    );

    addToast('Segment Removed', 'Segment removed and trip chain re-ordered.', 'info');
  };

  // Reorder Segment in Journey
  const reorderSegmentInJourney = async (journeyId, segmentId, direction) => {
    const journey = journeys.find((j) => j.id === journeyId || j._id === journeyId);
    if (!journey) return;
    const currentSegments = [...(journey.segments || journey.travelSegments || [])];
    const index = currentSegments.findIndex((s) => s.id === segmentId || s._id === segmentId);
    if (index === -1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentSegments.length) return;

    const temp = currentSegments[index];
    currentSegments[index] = currentSegments[targetIndex];
    currentSegments[targetIndex] = temp;

    const reindexed = currentSegments.map((s, idx) => ({ ...s, order: idx + 1 }));

    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.journeys.update(journeyId, { segments: reindexed });
        if (res.journey) {
          const cloudJ = { ...res.journey, id: res.journey.id || res.journey._id };
          setJourneys((prev) => prev.map((j) => (j.id === journeyId || j._id === journeyId ? cloudJ : j)));
          addToast('Saved to Database', `Segment moved ${direction} and saved to cloud.`, 'info');
          return cloudJ;
        }
      } catch (err) {
        console.error('Failed to save reordered segments to cloud:', err);
        addToast('Reorder Failed', err.message || 'Could not update segment order on server.', 'error');
        throw err;
      }
    }

    setJourneys((prev) =>
      prev.map((j) => {
        if (j.id !== journeyId && j._id !== journeyId) return j;
        return {
          ...j,
          segments: reindexed,
          travelSegments: reindexed,
        };
      })
    );

    addToast('Trip Chain Reordered', `Segment moved ${direction}.`, 'info');
  };

  // Saved places handlers
  const toggleSavedPlace = async (placeId) => {
    const target = savedPlaces.find((p) => p.id === placeId || p._id === placeId);
    const nextState = target ? !target.isMustVisit : true;

    if (isAuthenticated && isBackendConnected) {
      try {
        const idToUpdate = target?._id || target?.id || placeId;
        const res = await api.savedPlaces.update(idToUpdate, { isMustVisit: nextState });
        if (res.place) {
          const cloudP = { ...res.place, id: res.place.id || res.place._id, coords: [res.place.lat, res.place.lng] };
          setSavedPlaces((prev) =>
            prev.map((p) => (p.id === placeId || p._id === placeId ? cloudP : p))
          );
          addToast(
            nextState ? 'Marked as Must-Visit' : 'Removed from Must-Visit',
            target?.name || 'Saved Place',
            'info'
          );
          return;
        }
      } catch (err) {
        console.error('Failed to toggle saved place on cloud:', err);
        addToast('Update Failed', err.message || 'Could not update place on server.', 'error');
        return;
      }
    }

    setSavedPlaces((prev) =>
      prev.map((p) => {
        if (p.id !== placeId && p._id !== placeId) return p;
        addToast(
          nextState ? 'Marked as Must-Visit' : 'Removed from Must-Visit',
          p.name,
          'info'
        );
        return { ...p, isMustVisit: nextState };
      })
    );
  };

  const addSavedPlace = async (newPlaceData) => {
    const resolvedType =
      newPlaceData.placeType === 'safe_zone' || newPlaceData.isSafeZone === true
        ? 'safe_zone'
        : 'saved_place';
    if (isAuthenticated && isBackendConnected) {
      try {
        const payload = {
          name: newPlaceData.name,
          category: newPlaceData.category || (resolvedType === 'safe_zone' ? 'Checkpoint' : 'Tourist Attraction'),
          placeType: resolvedType,
          source: newPlaceData.source || 'manual',
          externalId: newPlaceData.externalId || '',
          tripId: newPlaceData.tripId || '',
          tripTitle: newPlaceData.tripTitle || '',
          isSafeZone: resolvedType === 'safe_zone',
          city: newPlaceData.city || user?.homeCity || 'Vidisha',
          country: newPlaceData.country || user?.homeCountry || 'India',
          address: newPlaceData.address || '',
          rating: parseFloat(newPlaceData.rating) || 4.6,
          hours: newPlaceData.hours || 'Standard Hours',
          tags: newPlaceData.tags,
          notes: newPlaceData.notes || '',
          radiusMeters: parseInt(newPlaceData.radiusMeters, 10) || 250,
          lat: newPlaceData.coords ? newPlaceData.coords[0] : (parseFloat(newPlaceData.lat) || 23.5251),
          lng: newPlaceData.coords ? newPlaceData.coords[1] : (parseFloat(newPlaceData.lng) || 77.8081),
          imageUrl: newPlaceData.imageUrl,
          isMustVisit: Boolean(newPlaceData.isMustVisit),
        };
        const res = await api.savedPlaces.create(payload);
        if (res.place) {
          const cloudP = { ...res.place, id: res.place.id || res.place._id, coords: [res.place.lat, res.place.lng] };
          setSavedPlaces((prev) => [cloudP, ...prev]);
          addToast(
            'Saved to Database',
            `${resolvedType === 'safe_zone' ? 'Safe Zone' : 'Bookmark'} "${cloudP.name}" saved to your account.`,
            'success'
          );
          return cloudP;
        }
      } catch (err) {
        console.error('Backend place create failed:', err);
        addToast('Save Failed', err.message || 'Could not save place to server.', err.status === 409 ? 'info' : 'error');
        throw err;
      }
    }

    const newLat = newPlaceData.coords ? newPlaceData.coords[0] : (parseFloat(newPlaceData.lat) || 23.5251);
    const newLng = newPlaceData.coords ? newPlaceData.coords[1] : (parseFloat(newPlaceData.lng) || 77.8081);
    const isDuplicate = savedPlaces.some((p) => {
      if ((p.placeType || (p.isSafeZone ? 'safe_zone' : 'saved_place')) !== resolvedType) return false;
      if (newPlaceData.externalId && p.externalId && p.externalId === String(newPlaceData.externalId)) return true;
      const sameName = p.name?.trim().toLowerCase() === newPlaceData.name?.trim().toLowerCase();
      const closeCoords = Math.abs((p.lat ?? p.coords?.[0] ?? 0) - newLat) < 0.001 && Math.abs((p.lng ?? p.coords?.[1] ?? 0) - newLng) < 0.001;
      return sameName && closeCoords;
    });
    if (isDuplicate) {
      addToast('Already Saved', `"${newPlaceData.name}" is already in your collection.`, 'info');
      return null;
    }

    const newPlace = {
      id: (resolvedType === 'safe_zone' ? 'sz-' : 'sp-') + Date.now(),
      name: newPlaceData.name,
      category: newPlaceData.category || (resolvedType === 'safe_zone' ? 'Checkpoint' : 'Tourist Attraction'),
      placeType: resolvedType,
      source: newPlaceData.source || 'manual',
      externalId: newPlaceData.externalId || '',
      city: newPlaceData.city || user?.homeCity || 'Vidisha',
      country: newPlaceData.country || user?.homeCountry || 'India',
      address: newPlaceData.address || 'Address provided by traveler',
      rating: parseFloat(newPlaceData.rating) || 4.6,
      reviewsCount: 1,
      tags: Array.isArray(newPlaceData.tags)
        ? newPlaceData.tags
        : typeof newPlaceData.tags === 'string'
        ? newPlaceData.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [resolvedType === 'safe_zone' ? 'Safe Haven' : 'Saved Bookmark'],
      hours: newPlaceData.hours || 'Standard Hours',
      coords: [newLat, newLng],
      lat: newLat,
      lng: newLng,
      radiusMeters: parseInt(newPlaceData.radiusMeters, 10) || 250,
      isSafeZone: resolvedType === 'safe_zone',
      currentStatus: 'outside',
      notes: newPlaceData.notes || '',
      imageUrl: newPlaceData.imageUrl || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=600&q=80',
      tripId: newPlaceData.tripId || '',
      tripTitle: newPlaceData.tripTitle || '',
      isMustVisit: newPlaceData.isMustVisit !== undefined ? newPlaceData.isMustVisit : true,
    };
    setSavedPlaces((prev) => [newPlace, ...prev]);
    addToast(
      resolvedType === 'safe_zone' ? 'Safe Zone Created' : 'Place Saved',
      `${newPlace.name} added cleanly.`,
      'success'
    );
    return newPlace;
  };

  const editSavedPlace = async (placeId, updatedData) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const payload = { ...updatedData };
        if (updatedData.coords && Array.isArray(updatedData.coords)) {
          payload.lat = updatedData.coords[0];
          payload.lng = updatedData.coords[1];
        }
        const res = await api.savedPlaces.update(placeId, payload);
        if (res.place) {
          const cloudP = { ...res.place, id: res.place.id || res.place._id, coords: [res.place.lat, res.place.lng] };
          setSavedPlaces((prev) =>
            prev.map((p) => (p.id === placeId || p._id === placeId ? cloudP : p))
          );
          addToast('Saved to Database', 'Geofence parameters updated successfully on cloud.', 'success');
          return cloudP;
        }
      } catch (err) {
        console.error('Backend place update failed:', err);
        addToast('Update Failed', err.message || 'Could not update place on server.', 'error');
        throw err;
      }
    }

    setSavedPlaces((prev) =>
      prev.map((p) => {
        if (p.id !== placeId && p._id !== placeId) return p;
        return {
          ...p,
          ...updatedData,
          radiusMeters: updatedData.radiusMeters ? parseInt(updatedData.radiusMeters, 10) : p.radiusMeters,
        };
      })
    );
    addToast('Safe Zone Updated', 'Geofence parameters updated successfully.', 'success');
  };

  const removeSavedPlace = async (placeId) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        await api.savedPlaces.delete(placeId);
      } catch (err) {
        console.error('Backend place delete failed:', err);
        addToast('Delete Failed', err.message || 'Could not delete place from server.', 'error');
        throw err;
      }
    }

    const place = savedPlaces.find((p) => p.id === placeId || p._id === placeId);
    setSavedPlaces((prev) => prev.filter((p) => p.id !== placeId && p._id !== placeId));
    addToast('Safe Zone Removed', `${place?.name || 'Place'} removed from safe zones.`, 'info');
  };

  // Trusted Contact Management (CRUD)
  const addTrustedContact = async (contactData) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.trustedContacts.create(contactData);
        if (res.contact) {
          const cloudC = { ...res.contact, id: res.contact.id || res.contact._id };
          setTrustedContacts((prev) => [...prev, cloudC]);
          addToast('Saved to Database', `${cloudC.name} added to cloud ICE contacts.`, 'success');
          return cloudC;
        }
      } catch (err) {
        console.error('Backend contact sync error:', err);
        addToast('Save Failed', err.message || 'Could not save contact to server.', 'error');
        throw err;
      }
    }

    const newContact = {
      id: 'tc-' + Date.now(),
      name: contactData.name.trim(),
      relation: contactData.relation?.trim() || 'Emergency Contact',
      phone: contactData.phone.trim(),
      email: contactData.email?.trim() || '',
      notifyOnSos: contactData.notifyOnSos !== undefined ? contactData.notifyOnSos : true,
      status: 'Verified Contact',
      channels: ['Simulated SMS'],
    };

    setTrustedContacts((prev) => [...prev, newContact]);
    addToast('Contact Added', `${newContact.name} added to trusted emergency contacts.`, 'success');
  };

  const editTrustedContact = async (id, updatedData) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.trustedContacts.update(id, updatedData);
        if (res.contact) {
          const cloudC = { ...res.contact, id: res.contact.id || res.contact._id };
          setTrustedContacts((prev) =>
            prev.map((c) => (c.id === id || c._id === id ? cloudC : c))
          );
          addToast('Saved to Database', 'Emergency contact details were saved on cloud.', 'success');
          return cloudC;
        }
      } catch (err) {
        console.error('Backend contact update error:', err);
        addToast('Update Failed', err.message || 'Could not update contact on server.', 'error');
        throw err;
      }
    }

    setTrustedContacts((prev) =>
      prev.map((c) => {
        if (c.id !== id && c._id !== id) return c;
        return {
          ...c,
          ...updatedData,
          name: updatedData.name !== undefined ? updatedData.name.trim() : c.name,
          phone: updatedData.phone !== undefined ? updatedData.phone.trim() : c.phone,
          relation: updatedData.relation !== undefined ? updatedData.relation.trim() : c.relation,
          email: updatedData.email !== undefined ? updatedData.email.trim() : c.email,
        };
      })
    );
    addToast('Contact Updated', 'Emergency contact details were saved.', 'success');
  };

  const removeTrustedContact = async (id) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        await api.trustedContacts.delete(id);
      } catch (err) {
        console.error('Backend contact delete error:', err);
        addToast('Delete Failed', err.message || 'Could not delete contact from server.', 'error');
        throw err;
      }
    }

    const target = trustedContacts.find((c) => c.id === id || c._id === id);
    setTrustedContacts((prev) => prev.filter((c) => c.id !== id && c._id !== id));
    addToast('Contact Removed', `${target?.name || 'Contact'} removed from trusted contacts.`, 'info');
  };

  // Geofence Simulation: Simulate Entry / Simulate Exit
  const simulateGeofenceEvent = (placeId, eventType = 'ENTRY') => {
    const place = savedPlaces.find((p) => p.id === placeId);
    if (!place) return;

    // Toggle current status in saved places list
    setSavedPlaces((prev) =>
      prev.map((p) => {
        if (p.id === placeId) {
          return {
            ...p,
            currentStatus: eventType === 'ENTRY' ? 'inside' : 'outside',
          };
        }
        return p;
      })
    );

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isEntry = eventType === 'ENTRY';

    const newLog = {
      id: 'geo-' + Date.now(),
      placeId: place.id,
      placeName: place.name,
      category: place.category || 'Safe Zone',
      eventType: eventType,
      timestamp: `Today, ${timeStr}`,
      radiusMeters: place.radiusMeters || 250,
      coords: place.coords || [23.5251, 77.8081],
      note: `Simulated Geofence Trigger: ${
        isEntry ? 'Crossed safe boundary inward' : 'Departed designated boundary'
      } for ${place.name} (${place.radiusMeters || 250}m perimeter).`,
      isSimulated: true,
    };

    setGeofenceEventLogs((prev) => [newLog, ...prev]);

    addToast(
      `Geofence ${isEntry ? 'Entry' : 'Exit'} (Simulated)`,
      `${isEntry ? 'Entered safe boundary of' : 'Departed from'} ${place.name} (${place.radiusMeters || 250}m radius).`,
      isEntry ? 'success' : 'info'
    );
  };

  const clearGeofenceEventLogs = async () => {
    setGeofenceEventLogs([]);
    if (isAuthenticated && isBackendConnected) {
      try {
        await api.geofenceEvents.clearAll();
      } catch (err) {
        console.warn('Failed to clear cloud geofence history:', err.message);
      }
    }
    addToast('Event History Cleared', 'Geofence event history cleared.', 'info');
  };

  // Safety Check-in Ping (local / simulated log)
  const sendSafetyCheckInPing = (customNote = '') => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const hasLiveGps = Boolean(liveGpsState.isTracking && liveGpsState.liveGps?.coords);
    const locationName = hasLiveGps
      ? `${liveGpsState.liveGps.lat.toFixed(4)}, ${liveGpsState.liveGps.lng.toFixed(4)} (Live GPS)`
      : activeJourney?.currentLocation?.name || (user?.homeCity ? `${user.homeCity}` : 'Location unavailable');

    const newPing = {
      id: 'chk-' + Date.now(),
      timestamp: `Today, ${timeStr}`,
      location: locationName,
      status: isDemoMode ? 'Safe & Verified (Demo)' : 'Check-in Logged Locally (No SMS Gateway)',
      note: customNote || (isDemoMode ? 'Automated safety confirmation (demo mode).' : 'Local safety check-in recorded.'),
      battery: isDemoMode ? '91%' : 'Not reported',
    };

    setCheckInLogs((prev) => [newPing, ...prev]);
    addToast(
      isDemoMode ? 'Check-in Broadcast Sent (Simulated)' : 'Safety Check-In Logged',
      isDemoMode
        ? `Demo contacts notified that you are safe at ${locationName}.`
        : `Safety check-in recorded locally for ${locationName}. External notification service unavailable.`,
      isDemoMode ? 'success' : 'info'
    );

    try {
      confetti({
        particleCount: 40,
        spread: 50,
        origin: { y: 0.6 },
      });
    } catch {}
  };

  // SOS Accidental Activation Prevention & Session Management
  const openSosConfirmation = () => {
    setIsSosConfirmOpen(true);
  };

  const closeSosConfirmation = () => {
    setIsSosConfirmOpen(false);
  };

  const startEmergencySession = (bypassCountdown = false) => {
    setIsSosConfirmOpen(false);

    if (bypassCountdown) {
      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const hasLiveGps = Boolean(liveGpsState.isTracking && liveGpsState.liveGps?.coords);

      const sampleLoc = isDemoMode
        ? {
            name: activeJourney?.currentLocation?.name || 'Bhopal Junction Railway Complex (Demo)',
            address: 'Platform 1, Bhopal Junction, Madhya Pradesh',
            coords: activeJourney?.currentLocation?.coords || [23.2689, 77.4126],
            accuracy: '±8m (Demo Simulation)',
            region: 'Madhya Pradesh, India (Demo Mode)',
            obtained: true,
          }
        : hasLiveGps
        ? {
            name: 'Live Device GPS Fix',
            address: `${user?.homeCity || ''}${user?.homeCountry ? `, ${user.homeCountry}` : ''}`.replace(/^, /, '') || 'Foreground Browser Geolocation',
            coords: liveGpsState.liveGps.coords,
            accuracy: `±${liveGpsState.liveGps.accuracy}m (Foreground Browser GPS)`,
            region: user?.homeCountry || 'India',
            obtained: true,
          }
        : {
            name: 'Live GPS Position Not Acquired',
            address: 'Enable Live GPS on the map to capture device coordinates.',
            coords: null,
            accuracy: 'Unavailable (Live GPS not active)',
            region: user?.homeCountry || 'India',
            obtained: false,
          };

      const activeContacts = trustedContacts.filter((c) => c.notifyOnSos !== false);
      const isDemo = isDemoMode;

      let deliveries = [];
      if (isDemo) {
        deliveries = [
          {
            contactId: 'demo-1',
            name: 'Primary Contact (Demo Simulation)',
            phone: '+91 98765 43210',
            relation: 'Family',
            channel: 'Simulated SMS Relay',
            status: 'Delivered (Demo Mode Only)',
            timestamp: 'Just now',
            payloadPreview: `TRIPMATE DEMO SOS: Distress broadcast simulation for ${user?.name || 'Traveler'} at ${sampleLoc.name}. [DEMO SIMULATION ONLY]`,
          },
        ];
      } else if (activeContacts.length > 0) {
        deliveries = activeContacts.map((c) => ({
          contactId: c.id || c._id,
          name: c.name,
          phone: c.phone,
          relation: c.relation,
          channel: 'SMS Gateway',
          status: NOTIFICATION_UNAVAILABLE_STATUS,
          timestamp: 'Just now',
          payloadPreview: `TRIPMATE SOS LOG: ${user?.name || 'Traveler'} activated SOS (${sampleLoc.coords ? sampleLoc.coords.join(', ') : 'GPS unavailable'}). Notification service unavailable — contact directly via phone/112.`,
        }));
      } else {
        deliveries = [
          {
            contactId: 'none',
            name: 'No Trusted Contacts Configured',
            phone: 'N/A',
            relation: 'Alert Service',
            channel: 'Internal Notice',
            status: 'Not sent — no contacts configured',
            timestamp: 'Just now',
            payloadPreview: 'No emergency contacts have been added to your profile. Please add contacts in the Safety Center.',
          },
        ];
      }

      const optedInGroups = travelGroups.filter((g) => g.myPrivacy?.shareSafetyEventsWithGroup === true);
      const actionsPerformed = [
        'Recorded SOS_ACTIVATED in local safety session log',
        sampleLoc.obtained
          ? `Captured GPS coordinates (${sampleLoc.coords[0].toFixed(4)}, ${sampleLoc.coords[1].toFixed(4)})`
          : 'Foreground Live GPS not acquired (no location permissions or tracking off)',
        isAuthenticated && isBackendConnected
          ? 'Saved SOS safety event to MongoDB account log'
          : 'Running in offline / local demo sandbox mode',
        optedInGroups.length > 0 && isAuthenticated && isBackendConnected
          ? `Posted in-app SOS notice to ${optedInGroups.length} opted-in Travel Group${optedInGroups.length === 1 ? '' : 's'}`
          : 'No external SMS or push gateway configured (direct dialing required)',
      ];

      setEmergencySession({
        isActive: true,
        startedAt: timeStr,
        startedTimestamp: Date.now(),
        elapsedSeconds: 0,
        sampleLocation: sampleLoc,
        mockAlertDeliveries: deliveries,
        consentedGroupsNotified: optedInGroups.map((g) => ({
          id: g.id,
          name: g.name,
          memberCount: g.members?.length || 1,
        })),
        actionsPerformed,
        medicalIceSummary: isDemo
          ? 'Blood: O+ | Emergency Helpline: 112 (India ERSS) | Demo Vault'
          : `Regional Emergency Helpline: ${user?.homeCountry === 'India' ? '112 (India ERSS)' : 'Local Emergency Dispatch'}`,
      });

      const newSosLog = {
        id: 'sos-' + Date.now(),
        eventType: 'SOS_ACTIVATED',
        timestamp: `Today, ${timeStr}`,
        type: isDemo ? 'DEMO EMERGENCY SOS BROADCAST' : 'SOS_ACTIVATED',
        location: sampleLoc.coords ? `${sampleLoc.name} (${sampleLoc.coords.join(', ')})` : sampleLoc.name,
        contactsAlerted: deliveries.map((d) => `${d.name} (${d.phone}) - ${d.status}`),
        status: isDemo ? 'Demo Emergency Session Running' : 'SOS Active (External Notification Unavailable)',
      };

      setSosLogs((prev) => [newSosLog, ...prev]);

      // Record SOS_ACTIVATED as a distinct safety event type (separate from danger-zone ESCALATION_TRIGGERED)
      persistGeofenceEvents([
        {
          id: `sos-evt-${Date.now()}`,
          placeId: 'sos-manual',
          placeName: sampleLoc.name,
          category: 'Emergency SOS',
          eventType: 'SOS_ACTIVATED',
          timestamp: `Today, ${timeStr}`,
          occurredAt: new Date().toISOString(),
          radiusMeters: 0,
          coords: sampleLoc.coords || undefined,
          deliveryStatus: isDemo ? 'Demo Simulation' : NOTIFICATION_UNAVAILABLE_STATUS,
          note: `Manual SOS activation by user (${sampleLoc.coords ? `${sampleLoc.coords[0].toFixed(4)}, ${sampleLoc.coords[1].toFixed(4)}` : 'Location unavailable'}). ${isDemo ? 'Demo mode.' : NOTIFICATION_UNAVAILABLE_STATUS}`,
          isSimulated: Boolean(isDemo),
        },
      ]);

      setIsSosModalOpen(false);
      setSosCountdown(null);
      setSosActive(true);

      addToast(
        isDemo ? 'DEMO EMERGENCY SESSION ACTIVE' : 'EMERGENCY SOS ACTIVATED',
        isDemo
          ? 'Demonstration mode active. Real emergency lines are NEVER contacted.'
          : 'SOS logged locally. External notification service is unavailable; dial 112 or contact trusted contacts directly.',
        'warning'
      );
    } else {
      setIsSosModalOpen(true);
      setSosCountdown(5);
      setSosActive(false);
    }
  };

  const endEmergencySession = () => {
    const elapsed = emergencySession.elapsedSeconds;
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    const durationStr = `${mins}m ${secs}s`;

    setEmergencySession((prev) => ({
      ...prev,
      isActive: false,
      endedAt: new Date().toLocaleTimeString(),
      finalDuration: durationStr,
    }));

    setSosActive(false);
    setSosCountdown(null);
    setIsSosModalOpen(false);

    addToast(
      'Emergency Session Ended',
      `Emergency session ended after ${durationStr}. Restored to standby mode.`,
      'info'
    );
  };

  // Backwards compatible startSosSimulation opens the confirmation modal
  const startSosSimulation = () => {
    openSosConfirmation();
  };

  // Countdown timer for 5s countdown option
  useEffect(() => {
    let timer = null;
    if (sosCountdown !== null && sosCountdown > 0) {
      timer = setTimeout(() => {
        setSosCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    } else if (sosCountdown === 0) {
      // Countdown completed: activate emergency session
      startEmergencySession(true);
    }
    return () => clearTimeout(timer);
  }, [sosCountdown]);

  const cancelSosSimulation = () => {
    setSosCountdown(null);
    setSosActive(false);
    setIsSosModalOpen(false);
    addToast('SOS Canceled', 'Emergency countdown aborted by user.', 'info');
  };

  const closeSosModal = () => {
    setSosCountdown(null);
    setIsSosModalOpen(false);
  };

  // Journey Controls (Start Journey / Advance / End Journey)
  const startJourney = async (targetJourneyId) => {
    const targetId = targetJourneyId || activeJourneyId;
    const targetJourney = journeys.find((j) => j.id === targetId || j._id === targetId) || journeys[0];
    if (!targetJourney) return;

    const realTargetId = targetJourney.id || targetJourney._id;
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toISOString().split('T')[0];

    const currentSegments = targetJourney.segments || targetJourney.travelSegments || [];
    const updatedSegments = currentSegments.map((s, idx) => ({
      ...s,
      status: idx === 0 ? 'In Progress' : (s.status === 'Completed' ? 'Completed' : 'Scheduled'),
    }));

    // Update journeys state: target becomes 'In Progress', others revert if they were in progress
    setJourneys((prev) =>
      prev.map((j) => {
        const jId = j.id || j._id;
        if (jId === realTargetId) {
          return {
            ...j,
            status: 'In Progress',
            segments: updatedSegments,
            travelSegments: updatedSegments,
          };
        }
        if (j.status === 'In Progress' || j.status === 'Active') {
          return { ...j, status: 'Upcoming' };
        }
        return j;
      })
    );

    setActiveJourneyId(realTargetId);
    setJourneyLiveState({
      status: 'in_progress',
      startTime: timeStr,
      startedDate: dateStr,
      activeSegmentIndex: 0,
      elapsedMinutes: 0,
      journeyId: realTargetId,
    });

    addToast('Journey Started', `Started "${targetJourney.title}". Segment 1 live.`, 'success');

    // Persist to MongoDB if authenticated
    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(realTargetId, {
          status: 'In Progress',
          segments: updatedSegments,
        });
      } catch (e) {
        console.warn('Backend journey start sync failed:', e.message);
        addToast('Database Sync Warning', 'Could not sync journey status to database: ' + (e.message || 'Database unavailable'), 'warning');
      }
    }
  };

  const advanceSegment = async () => {
    const currentJourney = journeys.find((j) => j.id === journeyLiveState.journeyId || j._id === journeyLiveState.journeyId) || activeJourney;
    if (!currentJourney) return;

    const currentSegments = currentJourney.segments || currentJourney.travelSegments || [];
    const totalSegments = currentSegments.length;
    const currentIdx = journeyLiveState.activeSegmentIndex;
    const nextIdx = currentIdx + 1;

    if (nextIdx < totalSegments) {
      const updatedSegments = currentSegments.map((s, idx) => {
        if (idx === currentIdx) return { ...s, status: 'Completed' };
        if (idx === nextIdx) return { ...s, status: 'In Progress' };
        return s;
      });

      const realJourneyId = currentJourney.id || currentJourney._id;

      setJourneys((prev) =>
        prev.map((j) => {
          if ((j.id || j._id) === realJourneyId) {
            return {
              ...j,
              segments: updatedSegments,
              travelSegments: updatedSegments,
            };
          }
          return j;
        })
      );

      setJourneyLiveState((prev) => ({
        ...prev,
        activeSegmentIndex: nextIdx,
      }));

      const nextSeg = updatedSegments[nextIdx];
      addToast(
        'Segment Advanced',
        `Waypoint reached. Next: ${nextSeg?.destination || nextSeg?.to || 'Next Waypoint'}.`,
        'info'
      );

      if (isAuthenticated && isBackendConnected) {
        try {
          await api.journeys.update(realJourneyId, { segments: updatedSegments });
        } catch (e) {
          console.warn('Backend advance segment sync failed:', e.message);
          addToast('Database Sync Warning', 'Could not sync segment to database: ' + (e.message || 'Database unavailable'), 'warning');
        }
      }
    } else {
      endJourney();
    }
  };

  const endJourney = async () => {
    const currentJourney = journeys.find((j) => j.id === journeyLiveState.journeyId || j._id === journeyLiveState.journeyId) || activeJourney;
    if (!currentJourney) return;

    const realJourneyId = currentJourney.id || currentJourney._id;
    const now = new Date();
    const dateStr = 'Today, ' + now.toLocaleDateString([], { month: 'short', day: 'numeric' });

    const currentSegments = currentJourney.segments || currentJourney.travelSegments || [];
    const completedSegments = currentSegments.map((s) => ({
      ...s,
      status: 'Completed',
    }));

    const realDist = Number(currentJourney.totalDistanceKm != null ? currentJourney.totalDistanceKm : currentJourney.distanceKm) || 0;
    const realDurMins = Number(currentJourney.totalDurationMinutes) || currentSegments.reduce((acc, s) => acc + (parseInt(s.durationMinutes, 10) || 0), 0) || 30;
    const realCo2 = Number(currentJourney.estimatedCo2Kg != null ? currentJourney.estimatedCo2Kg : currentJourney.co2SavedKg) || parseFloat((realDist * 0.18).toFixed(1));

    const hrs = Math.floor(realDurMins / 60);
    const mins = realDurMins % 60;
    const durStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;

    const newRecord = {
      id: 'rj-' + Date.now(),
      title: currentJourney.title || 'Completed Journey',
      destination: currentJourney.destination || 'Destination',
      date: dateStr,
      distanceKm: realDist,
      distanceMi: parseFloat((realDist * 0.621371).toFixed(1)),
      duration: durStr,
      transportModes: currentJourney.transitTypes || [currentJourney.primaryTransportMode?.toLowerCase() || 'walking'],
      co2SavedKg: realCo2,
      status: 'Completed',
      notes: `Finalized journey from ${currentJourney.origin || currentJourney.waypoints?.[0]?.title || 'Origin'} to ${currentJourney.destination}. All segments recorded.`,
    };

    setRecentJourneys((prev) => [newRecord, ...prev]);

    setSummaryStats((prev) => ({
      ...prev,
      journeysCompleted: (prev.journeysCompleted || 0) + 1,
      totalDistanceKm: parseFloat(((prev.totalDistanceKm || 0) + realDist).toFixed(1)),
      totalTravelTimeHours: parseFloat(((prev.totalTravelTimeHours || 0) + (realDurMins / 60)).toFixed(2)),
      totalCo2SavedKg: parseFloat(((prev.totalCo2SavedKg || 0) + realCo2).toFixed(2)),
    }));

    setJourneys((prev) =>
      prev.map((j) => {
        if ((j.id || j._id) === realJourneyId) {
          return {
            ...j,
            status: 'Completed',
            segments: completedSegments,
            travelSegments: completedSegments,
          };
        }
        return j;
      })
    );

    setJourneyLiveState({
      status: 'idle',
      activeSegmentIndex: 0,
      journeyId: null,
    });

    addToast('Journey Completed!', `"${currentJourney.title || 'Journey'}" finalized and marked Completed.`, 'success');

    try {
      confetti({
        particleCount: 60,
        spread: 70,
        origin: { y: 0.7 },
      });
    } catch {}

    if (isAuthenticated && isBackendConnected) {
      try {
        await api.journeys.update(realJourneyId, {
          status: 'Completed',
          segments: completedSegments,
        });
      } catch (e) {
        console.warn('Backend end journey sync failed:', e.message);
        addToast('Database Sync Warning', 'Could not sync completed status to database: ' + (e.message || 'Database unavailable'), 'warning');
      }
    }
  };

  // Reset Demo Data
  const resetAllDemoData = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.JOURNEYS);
      localStorage.removeItem(STORAGE_KEYS.SAVED_PLACES);
      localStorage.removeItem(STORAGE_KEYS.SETTINGS);
      localStorage.removeItem(STORAGE_KEYS.CHECK_INS);
      localStorage.removeItem(STORAGE_KEYS.SOS_LOGS);
      localStorage.removeItem(STORAGE_KEYS.LIVE_STATE);
      localStorage.removeItem(STORAGE_KEYS.RECENT_JOURNEYS);
      localStorage.removeItem(STORAGE_KEYS.SUMMARY_STATS);
      localStorage.removeItem(STORAGE_KEYS.TRUSTED_CONTACTS);
      localStorage.removeItem(STORAGE_KEYS.EMERGENCY_SESSION);
      localStorage.removeItem(STORAGE_KEYS.GEOFENCE_LOGS);
    } catch {}

    setJourneys(INITIAL_JOURNEYS);
    setSavedPlaces(INITIAL_SAVED_PLACES);
    setSettings(INITIAL_SETTINGS);
    setTrustedContacts(INITIAL_TRUSTED_CONTACTS);
    setEmergencySession(DEFAULT_EMERGENCY_SESSION);
    setGeofenceEventLogs(INITIAL_GEOFENCE_LOGS);
    setActiveJourneyId('journey-bhopal-jaipur-demo');
    setSummaryStats(INITIAL_SUMMARY_STATS);
    setRecentJourneys(INITIAL_RECENT_JOURNEYS);
    setJourneyLiveState({
      status: 'in_progress',
      startTime: '08:30 PM',
      startedDate: '2026-10-28',
      activeSegmentIndex: 0,
      elapsedMinutes: 45,
      journeyId: 'journey-bhopal-jaipur-demo',
    });
    setCheckInLogs([
      {
        id: 'chk-1',
        timestamp: 'Today, 10:15 AM',
        location: 'Bhopal Junction, Madhya Pradesh',
        status: 'Demo Check-in',
        note: 'Boarded Pink City Express platform sector (Demo).',
        battery: '88%',
      },
    ]);
    setSosLogs([]);
    addToast('Demo Data Reset', 'All journeys, saved safe zones, trusted contacts, and safety settings returned to initial seed state.', 'info');
  };

  // Export Data as JSON
  const exportJourneyData = () => {
    const exportPayload = {
      exportDate: new Date().toISOString(),
      user: user,
      settings: settings,
      journeys: journeys,
      recentJourneys: recentJourneys,
      summaryStats: summaryStats,
      savedPlaces: savedPlaces,
      trustedContacts: trustedContacts,
      emergencySession: emergencySession,
      geofenceEventLogs: geofenceEventLogs,
      checkInLogs: checkInLogs,
      disclaimer: 'TripMate Demo Data Export. Simulated traveler records. No actual emergency dispatch.',
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportPayload, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `tripmate-backup-${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    addToast('Data Exported', 'Your journeys and safety data were downloaded as JSON.', 'success');
  };

  const setThemeFamily = (family) => {
    updateUserSettings({ themeFamily: family }, { silent: true });
  };

  const setAppearance = (mode) => {
    updateUserSettings({
      appearance: mode,
      theme: mode === 'light' ? 'light' : 'dark',
    }, { silent: true });
  };

  const toggleTheme = () => {
    const currentAppearance = settings?.appearance || (settings?.theme === 'light' ? 'light' : 'dark');
    const nextAppearance = currentAppearance === 'light' ? 'dark' : 'light';
    updateUserSettings({
      appearance: nextAppearance,
      theme: nextAppearance,
    }, { silent: true });
  };

  // Report Live GPS telemetry state from InteractiveMap and handle disabled/denied states cleanly
  const reportLiveGpsUpdate = useCallback((gpsPayload) => {
    setLiveGpsState((prev) => ({ ...prev, ...gpsPayload }));

    // If tracking stops or browser permission is denied/unavailable, cancel unverified live countdowns and clear inside tracking
    if (
      gpsPayload.isTracking === false ||
      gpsPayload.gpsStatus === 'denied' ||
      gpsPayload.gpsStatus === 'unavailable'
    ) {
      const hasLiveWarning = (geofenceRuntimeRef.current.activeBreaches || []).some(
        (b) => b.status === 'warning' && !b.isSimulatedTest
      );

      geofenceRuntimeRef.current = {
        ...geofenceRuntimeRef.current,
        insideZoneIds: new Set(),
        escalatedZoneIds: new Set(),
        activeBreaches: (geofenceRuntimeRef.current.activeBreaches || []).filter(
          (b) => b.isSimulatedTest || b.status !== 'warning'
        ),
      };

      if (hasLiveWarning) {
        const nowMs = Date.now();
        const timeStr = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const reasonText =
          gpsPayload.gpsStatus === 'denied'
            ? 'GPS location permission was denied'
            : gpsPayload.gpsStatus === 'unavailable'
            ? 'GPS position became unavailable'
            : 'Live GPS tracking was disabled';

        persistGeofenceEvents([
          {
            id: `geo-${nowMs}-gps-stop`,
            placeId: 'gps-monitor',
            placeName: 'Danger-Zone Monitoring',
            category: 'Danger Zone',
            eventType: 'COUNTDOWN_INTERRUPTED',
            timestamp: `Today, ${timeStr}`,
            occurredAt: new Date(nowMs).toISOString(),
            radiusMeters: 0,
            note: `Active 60s hazard countdown cancelled because ${reasonText}.`,
            isSimulated: Boolean(isDemoMode),
          },
        ]);
      }

      setActiveDangerBreaches(geofenceRuntimeRef.current.activeBreaches);
      persistPendingBreaches(geofenceRuntimeRef.current.activeBreaches);
    }
  }, [isDemoMode, persistGeofenceEvents, persistPendingBreaches]);

  const stopLiveTracking = useCallback(() => {
    setTrackingResetNonce((n) => n + 1);
    reportLiveGpsUpdate({
      isTracking: false,
      gpsStatus: 'idle',
      liveGps: null,
      gpsError: null,
    });
  }, [reportLiveGpsUpdate]);

  // Evaluate Danger Zones against GPS position using pure deterministic engine
  const evaluateDangerZones = useCallback((userCoords, accuracy = 20) => {
    const accountId = getCurrentAccountId();
    const res = evaluateGpsAgainstDangerZones(geofenceRuntimeRef.current, {
      coords: userCoords,
      accuracy,
      dangerZones,
      nowMs: Date.now(),
      isDemoMode,
      accountId,
    });

    if (res.skipped) return;

    geofenceRuntimeRef.current = res.state;
    setActiveDangerBreaches(res.state.activeBreaches);
    persistPendingBreaches(res.state.activeBreaches, accountId);

    if (res.newEvents.length > 0) {
      persistGeofenceEvents(res.newEvents);
    }
    if (res.toasts.length > 0) {
      const t = res.toasts[0];
      addToast(t.title, t.message, t.type);
    }
  }, [dangerZones, isDemoMode, getCurrentAccountId, persistPendingBreaches, persistGeofenceEvents]);

  // Action: User confirms "I'm Safe" for specific zone (or primary active breach)
  const confirmDangerZoneSafe = (targetZoneId = null) => {
    const zoneId = targetZoneId || getZoneId(activeDangerBreach?.zone);
    if (!zoneId) return;

    const res = confirmBreachSafe(geofenceRuntimeRef.current, {
      zoneId,
      nowMs: Date.now(),
      isDemoMode,
    });

    geofenceRuntimeRef.current = res.state;
    setActiveDangerBreaches(res.state.activeBreaches);
    persistPendingBreaches(res.state.activeBreaches);

    if (res.newEvents.length > 0) {
      persistGeofenceEvents(res.newEvents);
    }
    if (res.toasts.length > 0) {
      const t = res.toasts[0];
      addToast(t.title, t.message, t.type);
    }
  };

  const dismissDangerBreach = (targetZoneId = null) => {
    const zoneId = targetZoneId || getZoneId(activeDangerBreach?.zone);
    if (!zoneId) {
      geofenceRuntimeRef.current = { ...geofenceRuntimeRef.current, activeBreaches: [] };
      setActiveDangerBreaches([]);
      persistPendingBreaches([]);
      return;
    }

    const nextBreaches = (geofenceRuntimeRef.current.activeBreaches || []).filter(
      (b) => getZoneId(b.zone) !== zoneId
    );
    geofenceRuntimeRef.current = {
      ...geofenceRuntimeRef.current,
      activeBreaches: nextBreaches,
    };
    setActiveDangerBreaches(nextBreaches);
    persistPendingBreaches(nextBreaches);
  };

  const simulateDangerZoneEntry = (zoneId) => {
    const target = dangerZones.find((z) => getZoneId(z) === zoneId) || dangerZones[0];
    if (!target) return;
    const tId = getZoneId(target);
    const nowMs = Date.now();
    const timeStr = new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const insideZoneIds = new Set(geofenceRuntimeRef.current.insideZoneIds);
    insideZoneIds.add(tId);
    const suppressedUntilByZoneId = new Map(geofenceRuntimeRef.current.suppressedUntilByZoneId);
    suppressedUntilByZoneId.delete(tId);
    const escalatedZoneIds = new Set(geofenceRuntimeRef.current.escalatedZoneIds);
    escalatedZoneIds.delete(tId);

    const simulatedBreach = {
      zone: { ...target, id: tId },
      zoneId: tId,
      accountId: getCurrentAccountId(),
      enteredAt: timeStr,
      enteredAtMs: nowMs,
      expiresAtMs: nowMs + DWELL_DURATION_SECONDS * 1000,
      remainingSeconds: DWELL_DURATION_SECONDS,
      status: 'warning',
      isSimulatedTest: true,
    };

    const nextBreaches = [
      ...(geofenceRuntimeRef.current.activeBreaches || []).filter((b) => getZoneId(b.zone) !== tId),
      simulatedBreach,
    ];

    geofenceRuntimeRef.current = {
      insideZoneIds,
      suppressedUntilByZoneId,
      escalatedZoneIds,
      activeBreaches: nextBreaches,
    };

    setActiveDangerBreaches(nextBreaches);
    persistPendingBreaches(nextBreaches);

    const entryLog = {
      id: 'geo-' + nowMs,
      placeId: tId,
      placeName: target.name,
      category: 'Danger Zone',
      hazardType: target.hazardType || 'Hazard Zone',
      eventType: 'DANGER_ENTRY',
      timestamp: `Today, ${timeStr}`,
      occurredAt: new Date(nowMs).toISOString(),
      radiusMeters: target.radiusMeters || 300,
      coords: target.coords || [target.lat, target.lng],
      note: `Manual Test Entry Trigger: Crossed boundary into hazard zone "${target.name}" (${target.hazardType || 'Hazard'}). 60s countdown initiated.`,
      isSimulated: true,
    };
    setGeofenceEventLogs((prev) => [entryLog, ...prev]);

    addToast(
      '⚠️ DANGER ZONE DETECTED (TEST TRIGGER)',
      `Test entry into ${target.name}. 60s safety verification running.`,
      'warning'
    );
  };

  const addDangerZone = async (zoneData) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.dangerZones.create(zoneData);
        if (res.dangerZone) {
          const cloudZ = {
            ...res.dangerZone,
            id: res.dangerZone.id || res.dangerZone._id,
            coords: res.dangerZone.coords || [res.dangerZone.lat, res.dangerZone.lng],
          };
          setDangerZones((prev) => [cloudZ, ...prev]);
          addToast('Saved to Database', `"${cloudZ.name}" added to danger zones.`, 'success');
          return cloudZ;
        }
      } catch (err) {
        console.error('Failed to create danger zone on backend:', err);
        addToast('Create Failed', err.message || 'Could not save danger zone on server.', 'error');
        throw err;
      }
    }

    const newZone = {
      id: 'dz-' + Date.now(),
      name: zoneData.name.trim(),
      hazardType: zoneData.hazardType || 'General Hazard',
      coords: zoneData.coords || [23.5251, 77.8081],
      radiusMeters: parseInt(zoneData.radiusMeters, 10) || 300,
      isActive: zoneData.isActive !== false,
      notes: zoneData.notes || '',
    };
    setDangerZones((prev) => [newZone, ...prev]);
    addToast('Danger Zone Created', `"${newZone.name}" added to danger zones.`, 'success');
    return newZone;
  };

  const editDangerZone = async (id, updatedData) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.dangerZones.update(id, updatedData);
        if (res.dangerZone) {
          const cloudZ = {
            ...res.dangerZone,
            id: res.dangerZone.id || res.dangerZone._id,
            coords: res.dangerZone.coords || [res.dangerZone.lat, res.dangerZone.lng],
          };
          setDangerZones((prev) => prev.map((z) => (getZoneId(z) === id ? cloudZ : z)));
          addToast('Saved to Database', 'Hazard perimeter updated.', 'success');
          return cloudZ;
        }
      } catch (err) {
        console.error('Failed to update danger zone on backend:', err);
        addToast('Update Failed', err.message || 'Could not update danger zone on server.', 'error');
        throw err;
      }
    }

    setDangerZones((prev) =>
      prev.map((z) => (getZoneId(z) === id ? { ...z, ...updatedData } : z))
    );
    addToast('Danger Zone Updated', 'Hazard perimeter updated.', 'success');
  };

  const removeDangerZone = async (id) => {
    if (isAuthenticated && isBackendConnected) {
      try {
        await api.dangerZones.delete(id);
      } catch (err) {
        console.error('Failed to delete danger zone on backend:', err);
        addToast('Delete Failed', err.message || 'Could not delete danger zone on server.', 'error');
        throw err;
      }
    }

    setDangerZones((prev) => prev.filter((z) => getZoneId(z) !== id));
    geofenceRuntimeRef.current.insideZoneIds.delete(id);
    geofenceRuntimeRef.current.escalatedZoneIds.delete(id);
    const nextBreaches = (geofenceRuntimeRef.current.activeBreaches || []).filter(
      (b) => getZoneId(b.zone) !== id
    );
    geofenceRuntimeRef.current.activeBreaches = nextBreaches;
    setActiveDangerBreaches(nextBreaches);
    persistPendingBreaches(nextBreaches);
    addToast('Danger Zone Removed', 'Hazard zone removed from monitoring.', 'info');
  };

  const toggleDangerZone = async (id) => {
    const target = dangerZones.find((z) => getZoneId(z) === id);
    if (!target) return;
    const nextActive = !target.isActive;

    if (!nextActive) {
      geofenceRuntimeRef.current.insideZoneIds.delete(id);
      geofenceRuntimeRef.current.escalatedZoneIds.delete(id);
      const nextBreaches = (geofenceRuntimeRef.current.activeBreaches || []).filter(
        (b) => getZoneId(b.zone) !== id
      );
      geofenceRuntimeRef.current.activeBreaches = nextBreaches;
      setActiveDangerBreaches(nextBreaches);
      persistPendingBreaches(nextBreaches);
    }

    if (isAuthenticated && isBackendConnected) {
      try {
        const res = await api.dangerZones.update(id, { isActive: nextActive });
        if (res.dangerZone) {
          const cloudZ = {
            ...res.dangerZone,
            id: res.dangerZone.id || res.dangerZone._id,
            coords: res.dangerZone.coords || [res.dangerZone.lat, res.dangerZone.lng],
          };
          setDangerZones((prev) => prev.map((z) => (getZoneId(z) === id ? cloudZ : z)));
          return;
        }
      } catch (err) {
        console.warn('Backend danger zone toggle failed:', err.message);
      }
    }

    setDangerZones((prev) =>
      prev.map((z) => (getZoneId(z) === id ? { ...z, isActive: nextActive } : z))
    );
  };

  const value = {
    setThemeFamily,
    setAppearance,
    toggleTheme,
    // Danger Zones & Live GPS
    dangerZones,
    activeDangerBreach,
    activeDangerBreaches,
    liveGpsState,
    trackingResetNonce,
    lastSafetyEventsSync,
    refreshGeofenceEvents,
    // Travel Groups & Real In-App Notifications
    travelGroups,
    setTravelGroups,
    pendingGroupInvites,
    groupNotifications,
    fetchGroupInbox,
    reportLiveGpsUpdate,
    stopLiveTracking,
    evaluateDangerZones,
    confirmDangerZoneSafe,
    dismissDangerBreach,
    simulateDangerZoneEntry,
    addDangerZone,
    editDangerZone,
    removeDangerZone,
    toggleDangerZone,
    activePage,
    setActivePage,
    activeJourneyId,
    setActiveJourneyId,
    activeJourney,
    navigateToJourney,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    isSearchOpen,
    setIsSearchOpen,
    user,
    setUser,
    settings,
    setSettings,
    journeys,
    setJourneys,
    savedPlaces,
    setSavedPlaces,
    toggleSavedPlace,
    addSavedPlace,
    editSavedPlace,
    removeSavedPlace,
    checkInLogs,
    sendSafetyCheckInPing,
    sosLogs,
    isSosModalOpen,
    sosCountdown,
    sosActive,
    startSosSimulation,
    cancelSosSimulation,
    closeSosModal,
    // Authentication & Cloud Sync
    isAuthenticated,
    isAuthLoading,
    isBackendConnected,
    isDemoMode,
    setIsDemoMode,
    enterDemoMode,
    isAuthModalOpen,
    authModalMode,
    openAuthModal,
    closeAuthModal,
    loginUser,
    registerUser,
    logoutUser,
    fetchCloudData,
    // Safety Center & Simulated Emergency Session
    emergencySession,
    startEmergencySession,
    endEmergencySession,
    isSosConfirmOpen,
    openSosConfirmation,
    closeSosConfirmation,
    trustedContacts,
    addTrustedContact,
    editTrustedContact,
    removeTrustedContact,
    // Geofencing & Safe Zones
    geofenceEventLogs,
    simulateGeofenceEvent,
    clearGeofenceEventLogs,
    toasts,
    addToast,
    removeToast,
    togglePackingItem,
    addPackingItem,
    toggleItineraryItem,
    addExpenseToJourney,
    deleteExpenseFromJourney,
    createJourney,
    editJourney,
    deleteJourney,
    duplicateJourney,
    addSegmentToJourney,
    editSegmentInJourney,
    deleteSegmentFromJourney,
    reorderSegmentInJourney,
    addStayToJourney,
    deleteStayFromJourney,
    addPlaceToJourney,
    addSavedPlaceToTrip,
    togglePlaceVisited,
    deletePlaceFromJourney,
    updateUserSettings,
    resetAllDemoData,
    exportJourneyData,
    // Overview Presentation Features
    summaryStats,
    recentJourneys,
    journeyLiveState,
    startJourney,
    endJourney,
    advanceSegment,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
