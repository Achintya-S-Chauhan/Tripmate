import React, { useState, useMemo } from 'react';
import {
  Search,
  MapPin,
  Compass,
  ShieldAlert,
  Shield,
  Users,
  BarChart2,
  Bookmark,
  ArrowRight,
  PhoneCall,
  Calendar,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { INDIA_EMERGENCY_DIRECTORY, INTERNATIONAL_CONSULAR_DIRECTORY, SAFETY_CHECKLISTS } from '../../data/mockData';

export default function QuickSearchModal() {
  const {
    isSearchOpen,
    setIsSearchOpen,
    journeys,
    savedPlaces,
    travelGroups,
    setActivePage,
    navigateToJourney,
    startSosSimulation,
  } = useApp();

  const [query, setQuery] = useState('');

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        { type: 'page', title: 'Overview Dashboard', subtitle: 'Live telemetry, active trip status, metrics', icon: Compass, action: () => { setActivePage('overview'); setIsSearchOpen(false); } },
        { type: 'page', title: 'My Journeys', subtitle: 'Plan routes, rail/bus/flight legs, stays & expenses', icon: Calendar, action: () => { setActivePage('journeys'); setIsSearchOpen(false); } },
        { type: 'page', title: 'Safety Map', subtitle: 'Dedicated Safe Havens, Danger Zones & Recent Alerts', icon: Shield, action: () => { setActivePage('safety-map'); setIsSearchOpen(false); } },
        { type: 'page', title: 'Travel Groups', subtitle: 'Group chat, invites, trip activity & consensual live sharing', icon: Users, action: () => { setActivePage('groups'); setIsSearchOpen(false); } },
        { type: 'page', title: 'Saved Places', subtitle: 'Bookmarked spots & real OpenStreetMap place discovery', icon: Bookmark, action: () => { setActivePage('saved-places'); setIsSearchOpen(false); } },
        { type: 'page', title: 'Emergency & Guides', subtitle: '112 / 139 / 108 India helplines & 10 offline survival guides', icon: ShieldAlert, action: () => { setActivePage('safety'); setIsSearchOpen(false); } },
        { type: 'page', title: 'Travel Insights', subtitle: 'INR budget & expense breakdowns across planned trips', icon: BarChart2, action: () => { setActivePage('insights'); setIsSearchOpen(false); } },
      ];
    }

    const results = [];

    journeys.forEach((j) => {
      if (
        (j.title || '').toLowerCase().includes(q) ||
        (j.destination || '').toLowerCase().includes(q) ||
        (j.origin || '').toLowerCase().includes(q) ||
        (j.summary || '').toLowerCase().includes(q)
      ) {
        results.push({
          type: 'journey',
          title: j.title,
          subtitle: `${j.destination} • ${j.status} • ${j.totalDays} Days`,
          icon: Compass,
          action: () => {
            navigateToJourney(j.id);
            setIsSearchOpen(false);
          },
        });
      }
    });

    savedPlaces
      .filter((sp) => sp.placeType !== 'safe_zone' && !sp.isSafeZone)
      .forEach((sp) => {
        if (
          (sp.name || '').toLowerCase().includes(q) ||
          (sp.city || '').toLowerCase().includes(q) ||
          (sp.category || '').toLowerCase().includes(q) ||
          (sp.tags || []).some((t) => t.toLowerCase().includes(q))
        ) {
          results.push({
            type: 'place',
            title: sp.name,
            subtitle: `${sp.city || ''}, ${sp.country || 'India'} • ${sp.category}`,
            icon: MapPin,
            action: () => {
              setActivePage('saved-places');
              setIsSearchOpen(false);
            },
          });
        }
      });

    (travelGroups || []).forEach((g) => {
      if (
        (g.name || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q) ||
        (g.linkedJourneyTitle || '').toLowerCase().includes(q)
      ) {
        results.push({
          type: 'group',
          title: g.name,
          subtitle: `${g.members?.length || 1} members${g.linkedJourneyTitle ? ` • ${g.linkedJourneyTitle}` : ''}`,
          icon: Users,
          action: () => {
            setActivePage('groups');
            setIsSearchOpen(false);
          },
        });
      }
    });

    INDIA_EMERGENCY_DIRECTORY.forEach((svc) => {
      if (
        svc.code.includes(q) ||
        svc.title.toLowerCase().includes(q) ||
        svc.desc.toLowerCase().includes(q) ||
        svc.tag.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'emergency',
          title: `${svc.code} — ${svc.title}`,
          subtitle: svc.source,
          icon: PhoneCall,
          action: () => {
            setActivePage('safety');
            setIsSearchOpen(false);
          },
        });
      }
    });

    INTERNATIONAL_CONSULAR_DIRECTORY.forEach((emb) => {
      if (
        emb.country.toLowerCase().includes(q) ||
        emb.missionName.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'consular',
          title: `${emb.missionName} (${emb.country})`,
          subtitle: emb.localEmergency,
          icon: PhoneCall,
          action: () => {
            setActivePage('safety');
            setIsSearchOpen(false);
          },
        });
      }
    });

    SAFETY_CHECKLISTS.forEach((guide) => {
      if (
        guide.category.toLowerCase().includes(q) ||
        (guide.tag || '').toLowerCase().includes(q)
      ) {
        results.push({
          type: 'guide',
          title: guide.category,
          subtitle: `Offline Guide • ${guide.tips?.length || 0} action steps`,
          icon: Shield,
          action: () => {
            setActivePage('safety');
            setIsSearchOpen(false);
          },
        });
      }
    });

    if ('sos emergency alert'.includes(q)) {
      results.push({
        type: 'action',
        title: 'Open Emergency SOS Console',
        subtitle: 'Launch confirmation guard & emergency status console',
        icon: ShieldAlert,
        action: () => {
          setIsSearchOpen(false);
          startSosSimulation();
        },
      });
    }

    return results;
  }, [query, journeys, savedPlaces, travelGroups, setActivePage, navigateToJourney, startSosSimulation, setIsSearchOpen]);

  if (!isSearchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-start justify-center pt-12 sm:pt-20 p-3 sm:p-4 bg-black/60 backdrop-blur-[2px] overscroll-contain animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
    >
      <div
        className="fixed inset-0"
        onClick={() => setIsSearchOpen(false)}
        aria-hidden="true"
      />
      <div
        className="relative w-full max-w-2xl bg-travel-card border border-travel rounded-2xl shadow-travel-elevated overflow-hidden z-10 flex flex-col animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-travel bg-travel-subtle">
          <Search className="w-5 h-5 text-travel-accent shrink-0 mr-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search journeys, places, embassy hotlines, or safety vault..."
            autoFocus
            aria-label="Search TripMate"
            className="w-full bg-transparent text-sm text-travel-primary placeholder:text-travel-muted focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search query"
              className="p-1 text-travel-muted hover:text-travel-primary rounded-lg mr-2"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <span className="text-[10px] bg-travel-card text-travel-secondary px-2 py-0.5 rounded font-medium border border-travel shrink-0">
            ESC
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-[60vh] overflow-y-auto overscroll-contain p-2 space-y-1">
          {searchResults.length === 0 ? (
            <div className="py-12 text-center text-travel-muted text-xs">
              No matching journeys, places, or safety entries found for "{query}".
            </div>
          ) : (
            searchResults.map((item, idx) => {
              const Icon = item.icon || Compass;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={item.action}
                  className="w-full text-left flex items-center justify-between p-3 rounded-xl hover:bg-travel-subtle cursor-pointer transition group border border-transparent hover:border-travel"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-travel-subtle flex items-center justify-center text-travel-accent group-hover:bg-travel-accent-soft transition shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-travel-secondary group-hover:text-travel-primary truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-travel-muted truncate mt-0.5">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-travel-muted group-hover:text-travel-accent shrink-0 ml-3 transition transform group-hover:translate-x-0.5" />
                </button>
              );
            })
          )}
        </div>

        {/* Search Footer */}
        <div className="px-4 py-2.5 bg-travel-subtle border-t border-travel flex items-center justify-between text-[11px] text-travel-secondary">
          <span>Select a result • Press ESC to close</span>
          <span className="text-travel-accent font-semibold">TripMate Search</span>
        </div>
      </div>
    </div>
  );
}
