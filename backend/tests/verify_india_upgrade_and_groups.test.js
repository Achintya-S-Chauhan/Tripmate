/**
 * Automated End-to-End Integration Test Suite:
 * India-First Defaults, Saved Places Separation & Deduplication,
 * Private Travel Groups (Invite, Chat, 403 Enforcement),
 * Privacy-First Location Sharing Cleanup & Consented Safety Broadcasts.
 *
 * Run with: node backend/tests/verify_india_upgrade_and_groups.test.js
 */
import path from 'path';
import { fileURLToPath } from 'url';
import assert from 'assert';
import http from 'http';
import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '..', '.env') });

import User from '../models/User.js';
import Journey from '../models/Journey.js';
import SavedPlace from '../models/SavedPlace.js';
import TravelGroup from '../models/TravelGroup.js';
import GroupMessage from '../models/GroupMessage.js';
import GroupNotification from '../models/GroupNotification.js';

import authRoutes from '../routes/authRoutes.js';
import journeyRoutes from '../routes/journeyRoutes.js';
import savedPlaceRoutes from '../routes/savedPlaceRoutes.js';
import groupRoutes from '../routes/groupRoutes.js';

let passed = 0;
let failed = 0;

function check(cond, label) {
  if (cond) {
    passed += 1;
    console.log(`✅ PASS: ${label}`);
  } else {
    failed += 1;
    console.error(`❌ FAIL: ${label}`);
  }
}

async function jsonReq(baseUrl, method, route, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function run() {
  console.log('\n🚀 [Integration Suite] Starting India Upgrade, Saved Places & Travel Groups Audit...\n');

  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/tripmate';
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/journeys', journeyRoutes);
  app.use('/api/saved-places', savedPlaceRoutes);
  app.use('/api/groups', groupRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = Date.now();
  const emailA = `india_user_a_${suffix}@tripmate-audit.test`;
  const emailB = `india_user_b_${suffix}@tripmate-audit.test`;
  let userAId = null;
  let userBId = null;
  let createdGroupId = null;

  try {
    // 1. Register User A & User B
    const regA = await jsonReq(baseUrl, 'POST', '/api/auth/register', {
      name: 'Rohan Verma',
      email: emailA,
      password: 'Password123!',
    });
    assert.strictEqual(regA.status, 201);
    const tokenA = regA.data.token;
    userAId = regA.data.user?.id || regA.data.user?._id;
    check(Boolean(tokenA && userAId), 'Registered User A and issued JWT');

    const regB = await jsonReq(baseUrl, 'POST', '/api/auth/register', {
      name: 'Meera Nair',
      email: emailB,
      password: 'Password123!',
    });
    assert.strictEqual(regB.status, 201);
    const tokenB = regB.data.token;
    userBId = regB.data.user?.id || regB.data.user?._id;
    check(Boolean(tokenB && userBId), 'Registered User B and issued JWT');

    // 2. Verify Clean Account & India Defaults
    const meA = await jsonReq(baseUrl, 'GET', '/api/auth/me', null, tokenA);
    check(
      meA.data?.user?.homeCountry === 'India' &&
        meA.data?.user?.settings?.homeCountry === 'India' &&
        meA.data?.user?.settings?.currency === 'INR' &&
        meA.data?.user?.settings?.distanceUnit === 'km',
      'New account defaults cleanly to India, INR currency, and km unit'
    );

    const jEmpty = await jsonReq(baseUrl, 'GET', '/api/journeys', null, tokenA);
    const spEmpty = await jsonReq(baseUrl, 'GET', '/api/saved-places', null, tokenA);
    const gEmpty = await jsonReq(baseUrl, 'GET', '/api/groups', null, tokenA);
    check(
      Array.isArray(jEmpty.data?.journeys) &&
        jEmpty.data.journeys.length === 0 &&
        Array.isArray(spEmpty.data?.places) &&
        spEmpty.data.places.length === 0 &&
        Array.isArray(gEmpty.data?.groups) &&
        gEmpty.data.groups.length === 0,
      'Clean authenticated account contains zero dummy trips, saved places, or groups'
    );

    // 3. Saved Places Separation & Duplicate Rejection
    const createPlace1 = await jsonReq(
      baseUrl,
      'POST',
      '/api/saved-places',
      {
        name: 'Sanchi Stupa',
        city: 'Sanchi',
        country: 'India',
        category: 'Tourist Attraction',
        placeType: 'saved_place',
        isSafeZone: false,
        source: 'openstreetmap',
        externalId: `osm-node-${suffix}`,
        lat: 23.4793,
        lng: 77.7397,
      },
      tokenA
    );
    const place1Id = createPlace1.data?.place?._id || createPlace1.data?.place?.id;
    check(createPlace1.status === 201 && Boolean(place1Id), 'Created OSM personal Saved Place (201)');

    const dupExt = await jsonReq(
      baseUrl,
      'POST',
      '/api/saved-places',
      {
        name: 'Sanchi Stupa Duplicate',
        city: 'Sanchi',
        category: 'Tourist Attraction',
        externalId: `osm-node-${suffix}`,
        lat: 23.48,
        lng: 77.74,
      },
      tokenA
    );
    check(dupExt.status === 409, 'Rejected duplicate bookmark by externalId with 409 Conflict');

    const dupCoord = await jsonReq(
      baseUrl,
      'POST',
      '/api/saved-places',
      {
        name: '  sanchi stupa ',
        city: 'Sanchi',
        category: 'Tourist Attraction',
        lat: 23.4794,
        lng: 77.7398,
      },
      tokenA
    );
    check(dupCoord.status === 409, 'Rejected duplicate bookmark by normalized name + nearby coords (409)');

    const safeZoneCreate = await jsonReq(
      baseUrl,
      'POST',
      '/api/saved-places',
      {
        name: 'Vidisha Police Help Booth',
        city: 'Vidisha',
        category: 'Safe Zone',
        placeType: 'safe_zone',
        isSafeZone: true,
        lat: 23.5251,
        lng: 77.8081,
        radiusMeters: 250,
      },
      tokenA
    );
    check(safeZoneCreate.status === 201, 'Created Safe Zone geofence separated by placeType=safe_zone');

    const onlyPersonal = await jsonReq(baseUrl, 'GET', '/api/saved-places?placeType=saved_place', null, tokenA);
    const onlySafe = await jsonReq(baseUrl, 'GET', '/api/saved-places?placeType=safe_zone', null, tokenA);
    check(
      onlyPersonal.data?.places?.length === 1 &&
        onlyPersonal.data.places[0].placeType === 'saved_place' &&
        onlySafe.data?.places?.length === 1 &&
        onlySafe.data.places[0].placeType === 'safe_zone',
      'placeType filtering cleanly separates personal Saved Places from Safety Map Safe Zones'
    );

    const crossDelete = await jsonReq(baseUrl, 'DELETE', `/api/saved-places/${place1Id}`, null, tokenB);
    check(crossDelete.status === 404, 'Cross-user saved place deletion blocked (404)');

    // 4. Create Journey + Travel Group + Authorization Checks
    const createTrip = await jsonReq(
      baseUrl,
      'POST',
      '/api/journeys',
      {
        title: 'Bhopal to Jaipur Group Express',
        origin: 'Bhopal Junction',
        destination: 'Jaipur Junction',
        travelDate: '2026-11-12',
      },
      tokenA
    );
    const tripId = createTrip.data?.journey?._id || createTrip.data?.journey?.id;
    check(createTrip.status === 201 && Boolean(tripId), 'Created user A journey cleanly');

    const createGroup = await jsonReq(
      baseUrl,
      'POST',
      '/api/groups',
      {
        name: 'Jaipur Rail Squad',
        description: 'Coach B4 rendezvous & safety alerts',
        linkedJourneyId: tripId,
      },
      tokenA
    );
    createdGroupId = createGroup.data?.group?.id || createGroup.data?.group?._id;
    check(createGroup.status === 201 && Boolean(createdGroupId), 'Created Travel Group linked to journey');
    const ownerMember = createGroup.data?.group?.members?.[0];
    check(
      ownerMember?.shareLocationWithGroup === false && ownerMember?.shareSafetyEventsWithGroup === false,
      'Travel Group defaults shareLocationWithGroup=false and shareSafetyEventsWithGroup=false'
    );

    // Unauthorized User B access checks BEFORE invite accepted
    const unauthRead = await jsonReq(baseUrl, 'GET', `/api/groups/${createdGroupId}`, null, tokenB);
    const unauthMsg = await jsonReq(
      baseUrl,
      'POST',
      `/api/groups/${createdGroupId}/messages`,
      { text: 'Sneaky outsider message' },
      tokenB
    );
    const unauthLoc = await jsonReq(
      baseUrl,
      'PUT',
      `/api/groups/${createdGroupId}/location`,
      { lat: 23.25, lng: 77.41 },
      tokenB
    );
    check(
      unauthRead.status === 403 && unauthMsg.status === 403 && unauthLoc.status === 403,
      'Non-member User B receives 403 Forbidden on group read, chat send, and location push'
    );

    // 5. Invite & Accept Flow
    const inviteRes = await jsonReq(
      baseUrl,
      'POST',
      `/api/groups/${createdGroupId}/invite`,
      { email: emailB },
      tokenA
    );
    check(inviteRes.status === 201 && Boolean(inviteRes.data?.inviteToken), 'Owner A invited registered User B');
    const inviteHasNoHash = !JSON.stringify(inviteRes.data?.group || {}).includes('tokenHash');
    check(inviteHasNoHash, 'Group payload never leaks tokenHash');

    const inboxB = await jsonReq(baseUrl, 'GET', '/api/groups', null, tokenB);
    const pendingInv = inboxB.data?.pendingInvitations?.find(
      (i) => String(i.groupId) === String(createdGroupId)
    );
    check(Boolean(pendingInv?.invitationId), 'User B sees pending invite in inbox');

    const acceptRes = await jsonReq(
      baseUrl,
      'POST',
      '/api/groups/invitations/respond',
      { groupId: createdGroupId, action: 'accept' },
      tokenB
    );
    check(acceptRes.status === 200, 'User B accepted invitation and joined group');

    // 6. Persisted Group Chat & Readback
    const msg1 = await jsonReq(
      baseUrl,
      'POST',
      `/api/groups/${createdGroupId}/messages`,
      { text: 'Reaching Bhopal station at 21:40 IST' },
      tokenA
    );
    const msg2 = await jsonReq(
      baseUrl,
      'POST',
      `/api/groups/${createdGroupId}/messages`,
      { text: 'Copy that, waiting near Platform 1 gate.' },
      tokenB
    );
    const msgList = await jsonReq(baseUrl, 'GET', `/api/groups/${createdGroupId}/messages`, null, tokenB);
    check(
      msg1.status === 201 &&
        msg2.status === 201 &&
        (msgList.data?.messages?.some((m) => m.text?.includes('Platform 1 gate')) || false),
      'Group chat messages persist to MongoDB and are readable by members'
    );

    // 7. Consent-First Location Sharing + Immediate Wipe on Stop
    const optInLoc = await jsonReq(
      baseUrl,
      'PUT',
      `/api/groups/${createdGroupId}/privacy`,
      { shareLocationWithGroup: true },
      tokenA
    );
    check(optInLoc.status === 200, 'User A opted in to foreground group location sharing');

    const pushLoc = await jsonReq(
      baseUrl,
      'PUT',
      `/api/groups/${createdGroupId}/location`,
      { lat: 23.5251, lng: 77.8081, accuracy: 14 },
      tokenA
    );
    check(pushLoc.status === 200, 'User A pushed foreground GPS coordinates to opted-in group');

    const groupReadByB = await jsonReq(baseUrl, 'GET', `/api/groups/${createdGroupId}`, null, tokenB);
    const userAInBView = groupReadByB.data?.group?.members?.find((m) => String(m.userId) === String(userAId));
    check(
      userAInBView?.location?.lat === 23.5251 && userAInBView?.location?.lng === 77.8081,
      'Group member B sees User A coordinates strictly after explicit opt-in'
    );

    const optOutLoc = await jsonReq(
      baseUrl,
      'PUT',
      `/api/groups/${createdGroupId}/privacy`,
      { shareLocationWithGroup: false },
      tokenA
    );
    const groupAfterStop = await jsonReq(baseUrl, 'GET', `/api/groups/${createdGroupId}`, null, tokenB);
    const userAAfterStop = groupAfterStop.data?.group?.members?.find(
      (m) => String(m.userId) === String(userAId)
    );
    check(
      optOutLoc.status === 200 &&
        userAAfterStop?.shareLocationWithGroup === false &&
        userAAfterStop?.location === null,
      'Stopping location sharing immediately clears stored coordinates from MongoDB'
    );

    // 8. Safety Broadcast Consent Boundary
    const silentBroadcast = await jsonReq(
      baseUrl,
      'POST',
      '/api/groups/safety-broadcast',
      {
        severity: 'escalation',
        zoneName: 'Test Night Corridor',
        coords: [23.52, 77.81],
      },
      tokenA
    );
    check(
      silentBroadcast.status === 200 && (silentBroadcast.data?.notifiedGroups?.length || 0) === 0,
      'Safety broadcast delivers 0 group alerts when shareSafetyEventsWithGroup=false'
    );

    await jsonReq(
      baseUrl,
      'PUT',
      `/api/groups/${createdGroupId}/privacy`,
      { shareSafetyEventsWithGroup: true },
      tokenA
    );
    const liveBroadcast = await jsonReq(
      baseUrl,
      'POST',
      '/api/groups/safety-broadcast',
      {
        severity: 'escalation',
        zoneName: 'Test Night Corridor',
        coords: [23.52, 77.81],
      },
      tokenA
    );
    const inboxBNotifs = await jsonReq(baseUrl, 'GET', '/api/groups/notifications/me', null, tokenB);
    check(
      liveBroadcast.status === 200 &&
        liveBroadcast.data?.notifiedGroups?.length === 1 &&
        String(liveBroadcast.data?.deliveryChannel || '').includes('External SMS/Push unavailable') &&
        (inboxBNotifs.data?.notifications?.some((n) => n.type === 'safety_escalation') || false),
      'Consented safety broadcast posts honest in-app alert without faking external SMS delivery'
    );
  } finally {
    if (createdGroupId) {
      await GroupMessage.deleteMany({ group: createdGroupId }).catch(() => {});
      await GroupNotification.deleteMany({ group: createdGroupId }).catch(() => {});
      await TravelGroup.deleteMany({ _id: createdGroupId }).catch(() => {});
    }
    const uids = [userAId, userBId].filter(Boolean);
    if (uids.length > 0) {
      await Journey.deleteMany({ user: { $in: uids } }).catch(() => {});
      await SavedPlace.deleteMany({ user: { $in: uids } }).catch(() => {});
      await GroupNotification.deleteMany({ recipient: { $in: uids } }).catch(() => {});
      await User.deleteMany({ _id: { $in: uids } }).catch(() => {});
    }
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }

  console.log(`\n========================================`);
  console.log(`Integration Suite Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('❌ Integration Suite Fatal Error:', err);
  process.exit(1);
});
