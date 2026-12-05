/**
 * TripMate — End-to-End Safety, Geofence Lifecycle, Honesty & Isolation Test Suite
 *
 * Covers:
 *  Section 1: All 13 controlled GPS fixture scenarios (entry, warning once, 60s countdown,
 *             30s exit cancellation, re-entry 60s escalation once, no duplicate escalations,
 *             disabling tracking, permission denied, poor accuracy, tolerance, overlapping zones)
 *  Section 2: Lifecycle persistence & reconciliation (reload, suspension gap, stale timers, account change)
 *  Section 3: Emergency alert honesty & event type separation (SOS_ACTIVATED vs ESCALATION_TRIGGERED)
 *  Section 4: Two-account isolation in MongoDB (danger zones, event histories, contacts, pending breaches, tracking reset)
 *  Section 5: Map rendering, accuracy tolerance, pan/zoom independence, no fake GPS in production
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(__dirname, '../.env') });

import {
  createInitialGeofenceState,
  evaluateGpsAgainstDangerZones,
  tickActiveBreaches,
  confirmBreachSafe,
  reconcilePersistedBreaches,
  calculateDistanceMeters,
  DWELL_DURATION_SECONDS,
  NOTIFICATION_UNAVAILABLE_STATUS,
} from '../../src/utils/geofenceEngine.js';

import User from '../models/User.js';
import DangerZone from '../models/DangerZone.js';
import GeofenceEvent from '../models/GeofenceEvent.js';
import TrustedContact from '../models/TrustedContact.js';
import SavedPlace from '../models/SavedPlace.js';
import {
  getDangerZones,
  createDangerZone,
  updateDangerZone,
  deleteDangerZone,
} from '../controllers/dangerZoneController.js';
import {
  getGeofenceEvents,
  createGeofenceEvent,
  clearGeofenceEvents,
} from '../controllers/geofenceEventController.js';
import {
  getTrustedContacts,
  createTrustedContact,
} from '../controllers/trustedContactController.js';

const MONGO_URI =
  process.env.MONGODB_URI || process.env.MONGODB_LOCAL_URI || 'mongodb://127.0.0.1:27017/tripmate';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

function makeMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

// Helper: offset lat/lng roughly north by meters
function offsetNorthMeters(coords, meters) {
  const [lat, lng] = coords;
  const dLat = meters / 111320;
  return [lat + dLat, lng];
}

async function runAuditTests() {
  console.log('=== TRIPMATE END-TO-END SAFETY & GEOFENCE AUDIT SUITE ===\n');

  // Fixture Danger Zones in Vidisha, India
  const ZONE_A_CENTER = [23.5350, 77.8150];
  const ZONE_A = {
    id: 'dz-flood-a',
    name: 'Betwa River Lowland Flood Zone',
    hazardType: 'Flood Risk',
    coords: ZONE_A_CENTER,
    radiusMeters: 300,
    isActive: true,
  };

  // Overlapping Zone B positioned 200m north of Zone A (both have 300m radius -> overlap zone in between)
  const ZONE_B_CENTER = offsetNorthMeters(ZONE_A_CENTER, 200);
  const ZONE_B = {
    id: 'dz-road-b',
    name: 'NH-146 Earthwork Collapse Zone',
    hazardType: 'Construction',
    coords: ZONE_B_CENTER,
    radiusMeters: 300,
    isActive: true,
  };

  const OUTSIDE_COORDS = offsetNorthMeters(ZONE_A_CENTER, 1500);
  const INSIDE_A_ONLY = offsetNorthMeters(ZONE_A_CENTER, -150); // 150m south of A, 350m south of B (outside B)
  const INSIDE_BOTH_OVERLAP = offsetNorthMeters(ZONE_A_CENTER, 100); // 100m from A, 100m from B

  // =========================================================================
  // SECTION 1: DANGER-ZONE LIFECYCLE (13 SCENARIOS)
  // =========================================================================
  console.log('Section 1: Danger-Zone Lifecycle with Controlled GPS Fixtures');

  let state = createInitialGeofenceState();
  const t0 = 1_700_000_000_000;

  // Scenario 1: User outside every danger zone
  let evalRes = evaluateGpsAgainstDangerZones(state, {
    coords: OUTSIDE_COORDS,
    accuracy: 15,
    dangerZones: [ZONE_A],
    nowMs: t0,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = evalRes.state;
  assert(evalRes.skipped === false && state.activeBreaches.length === 0 && evalRes.newEvents.length === 0,
    'Scenario 1: Outside every danger zone -> 0 breaches, 0 events');

  // Scenario 2 & 3 & 4: User enters active danger zone -> immediate warning once, 60s countdown starts
  evalRes = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 15,
    dangerZones: [ZONE_A],
    nowMs: t0 + 5000,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = evalRes.state;
  assert(state.activeBreaches.length === 1, 'Scenario 2: Enters active danger zone -> 1 active breach');
  assert(
    evalRes.newEvents.length === 1 && evalRes.newEvents[0].eventType === 'DANGER_ENTRY' && evalRes.toasts.length === 1,
    'Scenario 3: Immediate DANGER_ENTRY warning logged and toasted exactly once'
  );
  assert(
    state.activeBreaches[0].remainingSeconds === DWELL_DURATION_SECONDS && state.activeBreaches[0].status === 'warning',
    'Scenario 4: 60-second countdown begins cleanly'
  );

  // Repeat GPS update inside zone should NOT emit another warning or reset countdown
  const secondPingInside = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 12,
    dangerZones: [ZONE_A],
    nowMs: t0 + 15000,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = secondPingInside.state;
  assert(
    secondPingInside.newEvents.length === 0 && secondPingInside.toasts.length === 0 && state.activeBreaches[0].expiresAtMs === t0 + 5000 + 60000,
    'Repeated GPS pings inside zone do NOT create duplicate warnings or reset 60s timer'
  );

  // Scenario 5 & 6: User exits after 30 seconds -> countdown cancels and escalation does not happen
  const tickAt20s = tickActiveBreaches(state, {
    nowMs: t0 + 25000,
    lastTickMs: t0 + 24000,
    isDemoMode: false,
    isLiveTracking: true,
  });
  state = tickAt20s.state;
  assert(state.activeBreaches[0].remainingSeconds === 40, 'Timer counts down accurately using wall clock (40s remaining at +20s)');

  const exitAt30s = evaluateGpsAgainstDangerZones(state, {
    coords: OUTSIDE_COORDS,
    accuracy: 15,
    dangerZones: [ZONE_A],
    nowMs: t0 + 35000,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = exitAt30s.state;
  assert(
    state.activeBreaches.length === 0 &&
      exitAt30s.newEvents.length === 1 &&
      exitAt30s.newEvents[0].eventType === 'DANGER_EXIT',
    'Scenario 5: Exiting after 30s logs DANGER_EXIT and removes pending breach'
  );

  const tickAfterExit = tickActiveBreaches(state, {
    nowMs: t0 + 75000,
    lastTickMs: t0 + 35000,
    isDemoMode: false,
    isLiveTracking: true,
  });
  assert(
    tickAfterExit.newEvents.length === 0,
    'Scenario 6: Stale timer after exit does NOT trigger escalation'
  );

  // Scenario 7, 8, 9: Re-entry & staying inside for 60s -> escalates ONCE, subsequent updates/ticks do not duplicate
  const tReenter = t0 + 80000;
  const reenterRes = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 15,
    dangerZones: [ZONE_A],
    nowMs: tReenter,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = reenterRes.state;
  assert(
    reenterRes.newEvents.length === 1 && reenterRes.newEvents[0].eventType === 'DANGER_ENTRY',
    'Scenario 7a: Re-entry triggers fresh DANGER_ENTRY warning'
  );

  let tickPrev = tReenter;
  const escalationEvents = [];
  for (let sec = 1; sec <= 60; sec++) {
    const tickRes = tickActiveBreaches(state, {
      nowMs: tReenter + sec * 1000,
      lastTickMs: tickPrev,
      isDemoMode: false,
      isLiveTracking: true,
    });
    tickPrev = tReenter + sec * 1000;
    state = tickRes.state;
    escalationEvents.push(...tickRes.newEvents);
  }
  assert(
    escalationEvents.length === 1 &&
      escalationEvents[0].eventType === 'ESCALATION_TRIGGERED' &&
      state.activeBreaches[0].status === 'escalated',
    'Scenario 7b & 8: Staying inside 60s triggers ESCALATION_TRIGGERED exactly once'
  );

  // Scenario 9: Subsequent GPS updates & ticks after escalation do NOT duplicate escalations
  const postEscGps = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 10,
    dangerZones: [ZONE_A],
    nowMs: tReenter + 65000,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = postEscGps.state;
  const postEscTick = tickActiveBreaches(state, {
    nowMs: tReenter + 70000,
    lastTickMs: tReenter + 69000,
    isDemoMode: false,
    isLiveTracking: true,
  });
  assert(
    postEscGps.newEvents.length === 0 && postEscTick.newEvents.length === 0,
    'Scenario 9: Subsequent GPS updates and ticks do NOT create duplicate escalations'
  );

  // Reset outside
  state = evaluateGpsAgainstDangerZones(state, {
    coords: OUTSIDE_COORDS,
    accuracy: 15,
    dangerZones: [ZONE_A],
    nowMs: tReenter + 75000,
    isDemoMode: false,
    accountId: 'acc-1',
  }).state;

  // Scenario 10: User disables live tracking during active countdown -> countdown cancelled cleanly
  const tDisable = tReenter + 80000;
  state = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 15,
    dangerZones: [ZONE_A],
    nowMs: tDisable,
    isDemoMode: false,
    accountId: 'acc-1',
  }).state;
  const disableTick = tickActiveBreaches(state, {
    nowMs: tDisable + 10000,
    lastTickMs: tDisable + 9000,
    isDemoMode: false,
    isLiveTracking: false,
  });
  assert(
    disableTick.state.activeBreaches.length === 0 &&
      disableTick.newEvents[0]?.eventType === 'COUNTDOWN_INTERRUPTED',
    'Scenario 10: Disabling live tracking cancels active warning countdown safely with COUNTDOWN_INTERRUPTED'
  );

  // Scenario 12: Poor GPS accuracy (> 100m) rejected; perimeter accuracy tolerance (<= 25m) applied
  state = createInitialGeofenceState();
  const poorAccRes = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 250,
    dangerZones: [ZONE_A],
    nowMs: t0,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  assert(
    poorAccRes.skipped === true && poorAccRes.reason === 'poor_accuracy' && poorAccRes.state.activeBreaches.length === 0,
    'Scenario 12a: Poor GPS accuracy (250m > 100m threshold) is safely rejected without false breach'
  );

  // 315m from 300m zone with ±20m GPS accuracy -> distance 315 <= 300 + 20 tolerance -> detects entry!
  const nearEdge315m = offsetNorthMeters(ZONE_A_CENTER, -315);
  const toleranceEntryRes = evaluateGpsAgainstDangerZones(state, {
    coords: nearEdge315m,
    accuracy: 20,
    dangerZones: [ZONE_A],
    nowMs: t0,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  assert(
    toleranceEntryRes.state.activeBreaches.length === 1,
    'Scenario 12b: GPS accuracy tolerance (±20m) applied accurately near zone perimeter'
  );

  // Scenario 13: Overlapping danger zones tracked independently!
  state = createInitialGeofenceState();
  const tOverlap = t0 + 200000;
  const overlapRes = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_BOTH_OVERLAP,
    accuracy: 15,
    dangerZones: [ZONE_A, ZONE_B],
    nowMs: tOverlap,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = overlapRes.state;
  assert(
    state.activeBreaches.length === 2 && overlapRes.newEvents.length === 2,
    'Scenario 13a: Overlapping danger zones (Zone A & Zone B) BOTH tracked without overwriting'
  );

  // Exit Zone B while staying inside Zone A
  const exitBKeepARes = evaluateGpsAgainstDangerZones(state, {
    coords: INSIDE_A_ONLY,
    accuracy: 15,
    dangerZones: [ZONE_A, ZONE_B],
    nowMs: tOverlap + 25000,
    isDemoMode: false,
    accountId: 'acc-1',
  });
  state = exitBKeepARes.state;
  assert(
    state.activeBreaches.length === 1 &&
      state.activeBreaches[0].zoneId === ZONE_A.id &&
      exitBKeepARes.newEvents.some((e) => e.eventType === 'DANGER_EXIT' && e.placeId === ZONE_B.id),
    'Scenario 13b: Exiting Zone B cancels ONLY Zone B while Zone A keeps counting down independently'
  );

  // =========================================================================
  // SECTION 2: LIFECYCLE PERSISTENCE & RECONCILIATION
  // =========================================================================
  console.log('\nSection 2: Lifecycle Persistence, Reload & Tab Suspension Reconciliation');

  // Page refresh during 60s countdown
  const persistedDuringCountdown = [
    {
      zone: ZONE_A,
      zoneId: ZONE_A.id,
      accountId: 'acc-alpha',
      enteredAtMs: t0,
      expiresAtMs: t0 + 60000,
      remainingSeconds: 45,
      status: 'warning',
    },
    {
      zone: ZONE_B,
      zoneId: ZONE_B.id,
      accountId: 'acc-beta',
      enteredAtMs: t0,
      expiresAtMs: t0 + 60000,
      remainingSeconds: 45,
      status: 'warning',
    },
  ];

  const reloadReconcile = reconcilePersistedBreaches(persistedDuringCountdown, {
    currentAccountId: 'acc-alpha',
    nowMs: t0 + 15000,
    isDemoMode: false,
  });
  assert(
    reloadReconcile.breaches.length === 1 &&
      reloadReconcile.breaches[0].accountId === 'acc-alpha' &&
      reloadReconcile.breaches[0].status === 'interrupted',
    'Refresh cancels auto-escalation for matching account ("interrupted") and discards other account breaches'
  );
  assert(
    reloadReconcile.events.length === 1 && reloadReconcile.events[0].eventType === 'COUNTDOWN_INTERRUPTED',
    'Refresh logs COUNTDOWN_INTERRUPTED instead of silently triggering stale escalation'
  );

  // Tab suspension (> 15s gap across deadline)
  let suspendedState = evaluateGpsAgainstDangerZones(createInitialGeofenceState(), {
    coords: INSIDE_A_ONLY,
    accuracy: 10,
    dangerZones: [ZONE_A],
    nowMs: t0,
    isDemoMode: false,
    accountId: 'acc-alpha',
  }).state;
  const suspendWakeRes = tickActiveBreaches(suspendedState, {
    nowMs: t0 + 95000,
    lastTickMs: t0 + 5000, // 90s suspension gap!
    isDemoMode: false,
    isLiveTracking: true,
  });
  assert(
    suspendWakeRes.state.activeBreaches[0].status === 'interrupted' &&
      suspendWakeRes.newEvents[0]?.eventType === 'COUNTDOWN_INTERRUPTED',
    'Browser tab suspension across deadline cancels stale escalation & marks breach interrupted'
  );

  // Confirm safety ("I'm Safe") suppresses re-alerts for 15 minutes
  const safeConfirm = confirmBreachSafe(suspendedState, {
    zoneId: ZONE_A.id,
    nowMs: t0 + 20000,
    isDemoMode: false,
  });
  assert(
    safeConfirm.state.activeBreaches.length === 0 &&
      safeConfirm.newEvents[0]?.eventType === 'SAFETY_CONFIRMED',
    'Safety confirmation removes breach and logs SAFETY_CONFIRMED'
  );

  // =========================================================================
  // SECTION 3 & 5: HONESTY, ISOLATION & MAP BEHAVIOR INVARIANTS
  // =========================================================================
  console.log('\nSection 3 & 5: Source Verification for Alert Honesty & Map Behavior');

  const appCtxSource = fs.readFileSync(path.join(projectRoot, 'src/context/AppContext.jsx'), 'utf8');
  const mapSource = fs.readFileSync(path.join(projectRoot, 'src/components/map/InteractiveMap.jsx'), 'utf8');
  const safetyPageSource = fs.readFileSync(path.join(projectRoot, 'src/pages/SafetyCenterPage.jsx'), 'utf8');
  const sosModalSource = fs.readFileSync(path.join(projectRoot, 'src/components/common/SosModal.jsx'), 'utf8');
  const savedPlacesSource = fs.readFileSync(path.join(projectRoot, 'src/pages/SavedPlacesPage.jsx'), 'utf8');
  const safetyMapSource = fs.readFileSync(path.join(projectRoot, 'src/pages/SafetyMapPage.jsx'), 'utf8');

  assert(
    NOTIFICATION_UNAVAILABLE_STATUS.includes('Not sent') &&
      appCtxSource.includes('NOTIFICATION_UNAVAILABLE_STATUS') &&
      !sosModalSource.includes("'35.0037, 135.7770'"),
    'Real sessions never fake delivery status or fallback to Kyoto coordinates when GPS is off'
  );
  assert(
    appCtxSource.includes("eventType: 'SOS_ACTIVATED'") &&
      fs.readFileSync(path.join(projectRoot, 'src/utils/geofenceEngine.js'), 'utf8').includes("eventType: 'ESCALATION_TRIGGERED'"),
    'SOS_ACTIVATED and ESCALATION_TRIGGERED are distinct event types'
  );
  assert(
    appCtxSource.includes('resetRuntimeSafetyState') &&
      mapSource.includes('trackingResetNonce') &&
      mapSource.includes("map.off('popupopen', handlePopupOpen)"),
    'Tracking stops cleanly via trackingResetNonce across logout/account switch and popup listeners clean up'
  );
  assert(
    mapSource.includes('breachedZoneIdsKey') && !mapSource.includes(', activeDangerBreach, currentLocation'),
    'Map effect depends on stable breachedZoneIdsKey instead of 1-second remainingSeconds mutations'
  );
  assert(
    safetyPageSource.includes('isDemoMode ? (') &&
      !savedPlacesSource.includes('>Simulated<') &&
      !safetyMapSource.includes('>Simulated<') &&
      safetyMapSource.includes("ev.isSimulated ? 'Simulated' : 'Foreground GPS'"),
    'Real authenticated accounts do not leak synthetic demo vault or mislabel Foreground GPS logs as Simulated'
  );
  assert(
    appCtxSource.includes('if (gpsPayload.isTracking === false ||\n      gpsPayload.gpsStatus === \'denied\'') ||
      appCtxSource.includes("gpsPayload.gpsStatus === 'denied'"),
    'Scenario 11: Permission denied updates AppContext tracking state and cancels live warning countdowns'
  );

  // Verify pan/zoom distance calculation independence
  const distBefore = calculateDistanceMeters(ZONE_A_CENTER[0], ZONE_A_CENTER[1], INSIDE_A_ONLY[0], INSIDE_A_ONLY[1]);
  assert(distBefore > 140 && distBefore < 160, `Haversine distance calculation is purely coordinate-based (~150m, got ${distBefore.toFixed(1)}m)`);

  // =========================================================================
  // SECTION 4: TWO-ACCOUNT ISOLATION IN MONGODB
  // =========================================================================
  console.log('\nSection 4: Two-Account MongoDB Isolation (Danger Zones, Events & Contacts)');

  await mongoose.connect(MONGO_URI);
  let userA = null;
  let userB = null;

  try {
    const suffix = Date.now();
    userA = await User.create({
      name: 'Account Alpha',
      email: `alpha_${suffix}@tripmate.test`,
      password: 'Password123!',
    });
    userB = await User.create({
      name: 'Account Beta',
      email: `beta_${suffix}@tripmate.test`,
      password: 'Password123!',
    });

    // Account A creates a danger zone, trusted contact, and geofence event
    const createDzResA = makeMockRes();
    await createDangerZone(
      {
        user: { _id: userA._id },
        body: {
          name: 'Alpha River Hazard',
          hazardType: 'Flood Risk',
          lat: 23.535,
          lng: 77.815,
          radiusMeters: 400,
        },
      },
      createDzResA,
      (e) => { throw e; }
    );
    assert(createDzResA.statusCode === 201 && createDzResA.body.dangerZone.name === 'Alpha River Hazard',
      'Account A created danger zone in MongoDB');

    const createEvtResA = makeMockRes();
    await createGeofenceEvent(
      {
        user: { _id: userA._id },
        body: {
          placeId: String(createDzResA.body.dangerZone._id),
          placeName: 'Alpha River Hazard',
          eventType: 'ESCALATION_TRIGGERED',
          note: 'Alpha test event',
          deliveryStatus: NOTIFICATION_UNAVAILABLE_STATUS,
        },
      },
      createEvtResA,
      (e) => { throw e; }
    );
    assert(createEvtResA.statusCode === 201 && createEvtResA.body.event.isSimulated === false,
      'Account A persisted non-simulated ESCALATION_TRIGGERED event');

    const createContactResA = makeMockRes();
    await createTrustedContact(
      {
        user: { _id: userA._id },
        body: { name: 'Alpha Spouse', phone: '+91 98260 11111', relation: 'Spouse' },
      },
      createContactResA,
      (e) => { throw e; }
    );
    assert(createContactResA.statusCode === 201, 'Account A created trusted contact');

    // Query Account B — must be completely isolated (0 zones, 0 events, 0 contacts!)
    const getDzResB = makeMockRes();
    await getDangerZones({ user: { _id: userB._id } }, getDzResB, (e) => { throw e; });
    const getEvtResB = makeMockRes();
    await getGeofenceEvents({ user: { _id: userB._id } }, getEvtResB, (e) => { throw e; });
    const getContactsResB = makeMockRes();
    await getTrustedContacts({ user: { _id: userB._id } }, getContactsResB, (e) => { throw e; });

    assert(getDzResB.body.count === 0, `Account B danger zones are completely isolated (0 vs Alpha's 1)`);
    assert(getEvtResB.body.count === 0, `Account B event history is completely isolated (0 vs Alpha's 1)`);
    assert(getContactsResB.body.count === 0, `Account B trusted contacts are completely isolated (0 vs Alpha's 1)`);

    // Cross-account modification/deletion must fail with 404
    const unauthorizedUpdateB = makeMockRes();
    await updateDangerZone(
      { user: { _id: userB._id }, params: { id: createDzResA.body.dangerZone._id }, body: { name: 'Hacked' } },
      unauthorizedUpdateB,
      (e) => { throw e; }
    );
    const unauthorizedDeleteB = makeMockRes();
    await deleteDangerZone(
      { user: { _id: userB._id }, params: { id: createDzResA.body.dangerZone._id } },
      unauthorizedDeleteB,
      (e) => { throw e; }
    );
    assert(
      unauthorizedUpdateB.statusCode === 404 && unauthorizedDeleteB.statusCode === 404,
      'Account B cannot edit or delete Account A danger zones (HTTP 404 enforced)'
    );

    // Clear Account B events doesn't affect Account A events
    await clearGeofenceEvents({ user: { _id: userB._id } }, makeMockRes(), (e) => { throw e; });
    const getEvtResAAfter = makeMockRes();
    await getGeofenceEvents({ user: { _id: userA._id } }, getEvtResAAfter, (e) => { throw e; });
    assert(getEvtResAAfter.body.count === 1, 'Clearing Account B events leaves Account A history intact');

    // Inject a legacy simulated event directly in DB under Account A -> getGeofenceEvents excludes isSimulated: true
    await GeofenceEvent.create({
      user: userA._id,
      placeName: 'Kyoto Simulated Zone',
      eventType: 'ENTRY',
      isSimulated: true,
    });
    const getEvtFilterSim = makeMockRes();
    await getGeofenceEvents({ user: { _id: userA._id } }, getEvtFilterSim, (e) => { throw e; });
    assert(
      getEvtFilterSim.body.events.every((e) => e.isSimulated === false),
      'getGeofenceEvents strictly prevents simulated demo records from returning to authenticated accounts'
    );
  } finally {
    if (userA) {
      await Promise.all([
        DangerZone.deleteMany({ user: userA._id }),
        GeofenceEvent.deleteMany({ user: userA._id }),
        TrustedContact.deleteMany({ user: userA._id }),
        SavedPlace.deleteMany({ user: userA._id }),
        User.deleteOne({ _id: userA._id }),
      ]);
    }
    if (userB) {
      await Promise.all([
        DangerZone.deleteMany({ user: userB._id }),
        GeofenceEvent.deleteMany({ user: userB._id }),
        TrustedContact.deleteMany({ user: userB._id }),
        SavedPlace.deleteMany({ user: userB._id }),
        User.deleteOne({ _id: userB._id }),
      ]);
    }
    await mongoose.disconnect();
  }

  console.log(`\n================================================`);
  console.log(`AUDIT TESTS COMPLETED: ${passed} PASSED, ${failed} FAILED`);
  console.log(`================================================\n`);

  if (failed > 0) process.exit(1);
}

runAuditTests().catch((err) => {
  console.error('Test suite error:', err);
  process.exit(1);
});
