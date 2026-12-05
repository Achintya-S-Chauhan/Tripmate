import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Compass,
  MapPin,
  Search,
  Plus,
  Trash2,
  Route,
  Check,
  X,
  Loader2,
  ExternalLink,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Map as MapIcon,
  Hotel,
  ChevronDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { searchLocation } from '../services/geocoding';
import InteractiveMap from '../components/map/InteractiveMap';
import indianRailImg from '../assets/indian-rail.jpg';
import indianGroupImg from '../assets/indian-group-travel.jpg';
import indianHeritageImg from '../assets/indian-heritage-stay.jpg';
import {
  CURATED_INDIA_DESTINATIONS,
  DESTINATION_SEARCH_EXAMPLES,
} from '../data/indianDestinations';

const CATEGORY_THEME_VISUALS = {
  'Temples & Heritage': { image: indianHeritageImg },
  'Tourist Attraction': { image: indianHeritageImg },
  'Nature & Parks': { image: indianGroupImg },
  'Rail & Transit': { image: indianRailImg },
  'Transit Hub': { image: indianRailImg },
  'Food & Dining': { image: indianHeritageImg },
  'Hotels & Stays': { image: indianHeritageImg },
  Hotel: { image: indianHeritageImg },
  Markets: { image: indianGroupImg },
  Shopping: { image: indianGroupImg },
  Medical: { image: indianGroupImg },
};

const SAVED_CATEGORIES = [
  'All',
  'Tourist Attraction',
  'Temples & Heritage',
  'Nature & Parks',
  'Food & Dining',
  'Hotels & Stays',
  'Rail & Transit',
  'Markets',
  'Medical',
  'Other',
];

const DISCOVER_CATEGORY_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'attractions', label: 'Attractions' },
  { id: 'food', label: 'Food & Dining' },
  { id: 'hotels', label: 'Hotels & Stays' },
  { id: 'transit', label: 'Rail & Transit' },
  { id: 'markets', label: 'Markets' },
  { id: 'medical', label: 'Medical' },
  { id: 'temples', label: 'Temples & Heritage' },
  { id: 'nature', label: 'Nature & Parks' },
];

const PAGE_BATCH_SIZE = 6;

const normalizeName = (str = '') =>
  String(str).trim().toLowerCase().replace(/\s+/g, ' ');

export default function SavedPlacesPage() {
  const {
    savedPlaces,
    journeys,
    activeJourney,
    addSavedPlace,
    removeSavedPlace,
    addSavedPlaceToTrip,
    addStayToJourney,
    setActivePage,
    addToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState('saved'); // 'saved' | 'discover'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [detailPlace, setDetailPlace] = useState(null);
  const [mapPreviewPlace, setMapPreviewPlace] = useState(null);
  const [tripAssignTarget, setTripAssignTarget] = useState({});

  // Discover state
  const [discoverQuery, setDiscoverQuery] = useState(
    () => (activeJourney?.destination ? `${activeJourney.destination.split(',')[0]} tourist attractions` : '')
  );
  const [discoverCategory, setDiscoverCategory] = useState('all');
  const [discoverResults, setDiscoverResults] = useState([]);
  const [resolvedAnchor, setResolvedAnchor] = useState(null);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState('');
  const [hasSearchedOnce, setHasSearchedOnce] = useState(false);
  const [visibleLiveCount, setVisibleLiveCount] = useState(PAGE_BATCH_SIZE);
  const [visibleCuratedCount, setVisibleCuratedCount] = useState(PAGE_BATCH_SIZE);
  const clientSearchCacheRef = useRef(new Map());

  // Manual custom place modal
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [customForm, setCustomForm] = useState({
    name: '',
    city: 'Vidisha',
    country: 'India',
    category: 'Tourist Attraction',
    address: '',
    notes: '',
    lat: '',
    lng: '',
  });
  const [geoSuggestions, setGeoSuggestions] = useState([]);
  const [isSearchingGeo, setIsSearchingGeo] = useState(false);

  // Strictly personal bookmarks — Safe Havens belong strictly on Safety Map
  const personalPlaces = useMemo(
    () => (savedPlaces || []).filter((p) => p.placeType !== 'safe_zone' && !p.isSafeZone),
    [savedPlaces]
  );

  const isAlreadySaved = (candidate) => {
    const candExtId = candidate.externalId ? String(candidate.externalId) : null;
    const candName = normalizeName(candidate.name);
    const candLat = Number(candidate.lat ?? candidate.coords?.[0]);
    const candLng = Number(candidate.lng ?? candidate.coords?.[1]);

    return personalPlaces.some((p) => {
      if (candExtId && p.externalId && String(p.externalId) === candExtId) return true;
      const sameName = normalizeName(p.name) === candName;
      const pLat = Number(p.coords?.[0] ?? p.lat);
      const pLng = Number(p.coords?.[1] ?? p.lng);
      if (
        sameName &&
        Number.isFinite(candLat) &&
        Number.isFinite(candLng) &&
        Number.isFinite(pLat) &&
        Number.isFinite(pLng)
      ) {
        return Math.abs(pLat - candLat) < 0.001 && Math.abs(pLng - candLng) < 0.001;
      }
      return false;
    });
  };

  const filteredSavedPlaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = personalPlaces.filter((place) => {
      const catMatch =
        selectedCategory === 'All' ||
        (place.category || '').toLowerCase() === selectedCategory.toLowerCase();
      if (!catMatch) return false;
      if (!q) return true;
      return (
        (place.name || '').toLowerCase().includes(q) ||
        (place.city || '').toLowerCase().includes(q) ||
        (place.country || '').toLowerCase().includes(q) ||
        (place.notes || '').toLowerCase().includes(q) ||
        (place.tripTitle || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sortBy === 'category') {
      sorted.sort((a, b) => (a.category || '').localeCompare(b.category || ''));
    } else {
      sorted.sort(
        (a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
    }
    return sorted;
  }, [personalPlaces, searchQuery, selectedCategory, sortBy]);

  // Filter Curated Indian Destination Suggestions to match search text + category cleanly
  // Hotels NEVER appear unless Hotels & Stays is explicitly selected or "hotel"/"stay" is queried
  const filteredCuratedPlaces = useMemo(() => {
    const raw = discoverQuery.trim().toLowerCase();
    const wantsHotels =
      discoverCategory === 'hotels' || /\b(hotel|hotels|stay|stays|resort|hostel)\b/.test(raw);

    // Extract meaningful city / subject tokens ignoring connector stopwords
    const stopSet = new Set([
      'in',
      'near',
      'around',
      'at',
      'of',
      'the',
      'tourist',
      'attractions',
      'attraction',
      'famous',
      'places',
      'visit',
      'best',
      'top',
      'restaurants',
      'temples',
      'hotels',
      'transit',
      'stations',
      'india',
    ]);
    const tokens = raw
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stopSet.has(t));

    return CURATED_INDIA_DESTINATIONS.filter((item) => {
      if (item.isAccommodation && !wantsHotels) return false;
      if (discoverCategory !== 'all' && item.filterKey !== discoverCategory) {
        return false;
      }
      if (tokens.length === 0) return true;

      const haystack = `${item.name} ${item.city} ${item.state} ${item.category} ${item.address} ${item.notes}`.toLowerCase();
      return tokens.some((tok) => haystack.includes(tok));
    });
  }, [discoverQuery, discoverCategory]);

  const handleDiscoverPlaces = async (overrideQuery, overrideCat) => {
    const queryStr = (overrideQuery ?? discoverQuery).trim();
    const cat = overrideCat ?? discoverCategory;

    setVisibleLiveCount(PAGE_BATCH_SIZE);
    setVisibleCuratedCount(PAGE_BATCH_SIZE);

    if (!queryStr) {
      setDiscoverResults([]);
      setResolvedAnchor(null);
      setDiscoverError('');
      setHasSearchedOnce(false);
      return;
    }

    const cacheKey = `${queryStr.toLowerCase()}::${cat}`;
    const cached = clientSearchCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.ts < 8 * 60 * 1000) {
      setDiscoverResults(cached.places);
      setResolvedAnchor(cached.anchor);
      setDiscoverError(cached.error || '');
      setHasSearchedOnce(true);
      return;
    }

    setIsDiscovering(true);
    setDiscoverError('');
    setHasSearchedOnce(true);

    try {
      const res = await api.transport.searchPlaces({
        destination: queryStr,
        category: cat,
        limit: 18,
      });
      const places = res?.places || [];
      const anchor = res?.anchor || null;
      const errMsg =
        places.length === 0
          ? `No OpenStreetMap venues matched "${queryStr}" within Indian regional bounds.`
          : '';

      clientSearchCacheRef.current.set(cacheKey, {
        ts: Date.now(),
        places,
        anchor,
        error: errMsg,
      });
      setDiscoverResults(places);
      setResolvedAnchor(anchor);
      setDiscoverError(errMsg);
    } catch (err) {
      setDiscoverResults([]);
      setResolvedAnchor(null);
      setDiscoverError(err.message || 'Unable to query OpenStreetMap Nominatim right now.');
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleSavePlaceItem = async (item) => {
    if (isAlreadySaved(item)) {
      addToast('Already Saved', `${item.name} is already in your Saved Places.`, 'info');
      return;
    }

    await addSavedPlace({
      name: item.name,
      city: item.city || 'India',
      country: item.country || 'India',
      category: item.category || 'Tourist Attraction',
      placeType: 'saved_place',
      isSafeZone: false,
      source: item.source === 'curated_india' ? 'curated' : 'openstreetmap',
      externalId: item.externalId,
      address: item.address || '',
      notes: item.notes || '',
      lat: Number(item.lat),
      lng: Number(item.lng),
      coords: [Number(item.lat), Number(item.lng)],
      tags: item.osmType ? [item.osmType] : [],
    });
  };

  const handleSearchCustomCoords = async () => {
    const query = `${customForm.name} ${customForm.city}`.trim();
    if (query.length < 3) return;
    setIsSearchingGeo(true);
    try {
      const matches = await searchLocation(query, 5);
      setGeoSuggestions(matches || []);
    } catch {
      setGeoSuggestions([]);
    } finally {
      setIsSearchingGeo(false);
    }
  };

  const handleSaveCustomPlace = async (e) => {
    e.preventDefault();
    if (!customForm.name.trim()) {
      addToast('Required Field', 'Place name is required.', 'warning');
      return;
    }
    const lat = Number(customForm.lat);
    const lng = Number(customForm.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      addToast('Invalid Coordinates', 'Lookup or enter valid latitude & longitude.', 'warning');
      return;
    }

    await addSavedPlace({
      name: customForm.name.trim(),
      city: customForm.city.trim() || 'India',
      country: customForm.country.trim() || 'India',
      category: customForm.category,
      placeType: 'saved_place',
      isSafeZone: false,
      source: 'manual',
      address: customForm.address.trim(),
      notes: customForm.notes.trim(),
      lat,
      lng,
      coords: [lat, lng],
    });
    setIsCustomModalOpen(false);
    setCustomForm({
      name: '',
      city: 'Vidisha',
      country: 'India',
      category: 'Tourist Attraction',
      address: '',
      notes: '',
      lat: '',
      lng: '',
    });
    setGeoSuggestions([]);
  };

  const handleLinkToTrip = async (place, journeyId) => {
    const targetId = journeyId || activeJourney?.id || activeJourney?._id;
    if (!targetId) {
      addToast('No Trip Selected', 'Create or select a trip first to attach this place.', 'warning');
      return;
    }
    const isStay =
      place.isAccommodation ||
      place.category === 'Hotel' ||
      place.category === 'Hotels & Stays';

    if (isStay && addStayToJourney) {
      await addStayToJourney(targetId, {
        name: place.name,
        city: place.city || '',
        address: place.address || '',
        notes: place.notes || 'Added from Place Discovery accommodation workflow.',
        coords: [Number(place.lat ?? place.coords?.[0]), Number(place.lng ?? place.coords?.[1])],
      });
    } else {
      await addSavedPlaceToTrip(place, targetId);
    }
  };

  const renderPlaceCard = (item, badgeLabel, isCurated = false) => {
    const pid = item.externalId || `${item.name}-${item.lat}`;
    const saved = isAlreadySaved(item);
    const visual =
      CATEGORY_THEME_VISUALS[item.category] || CATEGORY_THEME_VISUALS['Tourist Attraction'];
    const isStay =
      item.isAccommodation ||
      item.category === 'Hotel' ||
      item.category === 'Hotels & Stays';
    const chosenJourneyId =
      tripAssignTarget[pid] || activeJourney?.id || journeys[0]?.id || '';

    return (
      <article
        key={pid}
        className="card-travel-interactive bg-travel-card border border-travel rounded-2xl overflow-hidden flex flex-col justify-between shadow-travel-card"
      >
        <div>
          {/* Clean aspect-ratio header media with lazy loading */}
          <div className="relative aspect-[16/9] bg-travel-subtle overflow-hidden border-b border-travel">
            <img
              src={visual.image}
              alt={`${item.name} — ${item.category}`}
              loading="lazy"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-travel-card/95 text-travel-accent border border-travel shadow-sm">
                {item.category}
              </span>
              <span
                className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shadow-sm ${
                  isCurated
                    ? 'bg-travel-terracotta-soft border-travel'
                    : 'bg-travel-card/95 text-travel-primary border-travel'
                }`}
              >
                {badgeLabel}
              </span>
            </div>
            <div className="absolute bottom-2.5 left-3 right-3 text-white">
              <h3 className="text-sm font-extrabold leading-snug drop-shadow-sm line-clamp-1">
                {item.name}
              </h3>
              <p className="text-[11px] opacity-90 flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 shrink-0" />
                <span>
                  {[item.city, item.state, item.country].filter(Boolean).join(', ')}
                  {typeof item.distanceKm === 'number' ? ` • ${item.distanceKm} km` : ''}
                </span>
              </p>
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            {item.address && (
              <p className="text-[11px] text-travel-muted line-clamp-2 leading-relaxed">
                {item.address}
              </p>
            )}
            {item.notes && (
              <p className="text-xs text-travel-secondary line-clamp-2 leading-relaxed">
                {item.notes}
              </p>
            )}
          </div>
        </div>

        <div className="px-4 pb-4 pt-2 border-t border-travel space-y-2.5">
          {journeys.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                value={chosenJourneyId}
                onChange={(e) =>
                  setTripAssignTarget((prev) => ({ ...prev, [pid]: e.target.value }))
                }
                aria-label={`Select trip for ${item.name}`}
                className="flex-1 min-w-0 bg-travel-subtle border border-travel rounded-lg px-2 py-1.5 text-[11px] text-travel-primary truncate"
              >
                {journeys.map((j) => (
                  <option key={j.id || j._id} value={j.id || j._id}>
                    {j.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleLinkToTrip(item, chosenJourneyId)}
                className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                title={isStay ? 'Add accommodation to trip Stays' : 'Add place to trip stops'}
              >
                {isStay ? <Hotel className="w-3 h-3" /> : <Route className="w-3 h-3" />}
                <span>{isStay ? '+ Add Stay' : '+ Add to Trip'}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saved}
              onClick={() => handleSavePlaceItem(item)}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                saved
                  ? 'bg-travel-success-soft text-travel-success border border-travel cursor-default'
                  : 'btn-travel-primary'
              }`}
            >
              {saved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              <span>{saved ? 'Saved' : 'Save Place'}</span>
            </button>
            <button
              type="button"
              onClick={() => setMapPreviewPlace({ ...item, _mapFocusTs: Date.now() })}
              className="btn-travel-secondary px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              title="Preview exact coordinates on interactive map"
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Map</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6 text-travel-primary">
      {/* Header Banner */}
      <div className="bg-travel-card border border-travel rounded-2xl p-5 sm:p-6 shadow-travel-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-travel-accent bg-travel-accent-soft px-2.5 py-0.5 rounded-full border border-travel">
            <Bookmark className="w-3.5 h-3.5" />
            Personal Bookmarks & India Discovery
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-travel-primary tracking-tight">
            Saved Places & Discovery
          </h1>
          <p className="text-xs sm:text-sm text-travel-secondary max-w-2xl">
            Discover famous Indian attractions, temples, food trails, and transit hubs with real OpenStreetMap coordinates or curated India recommendations, and attach them to any trip.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActivePage('safety-map')}
            className="btn-travel-secondary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <Shield className="w-3.5 h-3.5 text-travel-accent" />
            Safety Map Zones
          </button>
          <button
            type="button"
            onClick={() => setIsCustomModalOpen(true)}
            className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Custom Place
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-travel pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
              activeTab === 'saved'
                ? 'btn-travel-primary border-transparent'
                : 'bg-travel-card text-travel-secondary border-travel hover:text-travel-primary hover:border-travel-strong'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>My Saved Places ({personalPlaces.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
              activeTab === 'discover'
                ? 'btn-travel-primary border-transparent'
                : 'bg-travel-card text-travel-secondary border-travel hover:text-travel-primary hover:border-travel-strong'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Discover Indian Places</span>
          </button>
        </div>

        {activeTab === 'saved' && (
          <div className="flex items-center gap-2 text-xs text-travel-secondary">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort saved places"
              className="bg-travel-card border border-travel rounded-lg px-2.5 py-1.5 text-xs text-travel-primary focus:outline-none focus:border-travel-accent"
            >
              <option value="newest">Newest First</option>
              <option value="name">Name (A–Z)</option>
              <option value="category">Category</option>
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: MY SAVED PLACES */}
      {activeTab === 'saved' && (
        <div className="space-y-4">
          <div className="bg-travel-card border border-travel rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-travel-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved places by name, city, notes, or linked trip..."
                className="w-full pl-10 pr-4 py-2.5 bg-travel-subtle border border-travel rounded-xl text-xs sm:text-sm text-travel-primary placeholder:text-travel-muted focus:outline-none focus:border-travel-accent"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SAVED_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition ${
                    selectedCategory === cat
                      ? 'bg-travel-accent-soft text-travel-accent border-travel-accent'
                      : 'bg-travel-subtle text-travel-secondary border-travel hover:text-travel-primary hover:border-travel-strong'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredSavedPlaces.length === 0 ? (
            <div className="bg-travel-card border border-travel rounded-2xl p-8 sm:p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-travel-accent-soft border border-travel flex items-center justify-center mx-auto text-travel-accent">
                <Bookmark className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-travel-primary">
                {personalPlaces.length === 0
                  ? 'No Personal Places Saved Yet'
                  : 'No Saved Places Match Your Filters'}
              </h3>
              <p className="text-xs sm:text-sm text-travel-secondary max-w-md mx-auto">
                {personalPlaces.length === 0
                  ? 'Search curated Indian attractions and live OpenStreetMap venues in Discover Places, or save a custom bookmark.'
                  : 'Try clearing or adjusting your category filter or search text.'}
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('discover')}
                  className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Discover Places in India
                </button>
                {(searchQuery || selectedCategory !== 'All') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                    }}
                    className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-semibold"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredSavedPlaces.map((place) => {
                const pid = place.id || place._id;
                const lat = place.coords?.[0] ?? place.lat;
                const lng = place.coords?.[1] ?? place.lng;
                const chosenJourneyId =
                  tripAssignTarget[pid] || place.tripId || activeJourney?.id || journeys[0]?.id || '';

                return (
                  <article
                    key={pid}
                    className="card-travel-interactive bg-travel-card border border-travel rounded-2xl p-4 shadow-travel-card flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-travel-accent-soft text-travel-accent border border-travel">
                          {place.category || 'Other'}
                        </span>
                        <span className="text-[10px] text-travel-muted font-mono">
                          {place.source === 'openstreetmap'
                            ? 'OSM Live'
                            : place.source === 'curated'
                            ? 'Curated'
                            : 'Saved'}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-travel-primary leading-snug">
                          {place.name}
                        </h3>
                        <p className="text-xs text-travel-secondary flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-travel-accent shrink-0" />
                          <span className="truncate">
                            {[place.city, place.country].filter(Boolean).join(', ') ||
                              place.address ||
                              'Coordinates saved'}
                          </span>
                        </p>
                      </div>

                      {place.notes && (
                        <p className="text-xs text-travel-secondary line-clamp-2 bg-travel-subtle p-2.5 rounded-xl border border-travel">
                          {place.notes}
                        </p>
                      )}

                      {place.tripTitle && (
                        <div className="text-[11px] text-travel-success bg-travel-success-soft px-2.5 py-1 rounded-lg border border-travel inline-flex items-center gap-1 font-medium">
                          <Route className="w-3 h-3" />
                          Linked: {place.tripTitle}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-travel space-y-2.5">
                      {lat != null && lng != null && (
                        <div className="text-[10px] font-mono text-travel-muted flex items-center justify-between">
                          <span>
                            {Number(lat).toFixed(4)}°N, {Number(lng).toFixed(4)}°E
                          </span>
                          <div className="flex items-center gap-2.5 font-sans">
                            <button
                              type="button"
                              onClick={() => setMapPreviewPlace({ ...place, _mapFocusTs: Date.now() })}
                              className="text-travel-accent hover:underline font-semibold"
                            >
                              View on Map
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailPlace(place)}
                              className="text-travel-secondary hover:text-travel-primary font-semibold"
                            >
                              Details
                            </button>
                          </div>
                        </div>
                      )}

                      {journeys.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={chosenJourneyId}
                            onChange={(e) =>
                              setTripAssignTarget((prev) => ({ ...prev, [pid]: e.target.value }))
                            }
                            aria-label="Select trip to attach place"
                            className="flex-1 min-w-0 bg-travel-subtle border border-travel rounded-lg px-2 py-1.5 text-[11px] text-travel-primary truncate"
                          >
                            {journeys.map((j) => (
                              <option key={j.id || j._id} value={j.id || j._id}>
                                {j.title}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleLinkToTrip(place, chosenJourneyId)}
                            className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0"
                            title="Add place to trip stops"
                          >
                            + Add to Trip
                          </button>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-travel-secondary hover:text-travel-primary inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" /> Open in OSM
                        </a>
                        <button
                          type="button"
                          onClick={() => removeSavedPlace(pid)}
                          className="text-[11px] text-travel-error hover:underline inline-flex items-center gap-1 font-semibold"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DISCOVER PLACES (GEO-VALIDATED OSM + CURATED INDIA HIGHLIGHTS) */}
      {activeTab === 'discover' && (
        <div className="space-y-6">
          {/* Prominent Clean Search + Useful Category Filters */}
          <div className="bg-travel-card border border-travel rounded-2xl p-4 sm:p-5 space-y-4 shadow-travel-card">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 relative">
                <Search className="w-4 h-4 text-travel-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={discoverQuery}
                  onChange={(e) => setDiscoverQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleDiscoverPlaces();
                  }}
                  placeholder="Try: Jaipur tourist attractions, Temples in Varanasi, Famous places in Bhopal..."
                  aria-label="Search destinations and places in India"
                  className="w-full pl-10 pr-9 py-2.5 bg-travel-subtle border border-travel rounded-xl text-xs sm:text-sm text-travel-primary focus:outline-none focus:border-travel-accent"
                />
                {discoverQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoverQuery('');
                      setDiscoverResults([]);
                      setResolvedAnchor(null);
                      setHasSearchedOnce(false);
                      setDiscoverError('');
                    }}
                    aria-label="Clear place search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-travel-muted hover:text-travel-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleDiscoverPlaces()}
                disabled={isDiscovering}
                className="btn-travel-primary px-5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
              >
                {isDiscovering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Search Places</span>
              </button>
            </div>

            {/* Subtle Example Query Hints (Not a city filter!) */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-travel-muted font-medium">Examples:</span>
              {DESTINATION_SEARCH_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setDiscoverQuery(example);
                    handleDiscoverPlaces(example, discoverCategory);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-travel-subtle border border-travel text-travel-secondary hover:text-travel-primary hover:border-travel-strong transition"
                >
                  {example}
                </button>
              ))}
            </div>

            {/* Useful Category Filters */}
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-travel">
              {DISCOVER_CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDiscoverCategory(opt.id);
                    setVisibleLiveCount(PAGE_BATCH_SIZE);
                    setVisibleCuratedCount(PAGE_BATCH_SIZE);
                    if (discoverQuery.trim()) {
                      handleDiscoverPlaces(discoverQuery, opt.id);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    discoverCategory === opt.id
                      ? 'btn-travel-primary border-transparent'
                      : 'bg-travel-subtle text-travel-secondary border-travel hover:text-travel-primary hover:border-travel-strong'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {resolvedAnchor && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-travel-accent-soft px-3 py-2 rounded-xl border border-travel text-travel-accent font-medium">
                <span>
                  Bounded live OpenStreetMap search near{' '}
                  <strong>
                    {resolvedAnchor.city}
                    {resolvedAnchor.state ? `, ${resolvedAnchor.state}` : ''}
                  </strong>{' '}
                  (≤ 65 km, India only — foreign venues excluded)
                </span>
                <span className="font-mono text-[10px]">
                  {resolvedAnchor.lat?.toFixed(3)}°N, {resolvedAnchor.lng?.toFixed(3)}°E
                </span>
              </div>
            )}
          </div>

          {/* SECTION A: LIVE OPENSTREETMAP RESULTS */}
          {(hasSearchedOnce || isDiscovering) && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-bold text-travel-primary flex items-center gap-2">
                  <Compass className="w-4 h-4 text-travel-accent" />
                  <span>OpenStreetMap Live Results</span>
                  {discoverResults.length > 0 && (
                    <span className="text-xs font-mono text-travel-muted">
                      ({discoverResults.length})
                    </span>
                  )}
                </h2>
                <span className="text-[10px] text-travel-muted font-mono">
                  Attribution: OpenStreetMap Nominatim
                </span>
              </div>

              {isDiscovering ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="bg-travel-card border border-travel rounded-2xl h-72 animate-pulse"
                    />
                  ))}
                </div>
              ) : discoverResults.length === 0 ? (
                <div className="bg-travel-card border border-travel rounded-2xl p-6 text-center text-xs text-travel-secondary space-y-2">
                  <p className="font-semibold text-travel-primary">
                    {discoverError || `No OpenStreetMap points matched "${discoverQuery}".`}
                  </p>
                  <p className="text-travel-muted">
                    Try a clearer Indian city phrase like "Jaipur tourist attractions" or explore curated India picks below.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {discoverResults
                      .slice(0, visibleLiveCount)
                      .map((item) => renderPlaceCard(item, 'OpenStreetMap Live', false))}
                  </div>
                  {visibleLiveCount < discoverResults.length && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setVisibleLiveCount((c) => c + PAGE_BATCH_SIZE)}
                        className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                        Load More OpenStreetMap Results (
                        {discoverResults.length - visibleLiveCount} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* SECTION B: CURATED INDIAN DESTINATION SUGGESTIONS */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-travel-primary flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-travel-accent" />
                  <span>
                    Curated Indian Destination Recommendations ({filteredCuratedPlaces.length})
                  </span>
                </h2>
                <p className="text-[11px] text-travel-secondary">
                  Editorially curated India landmarks across 18 cities — clearly distinguished from live OpenStreetMap searches.
                </p>
              </div>
              {discoverCategory !== 'hotels' && (
                <span className="text-[11px] text-travel-muted">
                  Accommodation kept separate — switch category to Hotels & Stays for stay options
                </span>
              )}
            </div>

            {filteredCuratedPlaces.length === 0 ? (
              <div className="bg-travel-card border border-travel rounded-2xl p-6 text-center text-xs text-travel-secondary">
                No curated recommendations matched "{discoverQuery}" in this category. Try selecting "All" or searching a major Indian city.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredCuratedPlaces
                    .slice(0, visibleCuratedCount)
                    .map((item) => renderPlaceCard(item, 'Curated India Pick', true))}
                </div>
                {visibleCuratedCount < filteredCuratedPlaces.length && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => setVisibleCuratedCount((c) => c + PAGE_BATCH_SIZE)}
                      className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      Show More Curated Destinations (
                      {filteredCuratedPlaces.length - visibleCuratedCount} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* VIEW ON MAP MODAL */}
      {mapPreviewPlace && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Map view for ${mapPreviewPlace.name}`}
          onClick={() => setMapPreviewPlace(null)}
        >
          <div
            className="w-full max-w-2xl bg-travel-card border border-travel rounded-2xl p-5 space-y-4 shadow-travel-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-travel-accent">
                  {mapPreviewPlace.category}
                </span>
                <h3 className="text-base font-bold text-travel-primary">{mapPreviewPlace.name}</h3>
                <p className="text-xs text-travel-secondary">
                  {[mapPreviewPlace.city, mapPreviewPlace.state, mapPreviewPlace.country]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapPreviewPlace(null)}
                className="p-1.5 rounded-lg bg-travel-subtle text-travel-secondary hover:text-travel-primary"
                aria-label="Close map modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <InteractiveMap
              height="320px"
              waypoints={[
                {
                  id: 'preview-place',
                  title: mapPreviewPlace.name,
                  coords: [
                    Number(mapPreviewPlace.coords?.[0] ?? mapPreviewPlace.lat),
                    Number(mapPreviewPlace.coords?.[1] ?? mapPreviewPlace.lng),
                  ],
                  notes: mapPreviewPlace.notes || mapPreviewPlace.address,
                  category: mapPreviewPlace.category,
                  isDestination: true,
                },
              ]}
              focusTarget={{
                lat: Number(mapPreviewPlace.coords?.[0] ?? mapPreviewPlace.lat),
                lng: Number(mapPreviewPlace.coords?.[1] ?? mapPreviewPlace.lng),
                zoom: 15,
                ts: mapPreviewPlace._mapFocusTs || 1,
              }}
              visibleLayers={{
                waypoints: true,
                route: false,
                safeZones: false,
                dangerZones: false,
                recentAlerts: false,
                userLocation: false,
                groupMembers: false,
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
              <a
                href={`https://www.openstreetmap.org/?mlat=${
                  mapPreviewPlace.coords?.[0] ?? mapPreviewPlace.lat
                }&mlon=${mapPreviewPlace.coords?.[1] ?? mapPreviewPlace.lng}#map=15/${
                  mapPreviewPlace.coords?.[0] ?? mapPreviewPlace.lat
                }/${mapPreviewPlace.coords?.[1] ?? mapPreviewPlace.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-travel-accent hover:underline inline-flex items-center gap-1 font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open Full OpenStreetMap
              </a>
              <button
                type="button"
                onClick={() => setMapPreviewPlace(null)}
                className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      {detailPlace && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailPlace(null)}
        >
          <div
            className="w-full max-w-md bg-travel-card border border-travel rounded-2xl p-5 space-y-4 shadow-travel-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-travel-accent">
                  {detailPlace.category}
                </span>
                <h3 className="text-base font-bold text-travel-primary mt-0.5">
                  {detailPlace.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailPlace(null)}
                className="p-1.5 rounded-lg bg-travel-subtle text-travel-secondary hover:text-travel-primary"
                aria-label="Close place details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-travel-secondary bg-travel-subtle p-3.5 rounded-xl border border-travel">
              <div>
                <strong className="text-travel-primary">Location:</strong>{' '}
                {[detailPlace.city, detailPlace.country].filter(Boolean).join(', ')}
              </div>
              {detailPlace.address && (
                <div>
                  <strong className="text-travel-primary">Address:</strong> {detailPlace.address}
                </div>
              )}
              <div>
                <strong className="text-travel-primary">Coordinates:</strong>{' '}
                <span className="font-mono">
                  {(detailPlace.coords?.[0] ?? detailPlace.lat)?.toFixed(5)},{' '}
                  {(detailPlace.coords?.[1] ?? detailPlace.lng)?.toFixed(5)}
                </span>
              </div>
              {detailPlace.notes && (
                <div>
                  <strong className="text-travel-primary">Notes:</strong> {detailPlace.notes}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  removeSavedPlace(detailPlace.id || detailPlace._id);
                  setDetailPlace(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-travel text-xs font-semibold text-travel-error hover:bg-travel-subtle"
              >
                Remove Bookmark
              </button>
              <button
                type="button"
                onClick={() => setDetailPlace(null)}
                className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAVE CUSTOM PLACE MODAL */}
      {isCustomModalOpen && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsCustomModalOpen(false)}
        >
          <form
            onSubmit={handleSaveCustomPlace}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-travel-card border border-travel rounded-2xl p-5 space-y-4 shadow-travel-elevated max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-travel pb-3">
              <h3 className="text-base font-bold text-travel-primary">Save Custom Place</h3>
              <button
                type="button"
                onClick={() => setIsCustomModalOpen(false)}
                className="p-1.5 rounded-lg bg-travel-subtle text-travel-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-travel-secondary mb-1">Place Name *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={customForm.name}
                    onChange={(e) => setCustomForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g., Sanchi Stupa Complex"
                    className="flex-1 bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                  />
                  <button
                    type="button"
                    onClick={handleSearchCustomCoords}
                    disabled={isSearchingGeo}
                    className="btn-travel-secondary px-3 py-2 rounded-xl font-semibold shrink-0"
                  >
                    {isSearchingGeo ? '...' : 'Lookup OSM'}
                  </button>
                </div>
              </div>

              {geoSuggestions.length > 0 && (
                <div className="sm:col-span-2 space-y-1 bg-travel-subtle p-2 rounded-xl border border-travel max-h-32 overflow-y-auto">
                  {geoSuggestions.map((g, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setCustomForm((p) => ({
                          ...p,
                          name: g.name || p.name,
                          city: g.city || p.city,
                          country: g.country || 'India',
                          address: g.displayName || '',
                          lat: String(g.lat),
                          lng: String(g.lng),
                        }));
                        setGeoSuggestions([]);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-travel-card text-[11px] text-travel-primary truncate"
                    >
                      {g.displayName}
                    </button>
                  ))}
                </div>
              )}

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">City</label>
                <input
                  type="text"
                  value={customForm.city}
                  onChange={(e) => setCustomForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Category</label>
                <select
                  value={customForm.category}
                  onChange={(e) => setCustomForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                >
                  {SAVED_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Latitude *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={customForm.lat}
                  onChange={(e) => setCustomForm((p) => ({ ...p, lat: e.target.value }))}
                  placeholder="23.4793"
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Longitude *</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={customForm.lng}
                  onChange={(e) => setCustomForm((p) => ({ ...p, lng: e.target.value }))}
                  placeholder="77.7397"
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-travel-secondary mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={customForm.notes}
                  onChange={(e) => setCustomForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Optional reminder, entry timing, or nearby landmark..."
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-travel">
              <button
                type="button"
                onClick={() => setIsCustomModalOpen(false)}
                className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold"
              >
                Save Place
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
