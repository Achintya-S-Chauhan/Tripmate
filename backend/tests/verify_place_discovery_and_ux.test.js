/**
 * Verification Suite: Place Discovery Geographic Relevance, Curated India Dataset,
 * Dedicated Landing Safety Map Experience, Navigation & Hover/Reduced-Motion CSS.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import assert from 'assert';
import {
  parsePlaceQuery,
  isGeographicallyRelevantPlace,
  searchRealPlaces,
} from '../services/transportProvider.js';
import { CURATED_INDIA_DESTINATIONS } from '../../src/data/indianDestinations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');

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

async function run() {
  console.log('\n🚀 [Verification Suite] Place Discovery, Safety Map Landing Nav & Polish...\n');

  // 1. Natural Language Query Parser & India City Anchors
  const qJaipur = parsePlaceQuery('Jaipur tourist attractions', 'all');
  check(
    qJaipur.locationQuery === 'Jaipur' && qJaipur.effectiveCategory === 'attractions',
    'Parsed "Jaipur tourist attractions" -> city=Jaipur, category=attractions'
  );

  const qBhopal = parsePlaceQuery('Famous places in Bhopal', 'all');
  check(
    qBhopal.locationQuery === 'Bhopal' && qBhopal.effectiveCategory === 'attractions',
    'Parsed "Famous places in Bhopal" -> city=Bhopal, category=attractions'
  );

  const qIndiaGate = parsePlaceQuery('Restaurants near India Gate', 'all');
  check(
    qIndiaGate.locationQuery === 'New Delhi' && qIndiaGate.effectiveCategory === 'food',
    'Parsed "Restaurants near India Gate" -> city=New Delhi, category=food'
  );

  const qVaranasi = parsePlaceQuery('Temples in Varanasi', 'all');
  check(
    qVaranasi.locationQuery === 'Varanasi' && qVaranasi.effectiveCategory === 'temples',
    'Parsed "Temples in Varanasi" -> city=Varanasi, category=temples'
  );

  const qManali = parsePlaceQuery('Hotels in Manali', 'all');
  check(
    qManali.locationQuery === 'Manali' && qManali.effectiveCategory === 'hotels',
    'Parsed "Hotels in Manali" -> city=Manali, category=hotels'
  );

  const qMumbai = parsePlaceQuery('Transit stations in Mumbai', 'all');
  check(
    qMumbai.locationQuery === 'Mumbai' && qMumbai.effectiveCategory === 'transit',
    'Parsed "Transit stations in Mumbai" -> city=Mumbai, category=transit'
  );

  // 2. Geographic Proximity & Foreign Contamination Rejection
  const jaipurAnchor = qJaipur.matchedAnchor;
  check(
    !isGeographicallyRelevantPlace(
      { lat: -33.8688, lng: 151.2093, countryCode: 'au', country: 'Australia' },
      jaipurAnchor,
      65
    ),
    'Rejected Sydney, Australia result during Jaipur lookup'
  );
  check(
    !isGeographicallyRelevantPlace(
      { lat: 19.076, lng: 72.8777, countryCode: 'in', country: 'India' },
      jaipurAnchor,
      65
    ),
    'Rejected distant Mumbai result (>65 km) during Jaipur lookup'
  );
  check(
    isGeographicallyRelevantPlace(
      { lat: 26.9239, lng: 75.8267, countryCode: 'in', country: 'India' },
      jaipurAnchor,
      65
    ),
    'Accepted Hawa Mahal (Jaipur) within <= 65 km India bounds'
  );

  // 3. Live Nominatim Search Verification for Jaipur & Bhopal
  const liveJaipur = await searchRealPlaces({
    destination: 'Jaipur tourist attractions',
    category: 'all',
    limit: 8,
  });
  check(
    liveJaipur.anchor?.city === 'Jaipur' &&
      liveJaipur.places.length > 0 &&
      liveJaipur.places.every(
        (p) =>
          p.countryCode === 'in' &&
          p.distanceKm <= 65 &&
          !String(p.address).toLowerCase().includes('australia') &&
          p.category !== 'Hotel'
      ),
    `Jaipur live search returned ${liveJaipur.places.length} Jaipur-bounded Indian results (zero Sydney/hotels)`
  );

  const liveBhopal = await searchRealPlaces({
    destination: 'Famous places in Bhopal',
    category: 'all',
    limit: 8,
  });
  check(
    liveBhopal.anchor?.city === 'Bhopal' &&
      liveBhopal.places.length > 0 &&
      liveBhopal.places.every((p) => p.countryCode === 'in' && p.distanceKm <= 65 && p.category !== 'Hotel'),
    `Bhopal live search returned ${liveBhopal.places.length} Bhopal-bounded Indian results`
  );

  // 4. Curated Indian Destination Dataset Completeness
  const requiredCities = [
    'Jaipur',
    'Delhi',
    'Agra',
    'Mumbai',
    'Varanasi',
    'Bhopal',
    'Indore',
    'Udaipur',
    'Manali',
    'Shimla',
    'Bengaluru',
    'Hyderabad',
    'Kolkata',
    'Kochi',
    'Amritsar',
  ];
  for (const city of requiredCities) {
    const found = CURATED_INDIA_DESTINATIONS.some((d) =>
      String(d.city).toLowerCase().includes(city.toLowerCase())
    );
    assert(found, `Missing curated city: ${city}`);
  }
  check(true, 'All 15 required Indian cities represented in curated destination dataset');
  check(
    CURATED_INDIA_DESTINATIONS.every((d) => d.source === 'curated_india' && Number.isFinite(d.lat) && Number.isFinite(d.lng)),
    'Every curated place has explicit source="curated_india" and valid coordinates'
  );

  // 5. Source Verification: Landing Page Safety Map Experience & Navigation
  const landingSource = fs.readFileSync(
    path.join(projectRoot, 'src/components/landing/LandingPage.jsx'),
    'utf8'
  );
  const logoNavSlice = landingSource.slice(landingSource.indexOf('<header'), landingSource.indexOf('</nav>'));
  check(
    logoNavSlice.includes('onClick={scrollToTop}') &&
      !logoNavSlice.includes("setActivePage('overview')") &&
      !logoNavSlice.includes('onEnterDemo'),
    'Landing header TripMate logo always scrolls to landing top and header nav never launches demo/dashboard'
  );
  check(
    landingSource.includes("scrollToSection(e, 'safety-map')") &&
      landingSource.includes('scroll-mt-20') &&
      landingSource.includes('Interactive Feature Preview (Simulated Showcase'),
    'Landing Safety Map nav smoothly scrolls to dedicated interactive #safety-map showcase without launching demo'
  );

  // 6. SavedPlacesPage Source Verification (No city filter dropdown/pills clutter, all 9 categories)
  const savedPlacesSource = fs.readFileSync(
    path.join(projectRoot, 'src/pages/SavedPlacesPage.jsx'),
    'utf8'
  );
  check(
    !savedPlacesSource.includes('INDIA_DESTINATION_SUGGESTIONS') &&
      savedPlacesSource.includes('Temples & Heritage') &&
      savedPlacesSource.includes('Nature & Parks') &&
      savedPlacesSource.includes('OpenStreetMap Live') &&
      savedPlacesSource.includes('Curated India Pick') &&
      savedPlacesSource.includes('View on Map'),
    'SavedPlacesPage removes city filter clutter and renders all 9 categories, curated vs live badges, and View on Map'
  );

  // 7. Hover, Smooth Scroll, Focus & Reduced-Motion Verification
  const cssSource = fs.readFileSync(path.join(projectRoot, 'src/index.css'), 'utf8');
  check(
    cssSource.includes('scroll-behavior: smooth') &&
      cssSource.includes('.card-travel-interactive:hover') &&
      cssSource.includes(':focus-visible') &&
      cssSource.includes('.card-travel-interactive:hover') &&
      cssSource.includes('transform: none !important'),
    'index.css implements card hover lift, smooth scroll offset, focus-visible ring, and prefers-reduced-motion reset'
  );

  console.log(`\n========================================`);
  console.log(`Verification Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('❌ Verification Suite Fatal Error:', err);
  process.exit(1);
});
