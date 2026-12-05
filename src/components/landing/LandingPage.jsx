import React, { useEffect, useState } from 'react';
import {
  Compass,
  ShieldAlert,
  Bookmark,
  Users,
  ArrowRight,
  Sparkles,
  PhoneCall,
  Lock,
  CheckCircle2,
  ChevronDown,
  Route,
  Database,
  Mail,
  Sun,
  Moon,
  Menu,
  X,
  WifiOff,
  Radio,
  Palette,
  Crosshair,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import indianRailImg from '../../assets/indian-rail.jpg';

const THEME_PALETTES = [
  { id: 'forest', name: 'Forest' },
  { id: 'ocean', name: 'Ocean' },
  { id: 'sand', name: 'Sand' },
  { id: 'slate', name: 'Slate' },
];
import indianGroupImg from '../../assets/indian-group-travel.jpg';
import indianHeritageImg from '../../assets/indian-heritage-stay.jpg';

const SHOWCASE_TABS = [
  {
    id: 'planning',
    label: 'Multi-Leg Planning',
    eyebrow: 'India Corridor Planner (INR & km)',
    title: 'Build rail, highway, flight & city transit legs in one place',
    description:
      'Plan real origins and destinations via OpenStreetMap geocoding, track route distance in kilometers, log hotel stays and expenses in Indian Rupees (INR), and organize day-by-day stops cleanly.',
    bullets: [
      'Origin-to-destination auto-distance calculation via geocoding',
      'Transport legs (Rail, Bus, Flight, Cab/Car, Metro) + stays & expenses',
      'Clean cloud accounts start completely empty — zero forced demo clutter',
    ],
    previewLabel: 'Sample Corridor (Demo Mode Preview)',
    previewTitle: 'Bhopal Junction → Jaipur Junction',
    previewMeta: '582.2 km • IRCTC Rail + Jaipur Metro • Budget in INR',
  },
  {
    id: 'safety-map',
    label: 'Safety Map & Geofences',
    eyebrow: 'Dedicated Geofence Operations',
    title: 'Draw safe havens & monitored danger zones with a 60s verification loop',
    description:
      'Toggle independent map layers for Safe Havens, Danger Zones, Recent Alerts, Live GPS, and Trip Routes across OpenStreetMap, CARTO Voyager, or a coordinate-projected SVG Tactical Schematic.',
    bullets: [
      'Immediate warning banner on entering an active Danger Zone perimeter',
      '60-second uninterrupted dwell countdown; cancels cleanly upon safe exit',
      'Persisted Recent Alerts feed backed by MongoDB geofence event history',
    ],
    previewLabel: 'Active Guardrail Example',
    previewTitle: 'Safety Map — Safe Zones & Danger Zones',
    previewMeta: 'Layer Toggles • Live Accuracy Checks • Vector Schematic Mode',
  },
  {
    id: 'groups',
    label: 'Travel Groups',
    eyebrow: 'Consent-First Companion Coordination',
    title: 'Chat, share trip milestones & enable per-group GPS strictly when you choose',
    description:
      'Create private travel groups, invite registered companions with expiring hashed invite tokens, coordinate in MongoDB-backed group chat, and keep location sharing OFF by default.',
    bullets: [
      'Location sharing & danger-alert forwarding are opt-in per group (default OFF)',
      'One tap stops live sharing and clears coordinates from the database immediately',
      'Honest freshness indicators & foreground-only web browser GPS disclosure',
    ],
    previewLabel: 'Privacy Guarantee',
    previewTitle: 'Per-Group Opt-In Controls',
    previewMeta: 'Zero global location exposure • 403 authorization enforced server-side',
  },
  {
    id: 'places',
    label: 'Saved Places (OSM)',
    eyebrow: 'Real Discovery Without Fake Reviews',
    title: 'Bookmark real Indian landmarks, stations & restaurants from OpenStreetMap',
    description:
      'Search OpenStreetMap Nominatim directly for real coordinates and street addresses, prevent duplicate bookmarks automatically, and attach places to any planned trip.',
    bullets: [
      'Personal bookmarks cleanly separated from Safety Map geofences',
      'Duplicate bookmark guard prevents repeat saves within ~100m',
      'Quick India destination presets plus attach-to-trip linking',
    ],
    previewLabel: 'OpenStreetMap Integration',
    previewTitle: 'Saved Places & Real Lookup',
    previewMeta: 'Strict attribution • No invented star ratings or fake venues',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Are my GPS coordinates shared automatically when I join a Travel Group?',
    a: 'No. Both live location sharing and safety-event forwarding start completely OFF by default for every member in every group. Coordinates are only transmitted while sharing is toggled ON and the app remains open in your browser foreground. Stopping sharing clears stored coordinates from MongoDB.',
  },
  {
    q: 'Does TripMate automatically dial 112 or send real carrier SMS messages during SOS?',
    a: 'No. Carrier SMS, push notification gateways, and automated 112 telephony integration are not connected in this web release. When SOS triggers, TripMate logs the timestamped event, notifies Travel Groups where you explicitly opted in via in-app alerts, and gives you instant click-to-call buttons for 112, 139, 108, and your trusted contacts.',
  },
  {
    q: 'Does creating a new account populate fake Kyoto or sample trips?',
    a: 'No. Authenticated cloud accounts start completely clean with zero fabricated trips, transport legs, stays, or expenses. Demo Mode is strictly separate on the landing showcase and labeled explicitly whenever active.',
  },
  {
    q: 'Do emergency numbers and survival guides work without internet connectivity?',
    a: 'Yes. Once the TripMate app bundle loads in your browser, all 8 official India emergency numbers (112, 108, 100, 101, 139, 1091, 1033, 1078) and all 10 India offline survival guides remain accessible directly from local application data.',
  },
];

export default function LandingPage({ onOpenAuth, onEnterDemo }) {
  const {
    isBackendConnected,
    isAuthenticated,
    setActivePage,
    settings,
    toggleTheme,
    setThemeFamily,
  } = useApp();

  const [activeShowcaseId, setActiveShowcaseId] = useState('planning');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Interactive Safety Map Showcase Preview state (clearly separate from Demo Mode or Auth Dashboard)
  const [previewLayers, setPreviewLayers] = useState({
    safeZones: true,
    dangerZones: true,
    recentAlerts: true,
    userLocation: true,
    groupSharing: false,
  });
  const [previewStage, setPreviewStage] = useState('outside'); // 'outside' | 'warning' | 'confirmed'
  const [previewCountdown, setPreviewCountdown] = useState(60);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const scrollToSection = (e, sectionId) => {
    if (e) e.preventDefault();
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (!el) return;
    const headerOffset = 76; // Sticky h-16 (64px) + 12px breathing room
    const topPos = el.getBoundingClientRect().top + window.scrollY - headerOffset;
    window.scrollTo({ top: Math.max(0, topPos), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  // Smoothly scroll to requested hash or top whenever navigating back to Landing Page from another route
  useEffect(() => {
    const hashId = typeof window !== 'undefined' ? window.location.hash?.replace('#', '') : '';
    if (hashId) {
      const target = document.getElementById(hashId);
      if (target) {
        const topPos = target.getBoundingClientRect().top + window.scrollY - 76;
        window.scrollTo({ top: Math.max(0, topPos), behavior: 'auto' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Preview 60s countdown tick inside landing Safety Map widget (strictly isolated showcase)
  useEffect(() => {
    if (previewStage !== 'warning') return undefined;
    const timer = setInterval(() => {
      setPreviewCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [previewStage]);

  const isDarkMode =
    settings?.appearance === 'dark' ||
    (settings?.appearance !== 'light' && settings?.theme !== 'light');

  const activeShowcase =
    SHOWCASE_TABS.find((t) => t.id === activeShowcaseId) || SHOWCASE_TABS[0];

  return (
    <div className="min-h-screen bg-travel-main text-travel-primary flex flex-col font-sans selection:bg-[var(--accent-bg)] selection:text-[var(--accent-primary)]">
      {/* 1. STICKY TOP NAVIGATION (Accessible Primary Nav, Non-Overlapping) */}
      <header className="sticky top-0 z-40 bg-travel-card/90 backdrop-blur-md border-b border-travel">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={scrollToTop}
            aria-label="TripMate — Scroll to top of landing page"
            className="flex items-center gap-2.5 text-left shrink-0 rounded-xl transition hover:opacity-90 active:scale-[0.98]"
          >
            <div className="w-9 h-9 rounded-xl bg-travel-accent flex items-center justify-center shadow-sm">
              <Compass className="w-5 h-5 text-[var(--accent-primary-fg)] stroke-[2.2]" />
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-travel-primary block leading-tight">
                Trip<span className="text-travel-accent">Mate</span>
              </span>
              <span className="text-[10px] text-travel-muted font-medium block">
                India-First Travel & Safety
              </span>
            </div>
          </button>

          <nav aria-label="Primary" className="hidden lg:flex items-center gap-6 text-xs font-semibold text-travel-secondary">
            <a href="#features" onClick={(e) => scrollToSection(e, 'features')} className="hover:text-travel-accent transition whitespace-nowrap py-1">Features</a>
            <a href="#safety-map" onClick={(e) => scrollToSection(e, 'safety-map')} className="hover:text-travel-accent transition whitespace-nowrap py-1">Safety Map</a>
            <a href="#travel-groups" onClick={(e) => scrollToSection(e, 'travel-groups')} className="hover:text-travel-accent transition whitespace-nowrap py-1">Travel Groups</a>
            <a href="#india-guides" onClick={(e) => scrollToSection(e, 'india-guides')} className="hover:text-travel-accent transition whitespace-nowrap py-1">India Helplines</a>
            <a href="#faq" onClick={(e) => scrollToSection(e, 'faq')} className="hover:text-travel-accent transition whitespace-nowrap py-1">FAQ</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-travel-subtle border border-travel text-travel-secondary hover:text-travel-primary transition"
              aria-label={isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-travel-accent" /> : <Moon className="w-4 h-4 text-travel-accent" />}
            </button>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => setActivePage('overview')}
                className="px-4 py-2 rounded-xl btn-travel-primary text-xs font-bold flex items-center gap-1.5"
              >
                <span>Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-xl btn-travel-secondary text-xs font-bold items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-travel-accent" />
                  <span>Explore Demo</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-travel-subtle border border-travel text-travel-primary text-xs font-semibold hover:border-travel-strong"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="px-4 py-2 rounded-xl btn-travel-primary text-xs font-bold flex items-center gap-1"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-xl bg-travel-subtle border border-travel text-travel-primary"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-travel bg-travel-card px-4 py-3 space-y-2 text-xs">
            <div className="flex flex-wrap gap-3 font-semibold text-travel-secondary pb-2">
              <a href="#features" onClick={(e) => scrollToSection(e, 'features')}>Features</a>
              <a href="#safety-map" onClick={(e) => scrollToSection(e, 'safety-map')}>Safety Map</a>
              <a href="#travel-groups" onClick={(e) => scrollToSection(e, 'travel-groups')}>Travel Groups</a>
              <a href="#india-guides" onClick={(e) => scrollToSection(e, 'india-guides')}>India Helplines</a>
              <a href="#faq" onClick={(e) => scrollToSection(e, 'faq')}>FAQ</a>
            </div>
            {!isAuthenticated && (
              <div className="flex gap-2 pt-2 border-t border-travel">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onEnterDemo();
                  }}
                  className="flex-1 btn-travel-secondary py-2 rounded-xl font-bold"
                >
                  Explore Demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="flex-1 btn-travel-primary py-2 rounded-xl font-bold"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {/* 2. HERO SECTION */}
      <section className="relative overflow-hidden py-14 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-travel">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-travel-accent-soft border border-travel text-[11px] font-bold uppercase tracking-wider text-travel-accent">
              <Compass className="w-3.5 h-3.5" />
              India-First Personal & Group Travel Companion
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-travel-primary leading-[1.12]">
              Every Journey. Better Planned. Safer Together.
            </h1>

            <p className="text-sm sm:text-base text-travel-secondary leading-relaxed max-w-xl">
              Plan multi-leg Indian rail, highway, flight, and metro trips in INR and kilometers, explore real places via OpenStreetMap, monitor danger-zone perimeters on a dedicated Safety Map, and coordinate privately with Travel Groups.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => (isAuthenticated ? setActivePage('overview') : onOpenAuth('register'))}
                className="btn-travel-primary px-6 py-3 rounded-xl text-sm font-bold flex items-center gap-2 shadow-sm"
              >
                <span>{isAuthenticated ? 'Open Workspace' : 'Get Started Free'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#features"
                onClick={(e) => scrollToSection(e, 'features')}
                className="btn-travel-secondary px-5 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2"
              >
                Explore Features
              </a>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="px-4 py-3 rounded-xl bg-travel-subtle border border-travel text-xs font-bold text-travel-primary hover:border-travel-accent inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-travel-accent" />
                  Explore Interactive Demo
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-travel-muted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-travel-success" />
                India Defaults (INR, km, 112/139)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-travel-accent" />
                Consent-Only GPS Sharing
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Database className="w-4 h-4 text-travel-accent" />
                {isBackendConnected ? 'Cloud Sync Online' : 'Offline-Ready Guides'}
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden border border-travel shadow-travel-elevated bg-travel-card">
              <div className="aspect-[16/10] w-full overflow-hidden">
                <img
                  src={indianRailImg}
                  alt="Indian passenger railway crossing a scenic green valley at golden hour"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 sm:p-5 bg-travel-card border-t border-travel flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-travel-accent block">
                    Sample Multi-Leg Corridor (Demo)
                  </span>
                  <span className="text-sm font-bold text-travel-primary">
                    Bhopal Junction → Jaipur Pink City • 582.2 km
                  </span>
                </div>
                <span className="text-xs font-mono font-semibold px-3 py-1 rounded-full bg-travel-accent-soft text-travel-accent border border-travel">
                  ₹ Budgeted • Safe Zone Armed
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. CORE VALUE PROPOSITION STRIP */}
      <section className="py-12 px-4 sm:px-6 lg:px-8 bg-travel-subtle border-b border-travel">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              icon: Route,
              title: 'Structured Corridors Over Scattered Notes',
              body: 'Replace fragmented tickets, cab details, and chat screenshots with one itinerary workspace tracking routes, stays, and INR expenses.',
            },
            {
              icon: ShieldAlert,
              title: 'Real-Time Geofence Guardrails',
              body: 'Define custom safe havens and caution zones around stations or highways with immediate warnings and a cancelable 60-second timer.',
            },
            {
              icon: Users,
              title: 'Zero-Surprise Privacy Architecture',
              body: 'Location sharing inside Travel Groups defaults to OFF, triggers strictly per group by explicit opt-in, and clears DB coordinates when stopped.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="bg-travel-card border border-travel rounded-2xl p-5 space-y-2.5 shadow-travel-card">
                <div className="w-10 h-10 rounded-xl bg-travel-accent-soft border border-travel flex items-center justify-center text-travel-accent">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-sm sm:text-base font-bold text-travel-primary">{card.title}</h2>
                <p className="text-xs text-travel-secondary leading-relaxed">{card.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. INTERACTIVE PRODUCT CAPABILITIES SHOWCASE */}
      <section id="features" className="scroll-mt-20 py-16 px-4 sm:px-6 lg:px-8 border-b border-travel">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="max-w-2xl space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-travel-accent">
              Interactive Feature Tour
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-travel-primary tracking-tight">
              Built for end-to-end Indian travel execution
            </h2>
            <p className="text-sm text-travel-secondary">
              Explore each workspace pillar below before signing in or launching the sandbox demo.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {SHOWCASE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveShowcaseId(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                  activeShowcaseId === tab.id
                    ? 'btn-travel-primary border-transparent'
                    : 'bg-travel-card border-travel text-travel-secondary hover:text-travel-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="bg-travel-card border border-travel rounded-3xl p-6 sm:p-8 shadow-travel-card grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-travel-accent">
                {activeShowcase.eyebrow}
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-travel-primary">
                {activeShowcase.title}
              </h3>
              <p className="text-xs sm:text-sm text-travel-secondary leading-relaxed">
                {activeShowcase.description}
              </p>
              <ul className="space-y-2 text-xs text-travel-primary">
                {activeShowcase.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-travel-success shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5 bg-travel-subtle border border-travel rounded-2xl p-5 space-y-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-travel-muted">
                {activeShowcase.previewLabel}
              </div>
              <div className="text-base font-extrabold text-travel-primary">
                {activeShowcase.previewTitle}
              </div>
              <div className="text-xs text-travel-accent font-mono">
                {activeShowcase.previewMeta}
              </div>
              <div className="pt-2 border-t border-travel flex justify-end">
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                >
                  Open Live Demo <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. DEDICATED SAFETY MAP & 60-SECOND LIFECYCLE SHOWCASE (No Forced Demo Redirect) */}
      <section id="safety-map" className="scroll-mt-20 py-16 px-4 sm:px-6 lg:px-8 bg-travel-subtle border-b border-travel">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Explanation */}
            <div className="lg:col-span-5 space-y-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-travel-accent bg-travel-accent-soft px-3 py-1 rounded-full border border-travel">
                <ShieldAlert className="w-3.5 h-3.5" />
                Dedicated Safety Map Experience
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-travel-primary tracking-tight">
                Live GPS, Safe Havens & Danger-Zone Geofencing
              </h2>
              <p className="text-sm text-travel-secondary leading-relaxed">
                Inspect how TripMate monitors corridor safety without launching a demo or leaving this page. Real accounts store custom zones privately in MongoDB and track live foreground GPS when enabled.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
                {[
                  { title: 'Live GPS Telemetry', body: 'Foreground location with accuracy filtering (>100m noise ignored).' },
                  { title: 'Safe & Danger Zones', body: 'Separate safe havens and monitored hazard radii on OSM or Schematic map.' },
                  { title: 'Entry / Exit Boundaries', body: 'Immediate warning banner once on entry; cleanly cancels on exit.' },
                  { title: 'Recent Alerts Feed', body: 'Timestamped history with one-click map centering.' },
                  { title: '60s Confirmation Timer', body: 'Allows accidental or brief pass-throughs to cancel before escalating.' },
                  { title: 'Optional Group Sharing', body: 'Per-group safety & location opt-in — strictly OFF by default.' },
                ].map((f) => (
                  <div key={f.title} className="bg-travel-card border border-travel rounded-xl p-3">
                    <strong className="text-travel-primary block">{f.title}</strong>
                    <span className="text-travel-secondary text-[11px] leading-snug">{f.body}</span>
                  </div>
                ))}
              </div>

              {/* Voluntary Non-Forced CTAs */}
              <div className="flex flex-wrap gap-2.5 pt-2">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => setActivePage('safety-map')}
                    className="btn-travel-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    Open My Real Safety Map <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="btn-travel-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      Sign In for Real Safety Map <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onEnterDemo}
                      className="btn-travel-secondary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-travel-accent" />
                      Try Interactive Demo
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Right Interactive Visual Composition + Honest Feature Demo */}
            <div className="lg:col-span-7 bg-travel-card border border-travel rounded-3xl p-5 shadow-travel-elevated space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-travel pb-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-travel-accent block">
                    Interactive Feature Preview (Simulated Showcase — Not Live GPS)
                  </span>
                  <h3 className="text-sm font-bold text-travel-primary">
                    Safety Layer & 60s Countdown Preview
                  </h3>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: 'safeZones', label: 'Safe Zones' },
                    { key: 'dangerZones', label: 'Danger Zones' },
                    { key: 'recentAlerts', label: 'Alerts' },
                    { key: 'userLocation', label: 'User GPS' },
                    { key: 'groupSharing', label: 'Group Opt-In' },
                  ].map((layer) => {
                    const active = previewLayers[layer.key];
                    return (
                      <button
                        key={layer.key}
                        type="button"
                        onClick={() =>
                          setPreviewLayers((prev) => ({ ...prev, [layer.key]: !prev[layer.key] }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                          active
                            ? 'bg-travel-accent-soft text-travel-accent border-travel-accent'
                            : 'bg-travel-subtle text-travel-muted border-travel'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        {layer.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dedicated Visual SVG Safety Map Composition */}
              <div className="relative rounded-2xl border border-travel bg-travel-subtle overflow-hidden">
                <svg
                  viewBox="0 0 680 300"
                  className="w-full h-56 sm:h-64 block"
                  role="img"
                  aria-label="Interactive illustration of TripMate Safety Map with user pin, safe haven, danger zone perimeter, and geofence corridor"
                >
                  {[0.25, 0.5, 0.75].map((f) => (
                    <g key={f}>
                      <line x1={0} y1={300 * f} x2={680} y2={300 * f} stroke="var(--border-subtle)" strokeDasharray="5 6" />
                      <line x1={680 * f} y1={0} x2={680 * f} y2={300} stroke="var(--border-subtle)" strokeDasharray="5 6" />
                    </g>
                  ))}

                  {/* Travel Corridor Path */}
                  <path
                    d="M 90 225 Q 250 185 360 155 T 575 85"
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth="3"
                    strokeDasharray="8 5"
                  />

                  {/* Safe Haven Circle */}
                  {previewLayers.safeZones && (
                    <g>
                      <circle cx="135" cy="210" r="46" fill="#10b981" fillOpacity="0.16" stroke="#10b981" strokeWidth="2" />
                      <circle cx="135" cy="210" r="6" fill="#10b981" stroke="#fff" strokeWidth="2" />
                      <text x="135" y="155" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--color-success)">
                        Safe Haven: RPF Station Help Desk
                      </text>
                    </g>
                  )}

                  {/* Monitored Danger Zone Circle */}
                  {previewLayers.dangerZones && (
                    <g>
                      <circle
                        cx="405"
                        cy="145"
                        r="68"
                        fill="#ef4444"
                        fillOpacity={previewStage === 'warning' ? '0.24' : '0.13'}
                        stroke="#ef4444"
                        strokeWidth="2.5"
                        strokeDasharray="6 4"
                      />
                      <circle cx="405" cy="145" r="5" fill="#ef4444" />
                      <text x="405" y="68" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ef4444">
                        Danger Zone (300m): Unlit Outer Bypass
                      </text>
                    </g>
                  )}

                  {/* Recent Alert Pin */}
                  {previewLayers.recentAlerts && (
                    <g>
                      <circle cx="445" cy="175" r="14" fill="#f97316" fillOpacity="0.22" stroke="#f97316" strokeWidth="1.5" />
                      <circle cx="445" cy="175" r="4" fill="#f97316" />
                      <text x="445" y="202" textAnchor="middle" fontSize="10" fontWeight="600" fill="#ea580c">
                        Recent Alert Log
                      </text>
                    </g>
                  )}

                  {/* Optional Consented Group Member */}
                  {previewLayers.groupSharing && (
                    <g>
                      <circle cx="560" cy="95" r="8" fill="#0ea5e9" stroke="#fff" strokeWidth="2" />
                      <text x="560" y="79" textAnchor="middle" fontSize="10" fontWeight="700" fill="#0284c7">
                        Group Member (Opted-In)
                      </text>
                    </g>
                  )}

                  {/* User Traveler Pin */}
                  {previewLayers.userLocation && (
                    <g
                      transform={`translate(${previewStage === 'warning' ? 392 : 240}, ${
                        previewStage === 'warning' ? 148 : 178
                      })`}
                    >
                      <circle r="16" fill="var(--accent-primary)" fillOpacity="0.22" />
                      <circle r="7" fill="var(--accent-primary)" stroke="#fff" strokeWidth="2" />
                      <text y="26" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--accent-primary)">
                        {previewStage === 'warning' ? 'YOU (Inside Boundary)' : 'YOU (±12m GPS)'}
                      </text>
                    </g>
                  )}
                </svg>
              </div>

              {/* Interactive 60s Confirmation Showcase Controls */}
              <div className="bg-travel-subtle border border-travel rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                {previewStage === 'outside' && (
                  <>
                    <div className="flex items-center gap-2 text-travel-secondary">
                      <Crosshair className="w-4 h-4 text-travel-success shrink-0" />
                      <span>Preview Status: Traveler is safely outside monitored danger boundaries.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewCountdown(60);
                        setPreviewStage('warning');
                      }}
                      className="btn-travel-secondary px-3 py-1.5 rounded-xl font-bold shrink-0"
                    >
                      Preview Boundary Entry
                    </button>
                  </>
                )}

                {previewStage === 'warning' && (
                  <>
                    <div className="flex items-center gap-2 text-travel-error font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        Boundary Entered • Escalates in{' '}
                        <span className="font-mono tabular-nums-clean">{previewCountdown}s</span> if unconfirmed
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewStage('confirmed')}
                        className="btn-travel-primary px-3 py-1.5 rounded-xl font-bold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Safe
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewStage('outside')}
                        className="btn-travel-secondary px-2.5 py-1.5 rounded-xl font-semibold"
                      >
                        Exit Zone
                      </button>
                    </div>
                  </>
                )}

                {previewStage === 'confirmed' && (
                  <>
                    <div className="flex items-center gap-2 text-travel-success font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Confirmed Safe — 60s countdown cancelled cleanly without escalation.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewStage('outside')}
                      className="btn-travel-secondary px-3 py-1.5 rounded-xl font-semibold shrink-0"
                    >
                      Reset Preview
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 pt-1">
                <img
                  src={indianHeritageImg}
                  alt="Warm illuminated Rajasthan courtyard dusk representing verified safe havens"
                  loading="lazy"
                  className="w-16 h-11 rounded-xl object-cover border border-travel shrink-0"
                />
                <p className="text-[11px] text-travel-muted leading-snug">
                  Safe Havens (police posts, verified stays, main rail stations) complement Danger Zones on the interactive Safety Map inside your account.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. TRAVEL GROUPS & CONSENT PRIVACY SECTION */}
      <section id="travel-groups" className="scroll-mt-20 py-16 px-4 sm:px-6 lg:px-8 border-b border-travel">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 order-2 lg:order-1">
            <div className="rounded-3xl overflow-hidden border border-travel bg-travel-card shadow-travel-card">
              <div className="aspect-[16/10] overflow-hidden">
                <img
                  src={indianGroupImg}
                  alt="Small group of young Indian travelers overlooking scenic hills at sunrise"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex items-center justify-between text-xs border-t border-travel">
                <span className="font-bold text-travel-primary">Registered Group Coordination</span>
                <span className="text-travel-accent font-semibold">Opt-In GPS • Persistent Chat</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 order-1 lg:order-2 space-y-4">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-travel-accent bg-travel-accent-soft px-3 py-1 rounded-full border border-travel">
              <Users className="w-3.5 h-3.5" />
              Travel Groups & Consensual Location Sharing
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-travel-primary tracking-tight">
              Stay synced with your group — without always-on tracking
            </h2>
            <p className="text-sm text-travel-secondary leading-relaxed">
              Every Travel Group uses hashed invitation tokens, server-verified membership checks (`403` blocked to outsiders), MongoDB-backed messaging, and explicit per-group consent controls for foreground GPS and danger-zone alerts.
            </p>
            <div className="space-y-2 text-xs text-travel-secondary">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-travel-accent shrink-0" />
                <span>Default OFF privacy — never leaks coordinates outside consented groups</span>
              </div>
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-travel-success shrink-0" />
                <span>One tap pauses tracking or erases coordinates from MongoDB immediately</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. SAVED PLACES + 8. INDIA EMERGENCY & 10 OFFLINE GUIDES */}
      <section id="india-guides" className="scroll-mt-20 py-16 px-4 sm:px-6 lg:px-8 bg-travel-subtle border-b border-travel">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Saved Places Highlight */}
          <div className="bg-travel-card border border-travel rounded-3xl p-6 sm:p-7 space-y-4 shadow-travel-card">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-travel-accent">
              <Bookmark className="w-4 h-4" />
              Dedicated Saved Places & OSM
            </div>
            <h3 className="text-xl font-extrabold text-travel-primary">
              Curate real hotels, food & station hubs — attach straight to trips
            </h3>
            <p className="text-xs sm:text-sm text-travel-secondary leading-relaxed">
              Query OpenStreetMap Nominatim for real Indian venues with verified coordinates, avoid duplicate saves automatically, and keep personal travel bookmarks completely separate from safety geofences.
            </p>
            <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-travel-primary">
              <span className="px-3 py-1 rounded-full bg-travel-subtle border border-travel">Vidisha</span>
              <span className="px-3 py-1 rounded-full bg-travel-subtle border border-travel">Bhopal</span>
              <span className="px-3 py-1 rounded-full bg-travel-subtle border border-travel">Jaipur</span>
              <span className="px-3 py-1 rounded-full bg-travel-subtle border border-travel">Varanasi</span>
              <span className="px-3 py-1 rounded-full bg-travel-subtle border border-travel">New Delhi</span>
            </div>
          </div>

          {/* India Emergency & Offline Guides Highlight */}
          <div className="bg-travel-card border border-travel rounded-3xl p-6 sm:p-7 space-y-4 shadow-travel-card">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-travel-accent">
              <PhoneCall className="w-4 h-4" />
              Official India Helplines & Offline Survival
            </div>
            <h3 className="text-xl font-extrabold text-travel-primary">
              112, 139, 108 & 10 actionable crisis guides bundled offline
            </h3>
            <p className="text-xs sm:text-sm text-travel-secondary leading-relaxed">
              Access MHA ERSS (112), Indian Railways RailMadad (139), state-qualified Ambulance (108), Women Helpline (1091), NHAI Highway Rescue (1033), and NDMA Disaster Control (1078) alongside 10 step-by-step offline emergency checklists.
            </p>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-travel-success bg-travel-success-soft px-3 py-1.5 rounded-xl border border-travel">
              <WifiOff className="w-3.5 h-3.5" />
              Available without network once loaded
            </div>
          </div>
        </div>
      </section>

      {/* 9. MULTI-THEME PREVIEW & 10. HOW IT WORKS */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 border-b border-travel">
        <div className="max-w-7xl mx-auto space-y-12">
          {/* Interactive Theme Strip */}
          <div className="bg-travel-card border border-travel rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-travel-card">
            <div className="space-y-1.5 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-travel-accent">
                <Palette className="w-4 h-4" /> Four Curated Nature-Inspired Palettes
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-travel-primary">
                Try TripMate themes live right now
              </h3>
              <p className="text-xs text-travel-secondary">
                Choose Forest, Ocean, Sand, or Slate across accessible Light and Dark modes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {THEME_PALETTES.map((fam) => (
                <button
                  key={fam.id}
                  type="button"
                  onClick={() => setThemeFamily(fam.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                    settings?.themeFamily === fam.id
                      ? 'btn-travel-primary border-transparent'
                      : 'bg-travel-subtle border-travel text-travel-primary hover:border-travel-accent'
                  }`}
                >
                  {fam.name}
                </button>
              ))}
            </div>
          </div>

          {/* 4-Step Flow */}
          <div id="how-it-works" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { step: '01', title: 'Create Trip', text: 'Enter origin, destination, and dates; auto-compute corridor distance.' },
              { step: '02', title: 'Build Itinerary & Saved Places', text: 'Log rail/bus/flight legs, stays, INR expenses, and OSM bookmarks.' },
              { step: '03', title: 'Configure Safety Map', text: 'Mark Safe Havens and Danger Zones around late-night halts or corridors.' },
              { step: '04', title: 'Coordinate in Groups', text: 'Invite trusted companions and keep GPS sharing voluntary and clear.' },
            ].map((item) => (
              <div key={item.step} className="bg-travel-subtle border border-travel rounded-2xl p-5 space-y-2">
                <span className="text-xs font-mono font-extrabold text-travel-accent">{item.step}</span>
                <h4 className="text-sm font-bold text-travel-primary">{item.title}</h4>
                <p className="text-xs text-travel-secondary leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 11. HONEST ARCHITECTURE & TRANSPARENCY + 12. ACCESSIBLE FAQ ACCORDION */}
      <section id="faq" className="scroll-mt-20 py-16 px-4 sm:px-6 lg:px-8 bg-travel-subtle border-b border-travel">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-travel-accent">
              Frequently Asked Questions & Engineering Honesty
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-travel-primary tracking-tight">
              Clear answers on data, privacy & capabilities
            </h2>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item) => (
              <details
                key={item.q}
                className="tm-faq group bg-travel-card border border-travel rounded-2xl overflow-hidden shadow-travel-card"
              >
                <summary className="px-5 py-4 cursor-pointer flex items-center justify-between gap-4 text-sm font-bold text-travel-primary select-none">
                  <span>{item.q}</span>
                  <ChevronDown className="w-4 h-4 text-travel-muted shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-5 pb-4 pt-1 text-xs sm:text-sm text-travel-secondary leading-relaxed border-t border-travel/60">
                  {item.a}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 13. FINAL CALL TO ACTION */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 border-b border-travel">
        <div className="max-w-4xl mx-auto bg-travel-card border border-travel rounded-3xl p-8 sm:p-10 text-center space-y-5 shadow-travel-elevated">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-travel-primary">
            Ready to plan your next Indian corridor calmly?
          </h2>
          <p className="text-xs sm:text-sm text-travel-secondary max-w-xl mx-auto">
            Create a clean cloud-synced account with zero dummy clutter, or launch the interactive sandbox to explore multi-leg planning, Safety Map geofences, and Travel Groups.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => (isAuthenticated ? setActivePage('overview') : onOpenAuth('register'))}
              className="btn-travel-primary px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2"
            >
              <span>Create Free Account</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {!isAuthenticated && (
              <button
                type="button"
                onClick={onEnterDemo}
                className="btn-travel-secondary px-5 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-travel-accent" />
                <span>Launch Interactive Demo</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 14. CREATOR ATTRIBUTION & FOOTER */}
      <footer className="py-10 px-4 sm:px-6 lg:px-8 bg-travel-card text-xs text-travel-secondary">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-extrabold text-sm text-travel-primary">
              <Compass className="w-4 h-4 text-travel-accent" />
              <span>TripMate</span>
            </div>
            <p className="text-travel-muted max-w-md">
              Built with React, Vite, Leaflet, OpenStreetMap, Express, and MongoDB for transparent personal & group travel across India.
            </p>
            <p className="text-travel-primary font-semibold pt-1">
              Created by Achintya Singh Chauhan — TripMate Team •{' '}
              <a
                href="mailto:achintyasinghchauhan999@gmail.com"
                className="text-travel-accent hover:underline inline-flex items-center gap-1"
              >
                <Mail className="w-3 h-3" /> achintyasinghchauhan999@gmail.com
              </a>
            </p>
          </div>

          <div className="flex flex-wrap gap-5 font-semibold text-travel-secondary">
            <a href="#features" onClick={(e) => scrollToSection(e, 'features')} className="hover:text-travel-accent transition">Features</a>
            <a href="#safety-map" onClick={(e) => scrollToSection(e, 'safety-map')} className="hover:text-travel-accent transition">Safety Map</a>
            <a href="#travel-groups" onClick={(e) => scrollToSection(e, 'travel-groups')} className="hover:text-travel-accent transition">Travel Groups</a>
            <a href="#india-guides" onClick={(e) => scrollToSection(e, 'india-guides')} className="hover:text-travel-accent transition">India Helplines</a>
            <a href="#faq" onClick={(e) => scrollToSection(e, 'faq')} className="hover:text-travel-accent transition">FAQ</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
