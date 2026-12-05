import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Layers,
  Compass,
  AlertTriangle,
  ExternalLink,
  WifiOff,
  Navigation,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  Crosshair,
  Loader2,
  X,
  Shield,
  Eye,
  EyeOff,
} from 'lucide-react';
import { searchLocation, getCurrentBrowserPosition } from '../../services/geocoding';
import { useApp } from '../../context/AppContext';

// Fix for default Leaflet marker icons in bundlers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

export default function InteractiveMap({
  waypoints = [],
  routeGeometry = null,
  stays = [],
  places = [],
  savedZones = [],
  dangerZones: propDangerZones = null,
  recentAlerts = [],
  groupMemberMarkers = [],
  visibleLayers: propVisibleLayers = null,
  focusTarget = null,
  onSimulateGeofence = null,
  onSimulateDangerEntry = null,
  center = null,
  zoom = 13,
  currentLocation = null,
  height = '460px',
  interactive = true,
  destinationTitle = 'Expedition Route Map',
  onLocationSelect = null,
}) {
  const appContext = useApp();
  const dangerZones = propDangerZones || appContext?.dangerZones || [];
  const evaluateDangerZones = appContext?.evaluateDangerZones;
  const simulateDangerZoneEntry = onSimulateDangerEntry || appContext?.simulateDangerZoneEntry;
  const activeDangerBreaches = appContext?.activeDangerBreaches || [];
  const activeDangerBreach = appContext?.activeDangerBreach;
  const breachedZoneIdsKey = activeDangerBreaches
    .map((b) => `${b.zoneId || b.zone?.id}:${b.status}`)
    .sort()
    .join(',');
  const reportLiveGpsUpdate = appContext?.reportLiveGpsUpdate;
  const trackingResetNonce = appContext?.trackingResetNonce || 0;

  const visibleLayers = useMemo(
    () => ({
      safeZones: propVisibleLayers?.safeZones !== false,
      dangerZones: propVisibleLayers?.dangerZones !== false,
      recentAlerts: propVisibleLayers?.recentAlerts !== false,
      liveLocation: propVisibleLayers?.liveLocation !== false,
      route: propVisibleLayers?.route !== false,
    }),
    [
      propVisibleLayers?.safeZones,
      propVisibleLayers?.dangerZones,
      propVisibleLayers?.recentAlerts,
      propVisibleLayers?.liveLocation,
      propVisibleLayers?.route,
    ]
  );

  // Map Container & Instance Refs
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);

  // Dedicated Persistent LayerGroups (prevents map remounts and layer leaks)
  const waypointsLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const staysLayerRef = useRef(null);
  const placesLayerRef = useRef(null);
  const zonesLayerRef = useRef(null);
  const dangerZonesLayerRef = useRef(null);
  const recentAlertsLayerRef = useRef(null);
  const groupMembersLayerRef = useRef(null);
  const currentLocationLayerRef = useRef(null);
  const liveLocationLayerRef = useRef(null);

  // Single Mutable Live Location & Search Marker Refs
  const liveMarkerRef = useRef(null);
  const liveCircleRef = useRef(null);
  const searchMarkerRef = useRef(null);

  // Bounds Fingerprint Ref (ensures fitBounds is only called on genuine waypoint/route changes)
  const lastBoundsFingerprintRef = useRef('');

  // UI State
  const [mapError, setMapError] = useState(false);
  const [mapTileSource, setMapTileSource] = useState('osm'); // 'osm' | 'voyager'
  const [voyagerUnavailable, setVoyagerUnavailable] = useState(false);
  const activeTileSourceRef = useRef('osm');
  const [mapViewMode, setMapViewMode] = useState('leaflet'); // 'leaflet' | 'schematic'
  const [selectedWaypoint, setSelectedWaypoint] = useState(null);

  // Geocoding Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchDebounceRef = useRef(null);

  // Live Location & GPS Telemetry State
  const [isLiveTracking, setIsLiveTracking] = useState(false);
  const [followUser, setFollowUser] = useState(true);
  const followUserRef = useRef(true);
  const [gpsStatus, setGpsStatus] = useState('idle'); // 'idle' | 'waiting' | 'acquired' | 'low_accuracy' | 'denied' | 'unavailable' | 'timeout'
  const [gpsError, setGpsError] = useState(null);
  const [liveGps, setLiveGps] = useState(null);

  // GPS Watcher Tracking Refs
  const watchIdRef = useRef(null);
  const isFirstFixRef = useRef(true);

  // Keep followUserRef in sync with state for Leaflet event callbacks
  useEffect(() => {
    followUserRef.current = followUser;
  }, [followUser]);

  // Calculate default center if not explicitly provided
  const resolvedCenter = useMemo(() => {
    if (center && Array.isArray(center) && center.length === 2 && !isNaN(center[0]) && !isNaN(center[1])) {
      return center;
    }
    const firstWpWithCoords = waypoints.find((w) => w.coords && w.coords.length === 2 && !isNaN(w.coords[0]));
    if (firstWpWithCoords) {
      return firstWpWithCoords.coords;
    }
    const firstZoneWithCoords = savedZones.find(
      (z) => (z.coords && z.coords.length === 2) || (z.lat != null && z.lng != null)
    );
    if (firstZoneWithCoords) {
      return firstZoneWithCoords.coords || [firstZoneWithCoords.lat, firstZoneWithCoords.lng];
    }
    return [28.6139, 77.2090]; // Neutral fallback center
  }, [center, waypoints, savedZones]);

  // =========================================================================
  // 1. LEAFLET MAP INITIALIZATION (MOUNT ONCE PER CONTAINER)
  // =========================================================================
  useEffect(() => {
    if (mapViewMode !== 'leaflet') return;
    if (!mapContainerRef.current) return;

    // Do NOT re-initialize if map instance already exists
    if (mapInstanceRef.current) return;

    try {
      const map = L.map(mapContainerRef.current, {
        center: resolvedCenter,
        zoom: zoom,
        zoomControl: false,
        attributionControl: true,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      // LayerGroups for strict separation of concerns
      waypointsLayerRef.current = L.layerGroup().addTo(map);
      routeLayerRef.current = L.layerGroup().addTo(map);
      staysLayerRef.current = L.layerGroup().addTo(map);
      placesLayerRef.current = L.layerGroup().addTo(map);
      zonesLayerRef.current = L.layerGroup().addTo(map);
      dangerZonesLayerRef.current = L.layerGroup().addTo(map);
      recentAlertsLayerRef.current = L.layerGroup().addTo(map);
      groupMembersLayerRef.current = L.layerGroup().addTo(map);
      currentLocationLayerRef.current = L.layerGroup().addTo(map);
      liveLocationLayerRef.current = L.layerGroup().addTo(map);

      // Initialize Standard OpenStreetMap or CARTO Voyager tile layer (without watermarked retina suffix)
      const tileUrl =
        mapTileSource === 'osm'
          ? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
          : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';

      const tileAttribution =
        mapTileSource === 'osm'
          ? '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
          : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

      const tileLayer = L.tileLayer(tileUrl, {
        maxZoom: 19,
        subdomains: mapTileSource === 'osm' ? 'abc' : 'abcd',
        attribution: tileAttribution,
      }).addTo(map);

      tileLayer.on('tileerror', () => {
        if (activeTileSourceRef.current === 'voyager') {
          setVoyagerUnavailable(true);
          setMapTileSource('osm');
        }
      });

      tileLayerRef.current = tileLayer;

      // Detect manual user drag/pan to stop automatic following
      const handleUserDrag = () => {
        if (followUserRef.current) {
          followUserRef.current = false;
          setFollowUser(false);
        }
      };

      map.on('dragstart', handleUserDrag);

      // ResizeObserver to cleanly handle container sizing without repeated calls
      let resizeObserver = null;
      if (typeof window !== 'undefined' && window.ResizeObserver && mapContainerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (mapInstanceRef.current) {
            mapInstanceRef.current.invalidateSize({ debounceMoveend: true });
          }
        });
        resizeObserver.observe(mapContainerRef.current);
      }

      // Initial layout tick
      setTimeout(() => {
        map.invalidateSize();
      }, 150);

      mapInstanceRef.current = map;

      return () => {
        if (resizeObserver) resizeObserver.disconnect();
        map.off('dragstart', handleUserDrag);
        map.remove();
        mapInstanceRef.current = null;
        tileLayerRef.current = null;
        waypointsLayerRef.current = null;
        routeLayerRef.current = null;
        staysLayerRef.current = null;
        placesLayerRef.current = null;
        zonesLayerRef.current = null;
        dangerZonesLayerRef.current = null;
        recentAlertsLayerRef.current = null;
        groupMembersLayerRef.current = null;
        currentLocationLayerRef.current = null;
        liveLocationLayerRef.current = null;
        liveMarkerRef.current = null;
        liveCircleRef.current = null;
        searchMarkerRef.current = null;
      };
    } catch (err) {
      console.warn('Leaflet map initialization error, falling back to schematic:', err);
      setMapError(true);
      setMapViewMode('schematic');
    }
  }, [mapViewMode]);

  // =========================================================================
  // 2. SEAMLESS TILE SOURCE SWITCHING & INDEPENDENT LAYER VISIBILITY TOGGLES
  // =========================================================================
  useEffect(() => {
    activeTileSourceRef.current = mapTileSource;
    if (!mapInstanceRef.current || !tileLayerRef.current) return;
    const tileUrl =
      mapTileSource === 'osm'
        ? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';
    tileLayerRef.current.setUrl(tileUrl);
  }, [mapTileSource]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || mapViewMode !== 'leaflet') return;

    const toggleLayer = (ref, visible) => {
      if (!ref.current) return;
      if (visible && !map.hasLayer(ref.current)) map.addLayer(ref.current);
      if (!visible && map.hasLayer(ref.current)) map.removeLayer(ref.current);
    };

    toggleLayer(zonesLayerRef, visibleLayers.safeZones);
    toggleLayer(dangerZonesLayerRef, visibleLayers.dangerZones);
    toggleLayer(recentAlertsLayerRef, visibleLayers.recentAlerts);
    toggleLayer(liveLocationLayerRef, visibleLayers.liveLocation);
    toggleLayer(waypointsLayerRef, visibleLayers.route);
    toggleLayer(routeLayerRef, visibleLayers.route);
    toggleLayer(staysLayerRef, visibleLayers.route);
    toggleLayer(placesLayerRef, visibleLayers.route);
  }, [visibleLayers, mapViewMode]);

  // Smooth pan when caller focuses a specific alert or zone from Recent Alerts
  useEffect(() => {
    if (!focusTarget?.coords || focusTarget.coords.length !== 2) return;
    if (mapInstanceRef.current && mapViewMode === 'leaflet') {
      mapInstanceRef.current.flyTo(focusTarget.coords, focusTarget.zoom || 15, { duration: 0.9 });
    }
  }, [focusTarget, mapViewMode]);

  // =========================================================================
  // 3. WAYPOINTS, ROUTES, STAYS, PLACES & ZONES (ISOLATED FROM GPS)
  // =========================================================================
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || mapViewMode !== 'leaflet') return;

    // Clear previous vector layers cleanly
    waypointsLayerRef.current?.clearLayers();
    routeLayerRef.current?.clearLayers();
    staysLayerRef.current?.clearLayers();
    placesLayerRef.current?.clearLayers();
    zonesLayerRef.current?.clearLayers();
    dangerZonesLayerRef.current?.clearLayers();
    recentAlertsLayerRef.current?.clearLayers();
    groupMembersLayerRef.current?.clearLayers();
    currentLocationLayerRef.current?.clearLayers();

    const boundsLatLngs = [];

    // 1. Waypoints
    const totalWp = waypoints.length;
    waypoints.forEach((wp, index) => {
      if (!wp.coords || wp.coords.length !== 2 || isNaN(wp.coords[0]) || isNaN(wp.coords[1])) {
        return;
      }
      boundsLatLngs.push(wp.coords);

      const isOrigin = index === 0 || wp.isOrigin;
      const isDestination = index === totalWp - 1 || wp.isDestination;
      const isCompleted = wp.completed;
      const isNext = wp.isNext;

      let bg = '#1e293b';
      let borderColor = '#ffffff';
      let label = `${index + 1}`;
      let role = 'Stop';

      if (isOrigin) {
        bg = '#244C3A';
        borderColor = '#8FB99A';
        label = 'START';
        role = 'Origin';
      } else if (isDestination) {
        bg = '#1B382B';
        borderColor = '#DCE9DF';
        label = 'DEST';
        role = 'Destination';
      } else if (isCompleted) {
        bg = '#10b981';
        borderColor = '#a7f3d0';
      } else if (isNext) {
        bg = '#C7795B';
        borderColor = '#F9EFEA';
      }

      const markerHtml = `
        <div style="
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: ${isOrigin || isDestination ? '48px' : '32px'};
          height: 32px;
          padding: 0 6px;
          border-radius: 9999px;
          background: ${bg};
          border: 2px solid ${borderColor};
          color: #ffffff;
          font-weight: 800;
          font-size: ${isOrigin || isDestination ? '10px' : '12px'};
          letter-spacing: ${isOrigin || isDestination ? '0.05em' : 'normal'};
          box-shadow: 0 4px 14px rgba(0,0,0,0.6);
          cursor: pointer;
        ">
          ${label}
        </div>
      `;

      const customIcon = L.divIcon({
        html: markerHtml,
        className: 'custom-wp-icon',
        iconSize: [isOrigin || isDestination ? 48 : 32, 32],
        iconAnchor: [isOrigin || isDestination ? 24 : 16, 16],
        popupAnchor: [0, -18],
      });

      const marker = L.marker(wp.coords, { icon: customIcon }).addTo(waypointsLayerRef.current);

      const popupContent = `
        <div style="min-width: 190px; padding: 4px;">
          <div style="font-size: 10px; text-transform: uppercase; color: ${
            isOrigin ? 'var(--accent-primary)' : isDestination ? 'var(--color-success)' : 'var(--accent-secondary)'
          }; font-weight: 800; letter-spacing: 0.05em; margin-bottom: 2px;">
            ${role.toUpperCase()} • Stop #${index + 1}
          </div>
          <div style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">
            ${wp.title}
          </div>
          ${
            wp.time
              ? `<div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 3px;">Planned: ${wp.time}</div>`
              : ''
          }
          ${
            wp.notes
              ? `<div style="font-size: 11px; color: var(--text-secondary); background: var(--bg-subtle); padding: 4px 8px; border-radius: 6px; margin-top: 4px; border: 1px solid var(--border-subtle);">${wp.notes}</div>`
              : ''
          }
          <div style="font-size: 10px; font-variant-numeric: tabular-nums; color: var(--text-muted); margin-top: 5px;">
            Coords: ${wp.coords[0].toFixed(4)}, ${wp.coords[1].toFixed(4)}
          </div>
        </div>
      `;

      marker.bindPopup(popupContent);
      marker.on('click', () => {
        setSelectedWaypoint(wp);
      });
    });

    // 2. Route Polyline
    const isRoadGeometry = Array.isArray(routeGeometry) && routeGeometry.length > 1;
    const polylineCoords = isRoadGeometry ? routeGeometry : boundsLatLngs.length > 1 ? boundsLatLngs : null;

    if (polylineCoords) {
      L.polyline(polylineCoords, {
        color: '#4E7A5A',
        weight: 4,
        opacity: 0.9,
        dashArray: isRoadGeometry ? undefined : '6, 8',
        lineCap: 'round',
      }).addTo(routeLayerRef.current);

      if (isRoadGeometry) {
        polylineCoords.forEach((pt) => {
          if (Array.isArray(pt) && pt.length === 2 && !isNaN(pt[0])) {
            boundsLatLngs.push(pt);
          }
        });
      }
    }

    // 3. Stays / Accommodations
    if (Array.isArray(stays) && stays.length > 0) {
      stays.forEach((stay) => {
        if (!stay.coords || stay.coords.length !== 2 || isNaN(stay.coords[0])) return;
        boundsLatLngs.push(stay.coords);

        const stayIconHtml = `
          <div style="
            display: flex; align-items: center; justify-content: center;
            width: 32px; height: 32px; border-radius: 9999px;
            background: #C7795B; border: 2px solid #F9EFEA;
            color: white; font-size: 14px; box-shadow: 0 4px 12px rgba(0,0,0,0.6);
          ">
            🏨
          </div>
        `;

        const stayMarker = L.marker(stay.coords, {
          icon: L.divIcon({ html: stayIconHtml, className: 'stay-marker', iconSize: [32, 32], iconAnchor: [16, 16] }),
        }).addTo(staysLayerRef.current);

        stayMarker.bindPopup(`
          <div style="min-width: 170px; padding: 2px;">
            <div style="font-size: 9px; text-transform: uppercase; color: var(--accent-secondary); font-weight: 800; margin-bottom: 2px;">ACCOMMODATION</div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary);">${stay.name}</div>
            ${stay.address ? `<div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">${stay.address}</div>` : ''}
            ${stay.totalPrice ? `<div style="font-size: 11px; color: var(--color-success); font-weight: 700; margin-top: 4px;">${stay.currency || 'USD'} ${stay.totalPrice}</div>` : ''}
          </div>
        `);
      });
    }

    // 4. Places to Visit
    if (Array.isArray(places) && places.length > 0) {
      places.forEach((place) => {
        if (!place.coords || place.coords.length !== 2 || isNaN(place.coords[0])) return;
        boundsLatLngs.push(place.coords);

        const placeIconHtml = `
          <div style="
            display: flex; align-items: center; justify-content: center;
            width: 30px; height: 30px; border-radius: 9999px;
            background: #4E7A5A; border: 2px solid #DCE9DF;
            color: white; font-size: 13px; box-shadow: 0 4px 12px rgba(0,0,0,0.6);
          ">
            📍
          </div>
        `;

        const placeMarker = L.marker(place.coords, {
          icon: L.divIcon({ html: placeIconHtml, className: 'place-marker', iconSize: [30, 30], iconAnchor: [15, 15] }),
        }).addTo(placesLayerRef.current);

        placeMarker.bindPopup(`
          <div style="min-width: 170px; padding: 2px;">
            <div style="font-size: 9px; text-transform: uppercase; color: var(--accent-primary); font-weight: 800; margin-bottom: 2px;">${(place.category || 'PLACE').toUpperCase()}</div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary);">${place.title}</div>
            ${place.address ? `<div style="font-size: 11px; color: var(--text-secondary); margin-top: 2px;">${place.address}</div>` : ''}
            ${place.visitTime ? `<div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">Time: ${place.visitTime}</div>` : ''}
          </div>
        `);
      });
    }

    // 5. Geofence Safe Zones
    if (savedZones && savedZones.length > 0) {
      savedZones.forEach((zone) => {
        const zoneCoords =
          zone.coords && zone.coords.length === 2
            ? zone.coords
            : zone.lat != null && zone.lng != null
            ? [parseFloat(zone.lat), parseFloat(zone.lng)]
            : null;

        if (!zoneCoords || isNaN(zoneCoords[0]) || isNaN(zoneCoords[1])) return;
        boundsLatLngs.push(zoneCoords);

        const radius = zone.radiusMeters || 250;
        const isInside = zone.currentStatus === 'inside';

        let zoneColor = '#10b981';
        if (zone.category === 'Checkpoint' || zone.category === 'Emergency') zoneColor = '#f43f5e';
        else if (zone.category === 'Hotel' || zone.category === 'Lodging') zoneColor = '#06b6d4';
        else if (zone.category === 'Tourist Spot' || zone.category === 'Sights') zoneColor = '#a855f7';
        else if (zone.category === 'Dining') zoneColor = '#f59e0b';
        else if (zone.category === 'Transit Hub' || zone.category === 'Transit') zoneColor = '#10b981';

        L.circle(zoneCoords, {
          radius: radius,
          color: zoneColor,
          fillColor: zoneColor,
          fillOpacity: isInside ? 0.3 : 0.12,
          weight: isInside ? 2.5 : 1.5,
          dashArray: isInside ? null : '5, 5',
        }).addTo(zonesLayerRef.current);

        const zoneMarkerHtml = `
          <div style="
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 4px 8px;
            border-radius: 9999px;
            background: #202923;
            border: 2px solid ${zoneColor};
            color: #ffffff;
            font-weight: 800;
            font-size: 11px;
            box-shadow: 0 4px 14px rgba(0,0,0,0.8);
            cursor: pointer;
            white-space: nowrap;
            ${isInside ? 'box-shadow: 0 0 16px ' + zoneColor + ';' : ''}
          ">
            <span style="width: 7px; height: 7px; border-radius: 9999px; background: ${
              isInside ? '#10b981' : zoneColor
            };"></span>
            <span>${zone.name ? zone.name.split(' ')[0] : 'Zone'}</span>
            <span style="font-size: 9px; opacity: 0.8; font-family: monospace; background: rgba(255,255,255,0.1); padding: 1px 4px; border-radius: 4px;">${radius}m</span>
          </div>
        `;

        const zoneDivIcon = L.divIcon({
          html: zoneMarkerHtml,
          className: 'custom-zone-icon',
          iconSize: [90, 28],
          iconAnchor: [45, 14],
          popupAnchor: [0, -16],
        });

        const zoneMarker = L.marker(zoneCoords, { icon: zoneDivIcon }).addTo(zonesLayerRef.current);

        const zonePopupHtml = `
          <div style="min-width: 220px; padding: 4px;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
              <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: ${zoneColor}; letter-spacing: 0.05em;">
                ${zone.category} • Safe Perimeter
              </span>
              <span style="font-size: 9px; font-family: inherit; background: ${
                isInside ? 'var(--color-success-bg)' : 'var(--bg-subtle)'
              }; color: ${isInside ? 'var(--color-success)' : 'var(--text-secondary)'}; padding: 2px 6px; border-radius: 4px; font-weight: 700; border: 1px solid var(--border-subtle);">
                ${isInside ? '● INSIDE ZONE' : '○ OUTSIDE ZONE'}
              </span>
            </div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">
              ${zone.name}
            </div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 6px;">
              ${zone.address || zone.city || 'Saved Location'} • Radius: <strong>${radius}m</strong>
            </div>
            ${
              zone.notes
                ? `<div style="font-size: 11px; color: var(--text-secondary); background: var(--bg-subtle); padding: 5px 8px; border-radius: 6px; margin-bottom: 8px; border: 1px solid var(--border-subtle);">"${zone.notes}"</div>`
                : ''
            }
            <div style="font-size: 10px; font-variant-numeric: tabular-nums; color: var(--text-muted); margin-bottom: 6px;">
              Lat: ${zoneCoords[0].toFixed(4)}, Lng: ${zoneCoords[1].toFixed(4)}
            </div>
            ${
              onSimulateGeofence
                ? `
              <div style="display: flex; gap: 6px; padding-top: 6px; border-top: 1px solid var(--border-subtle);">
                <button data-action="simulate-entry" data-zone-id="${
                  zone.id || zone._id
                }" style="flex: 1; padding: 6px 8px; border-radius: 6px; background: var(--accent-primary); color: var(--accent-primary-fg); font-size: 11px; font-weight: 700; border: none; cursor: pointer;">
                  Simulate Entry
                </button>
                <button data-action="simulate-exit" data-zone-id="${
                  zone.id || zone._id
                }" style="flex: 1; padding: 6px 8px; border-radius: 6px; background: var(--bg-subtle); color: var(--text-primary); font-size: 11px; font-weight: 600; border: 1px solid var(--border-subtle); cursor: pointer;">
                  Simulate Exit
                </button>
              </div>
            `
                : ''
            }
          </div>
        `;

        zoneMarker.bindPopup(zonePopupHtml);
      });
    }

    // 6. Monitored Danger Zones (Hazard perimeters with amber/crimson hatching & distinct marker)
    if (dangerZones && dangerZones.length > 0) {
      dangerZones.forEach((zone) => {
        if (!zone.isActive) return;
        const zoneId = zone.id || zone._id;
        const zoneCoords = zone.coords && zone.coords.length === 2
          ? zone.coords
          : zone.lat != null && zone.lng != null
          ? [parseFloat(zone.lat), parseFloat(zone.lng)]
          : null;

        if (!zoneCoords || isNaN(zoneCoords[0]) || isNaN(zoneCoords[1])) return;
        boundsLatLngs.push(zoneCoords);

        const radius = zone.radiusMeters || 300;
        const isBreached =
          activeDangerBreaches.some((b) => (b.zoneId || b.zone?.id) === zoneId) ||
          (activeDangerBreach && (activeDangerBreach.zone?.id || activeDangerBreach.zone?._id) === zoneId);

        // Circle perimeter with red/amber styling
        L.circle(zoneCoords, {
          radius: radius,
          color: isBreached ? '#dc2626' : '#ef4444',
          fillColor: isBreached ? '#b91c1c' : '#ef4444',
          fillOpacity: isBreached ? 0.35 : 0.16,
          weight: isBreached ? 3 : 2,
          dashArray: '6, 6',
        }).addTo(dangerZonesLayerRef.current);

        const hazardMarkerHtml = `
          <div style="
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 4px 8px;
            border-radius: 9999px;
            background: #450a0a;
            border: 2px solid ${isBreached ? '#f87171' : '#ef4444'};
            color: #ffffff;
            font-weight: 800;
            font-size: 11px;
            box-shadow: 0 4px 14px rgba(239, 68, 68, 0.45);
            cursor: pointer;
            white-space: nowrap;
            ${isBreached ? 'box-shadow: 0 0 16px #ef4444;' : ''}
          ">
            <span>⚠️</span>
            <span>${zone.name ? zone.name.split(' ')[0] : 'Danger'}</span>
            <span style="font-size: 9px; opacity: 0.9; font-family: monospace; background: rgba(255,255,255,0.2); padding: 1px 4px; border-radius: 4px;">${radius}m</span>
          </div>
        `;

        const hazardDivIcon = L.divIcon({
          html: hazardMarkerHtml,
          className: 'custom-hazard-icon',
          iconSize: [90, 28],
          iconAnchor: [45, 14],
          popupAnchor: [0, -16],
        });

        const hazardMarker = L.marker(zoneCoords, { icon: hazardDivIcon }).addTo(dangerZonesLayerRef.current);

        const hazardPopupHtml = `
          <div style="min-width: 220px; padding: 4px;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
              <span style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: var(--color-error); letter-spacing: 0.05em;">
                HAZARD PERIMETER
              </span>
              <span style="font-size: 9px; background: var(--color-error-bg); color: var(--color-error); padding: 2px 6px; border-radius: 4px; font-weight: 700; border: 1px solid var(--border-subtle);">
                ${zone.hazardType || 'Hazard Zone'}
              </span>
            </div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-bottom: 3px;">
              ${zone.name}
            </div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 6px;">
              Perimeter: <strong>${radius}m radius</strong>
            </div>
            ${zone.notes ? `<div style="font-size: 11px; color: var(--color-error); background: var(--color-error-bg); padding: 5px 8px; border-radius: 6px; margin-bottom: 8px; border: 1px solid var(--border-subtle);">${zone.notes}</div>` : ''}
            <button
              type="button"
              data-action="simulate-danger-entry"
              data-danger-id="${zone.id}"
              style="width: 100%; padding: 6px 10px; background: var(--color-error); color: #ffffff; border: none; border-radius: 6px; font-size: 11px; font-weight: 700; cursor: pointer;"
            >
              Simulate GPS Entry (Test 60s Timer)
            </button>
          </div>
        `;

        hazardMarker.bindPopup(hazardPopupHtml);
      });
    }

    // 6B. Recently Alerted Danger Areas Layer (Real account events with coordinates)
    if (Array.isArray(recentAlerts) && recentAlerts.length > 0 && recentAlertsLayerRef.current) {
      const seenAlertCoords = new Set();
      recentAlerts.forEach((evt) => {
        const c = Array.isArray(evt.coords) && evt.coords.length === 2 ? evt.coords : null;
        if (!c || isNaN(c[0]) || isNaN(c[1])) return;
        const coordKey = `${evt.placeId || evt.placeName}_${Number(c[0]).toFixed(4)}_${Number(c[1]).toFixed(4)}`;
        if (seenAlertCoords.has(coordKey)) return;
        seenAlertCoords.add(coordKey);

        const isEsc = evt.eventType === 'ESCALATION_TRIGGERED' || evt.eventType === 'SOS_ACTIVATED';
        const alertColor = isEsc ? '#e11d48' : '#d97706';

        L.circle(c, {
          radius: Math.max(120, Number(evt.radiusMeters) || 250),
          color: alertColor,
          fillColor: alertColor,
          fillOpacity: 0.14,
          weight: 2,
          dashArray: '3, 5',
        }).addTo(recentAlertsLayerRef.current);

        const alertMarker = L.circleMarker(c, {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: alertColor,
          fillOpacity: 0.95,
        }).addTo(recentAlertsLayerRef.current);

        alertMarker.bindPopup(`
          <div style="min-width: 190px; padding: 3px;">
            <div style="font-size: 9px; font-weight: 800; color: ${alertColor}; text-transform: uppercase; letter-spacing: 0.05em;">
              RECENT ALERT • ${(evt.eventType || 'EVENT').replace(/_/g, ' ')}
            </div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-top: 2px;">
              ${evt.placeName || 'Alert Area'}
            </div>
            <div style="font-size: 11px; color: var(--text-secondary); margin-top: 3px;">
              ${evt.timestamp || 'Recent'}
            </div>
          </div>
        `);
      });
    }

    // 6C. Opted-in Travel Group Member Pins (Strictly consented members only)
    if (Array.isArray(groupMemberMarkers) && groupMemberMarkers.length > 0 && groupMembersLayerRef.current) {
      groupMemberMarkers.forEach((gm) => {
        if (!Number.isFinite(gm.lat) || !Number.isFinite(gm.lng)) return;
        const gmHtml = `
          <div style="display:flex;align-items:center;gap:5px;padding:4px 8px;border-radius:9999px;background:var(--accent-primary);color:var(--accent-primary-fg);font-size:11px;font-weight:700;border:2px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.35);white-space:nowrap;">
            <span>${(gm.name || 'Member').split(' ')[0]}</span>
            ${gm.isStale ? '<span style="font-size:9px;opacity:0.85;">(stale)</span>' : ''}
          </div>
        `;
        const gmMarker = L.marker([gm.lat, gm.lng], {
          icon: L.divIcon({
            html: gmHtml,
            className: 'group-member-marker',
            iconSize: [96, 26],
            iconAnchor: [48, 13],
          }),
        }).addTo(groupMembersLayerRef.current);

        const freshnessText =
          gm.ageSeconds != null
            ? gm.ageSeconds < 60
              ? `Updated ${gm.ageSeconds}s ago`
              : `Updated ${Math.floor(gm.ageSeconds / 60)}m ago`
            : 'Shared position';

        gmMarker.bindPopup(`
          <div style="min-width: 180px; padding: 3px;">
            <div style="font-size: 10px; font-weight: 800; color: var(--accent-primary); text-transform: uppercase;">
              GROUP MEMBER LOCATION
            </div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-top: 2px;">
              ${gm.name}
            </div>
            <div style="font-size: 11px; color: ${gm.isStale ? 'var(--color-warning)' : 'var(--color-success)'}; font-weight: 600; margin-top: 3px;">
              ${freshnessText}${gm.isStale ? ' (Not live)' : ''}
            </div>
            ${gm.accuracy ? `<div style="font-size: 10px; color: var(--text-muted); margin-top: 2px;">Accuracy: ±${gm.accuracy}m</div>` : ''}
          </div>
        `);
      });
    }

    // 7. Optional Reported Expedition Position (Static Journey Prop)
    if (currentLocation && currentLocation.coords && currentLocation.coords.length === 2) {
      boundsLatLngs.push(currentLocation.coords);
      const radarHtml = `
        <div style="position: relative; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center;">
          <div style="position: absolute; inset: -8px; border-radius: 9999px; background: rgba(143, 185, 154, 0.4); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
          <div style="width: 14px; height: 14px; border-radius: 9999px; background: #8FB99A; border: 2.5px solid #ffffff; box-shadow: 0 0 8px rgba(0,0,0,0.3);"></div>
        </div>
      `;

      const radarIcon = L.divIcon({
        html: radarHtml,
        className: 'current-pos-icon',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -14],
      });

      const currentMarker = L.marker(currentLocation.coords, { icon: radarIcon }).addTo(currentLocationLayerRef.current);
      currentMarker.bindPopup(`
        <div style="font-size: 13px; font-weight: 700; color: var(--accent-primary);">
          Reported Expedition Position
          <div style="font-size: 11px; color: var(--text-primary); font-weight: 500; margin-top: 2px;">
            ${currentLocation.name || 'Waymark'}
          </div>
          <div style="font-size: 10px; color: var(--text-muted); margin-top: 4px;">
            Updated: ${currentLocation.updatedAgo || 'Active'}
          </div>
        </div>
      `);
    }

    // STRICT FINGERPRINT CHECK: Only call fitBounds if waypoints or route actually changed
    // Never call fitBounds on live GPS telemetry updates!
    const boundsFingerprint = JSON.stringify(
      boundsLatLngs.map((c) => [Math.round(c[0] * 1000) / 1000, Math.round(c[1] * 1000) / 1000])
    );

    if (boundsFingerprint !== lastBoundsFingerprintRef.current && boundsLatLngs.length > 0) {
      lastBoundsFingerprintRef.current = boundsFingerprint;
      if (boundsLatLngs.length > 1) {
        map.fitBounds(L.latLngBounds(boundsLatLngs), { padding: [40, 40], maxZoom: 16 });
      } else if (boundsLatLngs.length === 1) {
        map.setView(boundsLatLngs[0], 14);
      }
    }

    // Attach popup action delegation cleanly with cleanup (supports both Safe Zones and Danger Zones)
    const handlePopupOpen = (e) => {
      const popupContainer = e.popup?._container;
      if (!popupContainer) return;
      const entryBtn = popupContainer.querySelector('[data-action="simulate-entry"]');
      const exitBtn = popupContainer.querySelector('[data-action="simulate-exit"]');
      const dangerBtn = popupContainer.querySelector('[data-action="simulate-danger-entry"]');
      if (entryBtn) {
        entryBtn.onclick = () => {
          const zid = entryBtn.getAttribute('data-zone-id');
          if (onSimulateGeofence) onSimulateGeofence(zid, 'ENTRY');
          map.closePopup();
        };
      }
      if (exitBtn) {
        exitBtn.onclick = () => {
          const zid = exitBtn.getAttribute('data-zone-id');
          if (onSimulateGeofence) onSimulateGeofence(zid, 'EXIT');
          map.closePopup();
        };
      }
      if (dangerBtn) {
        dangerBtn.onclick = () => {
          const dzId = dangerBtn.getAttribute('data-danger-id');
          if (simulateDangerZoneEntry) simulateDangerZoneEntry(dzId);
          map.closePopup();
        };
      }
    };

    map.on('popupopen', handlePopupOpen);
    return () => {
      map.off('popupopen', handlePopupOpen);
    };
  }, [waypoints, routeGeometry, stays, places, savedZones, dangerZones, recentAlerts, groupMemberMarkers, breachedZoneIdsKey, currentLocation, mapViewMode, onSimulateGeofence, simulateDangerZoneEntry]);

  // Stop live tracking immediately when user logs out, changes accounts, or resets tracking in context
  useEffect(() => {
    if (trackingResetNonce > 0) {
      setIsLiveTracking(false);
    }
  }, [trackingResetNonce]);

  // =========================================================================
  // 4. ROBUST LIVE GEOLOCATION WATCHER (SINGLE WATCHER, SMOOTH UPDATES)
  // =========================================================================
  useEffect(() => {
    // If live tracking is disabled, clean up watcher and marker immediately
    if (!isLiveTracking) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (liveMarkerRef.current) {
        liveMarkerRef.current.remove();
        liveMarkerRef.current = null;
      }
      if (liveCircleRef.current) {
        liveCircleRef.current.remove();
        liveCircleRef.current = null;
      }
      setGpsStatus('idle');
      setGpsError(null);
      setLiveGps(null);
      if (reportLiveGpsUpdate) {
        reportLiveGpsUpdate({ isTracking: false, gpsStatus: 'idle', liveGps: null, gpsError: null });
      }
      return;
    }

    // Verify browser support
    if (!navigator.geolocation) {
      setGpsStatus('unavailable');
      setGpsError('Geolocation is not supported by your browser.');
      setIsLiveTracking(false);
      if (reportLiveGpsUpdate) {
        reportLiveGpsUpdate({
          isTracking: false,
          gpsStatus: 'unavailable',
          liveGps: null,
          gpsError: 'Geolocation is not supported by your browser.',
        });
      }
      return;
    }

    // Clear any pre-existing watcher before registering a new one
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setGpsStatus('waiting');
    setGpsError(null);
    if (reportLiveGpsUpdate) {
      reportLiveGpsUpdate({ isTracking: true, gpsStatus: 'waiting', gpsError: null });
    }
    isFirstFixRef.current = true;

    const onGpsSuccess = (pos) => {
      const { latitude: lat, longitude: lng, accuracy, heading, speed } = pos.coords;

      // Filter obviously invalid or NaN coordinates
      if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return;
      }

      // Filter wild readings with accuracy > 5000m
      if (accuracy > 5000) {
        setGpsStatus('low_accuracy');
        if (reportLiveGpsUpdate) {
          reportLiveGpsUpdate({ isTracking: true, gpsStatus: 'low_accuracy' });
        }
        return;
      }

      const isLowAcc = accuracy > 100;
      const gpsFix = {
        lat,
        lng,
        coords: [lat, lng],
        accuracy: Math.round(accuracy),
        heading: heading != null ? Math.round(heading) : null,
        speed: speed != null ? Math.round(speed * 3.6) : null,
        timestamp: pos.timestamp,
      };
      setGpsStatus(isLowAcc ? 'low_accuracy' : 'acquired');
      setLiveGps(gpsFix);
      if (reportLiveGpsUpdate) {
        reportLiveGpsUpdate({
          isTracking: true,
          gpsStatus: isLowAcc ? 'low_accuracy' : 'acquired',
          liveGps: gpsFix,
          gpsError: null,
        });
      }

      // Real Danger-Zone Geofencing evaluation (applies MAX_GEOFENCE_ACCURACY_METERS & tolerance)
      if (evaluateDangerZones) {
        evaluateDangerZones([lat, lng], accuracy);
      }

      const map = mapInstanceRef.current;
      if (!map || !liveLocationLayerRef.current) return;

      // 1. Single Live Location Marker: Update with setLatLng (NEVER recreate)
      if (!liveMarkerRef.current) {
        const liveDivIcon = L.divIcon({
          html: `
            <div style="position: relative; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;">
              <div style="position: absolute; inset: -8px; border-radius: 9999px; background: rgba(143, 185, 154, 0.45); animation: ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
              <div style="width: 16px; height: 16px; border-radius: 9999px; background: #8FB99A; border: 3px solid #ffffff; box-shadow: 0 2px 8px rgba(0,0,0,0.5);"></div>
            </div>
          `,
          className: 'user-live-gps-icon',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          popupAnchor: [0, -16],
        });

        const marker = L.marker([lat, lng], {
          icon: liveDivIcon,
          zIndexOffset: 1500,
        }).addTo(liveLocationLayerRef.current);

        marker.bindPopup(`
          <div style="min-width: 180px; padding: 4px;">
            <div style="font-size: 10px; font-weight: 800; color: var(--accent-primary); text-transform: uppercase; margin-bottom: 2px;">
              Live Device Location
            </div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-primary);">
              You are here
            </div>
            <div style="font-size: 11px; color: var(--text-secondary); font-variant-numeric: tabular-nums; margin-top: 4px;">
              ${lat.toFixed(5)}°N, ${lng.toFixed(5)}°E
            </div>
            <div style="font-size: 10px; color: var(--text-muted); margin-top: 2px;">
              GPS Accuracy: ±${Math.round(accuracy)}m
            </div>
          </div>
        `);

        liveMarkerRef.current = marker;
      } else {
        liveMarkerRef.current.setLatLng([lat, lng]);
        const popup = liveMarkerRef.current.getPopup();
        if (popup && popup.isOpen()) {
          popup.setContent(`
            <div style="min-width: 180px; padding: 4px;">
              <div style="font-size: 10px; font-weight: 800; color: var(--accent-primary); text-transform: uppercase; margin-bottom: 2px;">
                Live Device Location
              </div>
              <div style="font-size: 13px; font-weight: 700; color: var(--text-primary);">
                You are here
              </div>
              <div style="font-size: 11px; color: var(--text-secondary); font-variant-numeric: tabular-nums; margin-top: 4px;">
                ${lat.toFixed(5)}°N, ${lng.toFixed(5)}°E
              </div>
              <div style="font-size: 10px; color: var(--text-muted); margin-top: 2px;">
                GPS Accuracy: ±${Math.round(accuracy)}m
              </div>
            </div>
          `);
        }
      }

      // 2. Single Accuracy Circle: Update with setLatLng & setRadius
      if (!liveCircleRef.current) {
        const circle = L.circle([lat, lng], {
          radius: Math.max(accuracy, 10),
          color: '#244C3A',
          fillColor: '#8FB99A',
          fillOpacity: 0.14,
          weight: 1.5,
          dashArray: '4, 4',
        }).addTo(liveLocationLayerRef.current);
        liveCircleRef.current = circle;
      } else {
        liveCircleRef.current.setLatLng([lat, lng]);
        liveCircleRef.current.setRadius(Math.max(accuracy, 10));
      }

      // 3. Smooth Camera Control (NEVER change zoom, NEVER call setView/flyTo on updates)
      if (isFirstFixRef.current) {
        isFirstFixRef.current = false;
        map.panTo([lat, lng], { animate: true, duration: 0.8 });
      } else if (followUserRef.current) {
        map.panTo([lat, lng], { animate: true, duration: 0.5 });
      }
      // If followUser is false (e.g. user panned), the map stays exactly where user moved it!
    };

    const onGpsError = (err) => {
      let status = 'unavailable';
      let msg = 'Could not retrieve your location.';
      if (err.code === 1) {
        status = 'denied';
        msg = 'Location permission was denied. Please allow location access in your browser.';
      } else if (err.code === 2) {
        status = 'unavailable';
        msg = 'GPS or network position is unavailable.';
      } else if (err.code === 3) {
        status = 'timeout';
        msg = 'Location request timed out. Retrying GPS fix...';
      }
      setGpsStatus(status);
      setGpsError(msg);
      if (reportLiveGpsUpdate) {
        reportLiveGpsUpdate({
          isTracking: status === 'timeout',
          gpsStatus: status,
          gpsError: msg,
          ...(status !== 'timeout' ? { liveGps: null } : {}),
        });
      }
      if (status === 'denied') {
        setIsLiveTracking(false);
      }
    };

    // Exactly one single watcher registered
    const watchId = navigator.geolocation.watchPosition(onGpsSuccess, onGpsError, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    });

    watchIdRef.current = watchId;

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [isLiveTracking]);

  // Clean up watcher when component unmounts
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  // =========================================================================
  // 5. USER CONTROLS: LOCATE ME, FOLLOW ME & LIVE TRACKING
  // =========================================================================
  const handleToggleLiveTracking = useCallback(() => {
    setIsLiveTracking((prev) => {
      const next = !prev;
      if (next) {
        setFollowUser(true);
        followUserRef.current = true;
        isFirstFixRef.current = true;
      }
      return next;
    });
  }, []);

  const handleLocateMe = useCallback(() => {
    // If not live tracking yet, start it and center on user
    if (!isLiveTracking) {
      setIsLiveTracking(true);
      setFollowUser(true);
      followUserRef.current = true;
      isFirstFixRef.current = true;
    } else {
      // Re-center smoothly on current known GPS position and resume follow
      setFollowUser(true);
      followUserRef.current = true;
      if (liveGps && mapInstanceRef.current) {
        mapInstanceRef.current.panTo([liveGps.lat, liveGps.lng], { animate: true, duration: 0.8 });
      }
    }
  }, [isLiveTracking, liveGps]);

  const handleToggleFollow = useCallback(() => {
    setFollowUser((prev) => {
      const next = !prev;
      followUserRef.current = next;
      if (next && liveGps && mapInstanceRef.current) {
        mapInstanceRef.current.panTo([liveGps.lat, liveGps.lng], { animate: true, duration: 0.6 });
      }
      return next;
    });
  }, [liveGps]);

  // =========================================================================
  // 6. GEOCODING SEARCH
  // =========================================================================
  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);

    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }

    if (!val.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const results = await searchLocation(val);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 400);
  };

  const handleSelectSearchResult = (result) => {
    setSearchOpen(false);
    setSearchQuery(result.name);
    setSearchResults([]);

    if (mapInstanceRef.current) {
      const map = mapInstanceRef.current;
      map.flyTo([result.lat, result.lng], 15, { duration: 1.2 });

      if (searchMarkerRef.current) {
        searchMarkerRef.current.remove();
      }

      const searchDivIcon = L.divIcon({
        html: `
          <div style="
            display: flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            border-radius: 9999px;
            background: #244C3A;
            border: 3px solid #ffffff;
            color: #ffffff;
            box-shadow: 0 4px 14px rgba(0,0,0,0.6);
            cursor: pointer;
            animation: bounce 0.6s ease;
          ">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
              <circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
        `,
        className: 'search-pin-icon',
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -36],
      });

      const pin = L.marker([result.lat, result.lng], { icon: searchDivIcon }).addTo(map);
      pin.bindPopup(`
        <div style="min-width: 180px; padding: 4px;">
          <div style="font-size: 10px; font-weight: 800; color: var(--accent-primary); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 2px;">
            Geocoded Location
          </div>
          <div style="font-size: 13px; font-weight: 700; color: var(--text-primary); margin-bottom: 4px;">
            ${result.name}
          </div>
          <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 6px;">
            ${result.displayName}
          </div>
          <div style="font-size: 10px; font-variant-numeric: tabular-nums; color: var(--text-primary); background: var(--bg-subtle); padding: 3px 6px; border-radius: 4px; border: 1px solid var(--border-subtle);">
            Lat: ${result.lat.toFixed(4)}, Lng: ${result.lng.toFixed(4)}
          </div>
        </div>
      `).openPopup();

      searchMarkerRef.current = pin;
    }

    if (onLocationSelect) {
      onLocationSelect(result);
    }
  };

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-travel bg-travel-card shadow-travel-card group">
      {/* Top Overlay Stack: Map Control Bar + Live GPS Telemetry Banner */}
      <div className="absolute top-3 left-3 right-3 z-[400] flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Destination & Stops Pill */}
          <div className="pointer-events-auto bg-travel-card/95 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-travel shadow-travel-card flex items-center gap-2 text-xs font-semibold text-travel-primary">
            <Navigation className="w-3.5 h-3.5 text-travel-accent shrink-0" />
            <span className="truncate max-w-[140px] sm:max-w-xs">{destinationTitle}</span>
            <span className="hidden sm:inline-block text-[10px] bg-travel-accent-soft text-travel-accent px-1.5 py-0.5 rounded tabular-nums-clean">
              {waypoints.length} Stop{waypoints.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* Right Controls: Search, Live GPS, Follow Toggle, Tile Switcher */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {/* Geocoding Search Toggle */}
          <div className="relative">
            <div className="flex items-center bg-travel-card/95 backdrop-blur-md rounded-xl border border-travel shadow-lg p-1">
              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                className={`p-1.5 rounded-lg text-xs transition flex items-center gap-1 ${
                  searchOpen
                    ? 'btn-travel-primary'
                    : 'text-travel-secondary hover:text-travel-primary hover:bg-travel-subtle'
                }`}
                title="Search location via OpenStreetMap Nominatim"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden md:inline text-[11px]">Search Map</span>
              </button>

              {searchOpen && (
                <div className="flex items-center gap-1 pl-1.5 pr-1">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={handleSearchChange}
                    placeholder="Search city, landmark..."
                    autoFocus
                    className="w-36 sm:w-48 bg-travel-subtle text-travel-primary placeholder:text-travel-muted text-xs px-2.5 py-1 rounded-lg border border-travel focus:outline-none focus:border-travel-accent"
                  />
                  {isSearching ? (
                    <Loader2 className="w-3.5 h-3.5 text-travel-accent animate-spin" />
                  ) : searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchResults([]);
                      }}
                      className="text-travel-muted hover:text-travel-primary"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            {/* Geocoding Autocomplete Results Menu */}
            {searchOpen && searchResults.length > 0 && (
              <div className="absolute right-0 top-full mt-1.5 w-72 sm:w-80 bg-travel-card backdrop-blur-md border border-travel rounded-xl shadow-2xl p-1.5 z-[500] space-y-1 max-h-64 overflow-y-auto">
                <div className="text-[10px] font-bold uppercase tracking-wider text-travel-accent px-2 py-1">
                  OpenStreetMap Places
                </div>
                {searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => handleSelectSearchResult(res)}
                    className="w-full text-left p-2 rounded-lg hover:bg-travel-subtle text-xs transition flex flex-col gap-0.5 group"
                  >
                    <span className="font-bold text-travel-primary group-hover:text-travel-accent flex items-center justify-between">
                      <span className="truncate">{res.name}</span>
                      <span className="text-[9px] font-mono text-travel-muted bg-travel-subtle px-1 py-0.5 rounded">
                        {res.type || 'place'}
                      </span>
                    </span>
                    <span className="text-[11px] text-travel-muted truncate">{res.displayName}</span>
                    <span className="text-[9px] font-mono text-travel-accent/80">
                      {res.lat.toFixed(4)}, {res.lng.toFixed(4)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Live GPS / Locate Me Control */}
          {!isLiveTracking ? (
            <button
              type="button"
              onClick={handleLocateMe}
              className="pointer-events-auto p-1.5 px-2.5 rounded-xl bg-travel-card/95 backdrop-blur-md border border-travel shadow-lg text-xs font-medium text-travel-secondary hover:text-travel-accent hover:bg-travel-subtle transition flex items-center gap-1.5"
              title="Enable live GPS tracking & center on your location"
            >
              <Crosshair className="w-3.5 h-3.5 text-travel-accent" />
              <span className="hidden sm:inline text-[11px]">Live GPS</span>
            </button>
          ) : (
            <div className="pointer-events-auto flex items-center gap-1 bg-travel-card/95 backdrop-blur-md p-1 rounded-xl border border-travel shadow-lg">
              {/* Locate Me (Smooth Center) */}
              <button
                type="button"
                onClick={handleLocateMe}
                className="px-2 py-1 rounded-lg text-xs font-semibold bg-travel-accent-soft text-travel-accent hover:bg-travel-accent-soft/80 transition flex items-center gap-1.5"
                title="Center on your current position"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span className="text-[11px]">Locate Me</span>
              </button>

              {/* Follow Me Toggle */}
              <button
                type="button"
                onClick={handleToggleFollow}
                className={`px-2 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1 ${
                  followUser
                    ? 'btn-travel-primary text-[10px]'
                    : 'text-travel-muted hover:text-travel-primary hover:bg-travel-subtle text-[10px]'
                }`}
                title={followUser ? 'Follow Me is active (click to pause following)' : 'Follow Me is paused (click to resume)'}
              >
                {followUser ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span className="hidden md:inline">{followUser ? 'Following' : 'Free Pan'}</span>
              </button>

              {/* Stop Live GPS */}
              <button
                type="button"
                onClick={handleToggleLiveTracking}
                aria-label="Turn off live GPS tracking"
                className="p-1 rounded-lg text-travel-muted hover:text-travel-error hover:bg-travel-subtle transition"
                title="Turn off live GPS tracking"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Tile Source & Mode Selector */}
          <div className="pointer-events-auto bg-travel-card/95 backdrop-blur-md p-1 rounded-xl border border-travel shadow-travel-card flex items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMapViewMode('leaflet');
                setMapTileSource('osm');
              }}
              className={`px-2 py-1 rounded-lg text-[10px] uppercase font-bold transition flex items-center gap-1 ${
                mapViewMode === 'leaflet' && mapTileSource === 'osm'
                  ? 'btn-travel-primary'
                  : 'text-travel-secondary hover:text-travel-primary hover:bg-travel-subtle'
              }`}
              title="OpenStreetMap Standard Tiles"
            >
              <Layers className="w-3 h-3" />
              <span>OSM</span>
            </button>
            <button
              type="button"
              disabled={voyagerUnavailable}
              onClick={() => {
                if (voyagerUnavailable) return;
                setMapViewMode('leaflet');
                setMapTileSource('voyager');
              }}
              className={`px-2 py-1 rounded-lg text-[10px] uppercase font-bold transition flex items-center gap-1 ${
                voyagerUnavailable
                  ? 'opacity-45 cursor-not-allowed text-travel-muted'
                  : mapViewMode === 'leaflet' && mapTileSource === 'voyager'
                  ? 'btn-travel-primary'
                  : 'text-travel-secondary hover:text-travel-primary hover:bg-travel-subtle'
              }`}
              title={
                voyagerUnavailable
                  ? 'CARTO Voyager tiles unavailable on this network — using OSM Standard'
                  : 'Switch to CARTO Voyager basemap'
              }
            >
              <span>{voyagerUnavailable ? 'Voyager (N/A)' : 'Voyager'}</span>
            </button>
            <button
              type="button"
              onClick={() => setMapViewMode((prev) => (prev === 'leaflet' ? 'schematic' : 'leaflet'))}
              className={`px-2 py-1 rounded-lg text-[10px] uppercase font-bold transition flex items-center gap-1 ${
                mapViewMode === 'schematic'
                  ? 'btn-travel-primary'
                  : 'text-travel-secondary hover:text-travel-primary hover:bg-travel-subtle'
              }`}
              title="Toggle Safety Vector Schematic (Emphasizes Zone Boundaries & Position)"
            >
              <Compass className="w-3 h-3" />
              <span className="hidden sm:inline">Schematic</span>
            </button>
          </div>
        </div>
        </div>

        {/* GPS Status / Telemetry Overlay Banner (Stacked neatly below top controls) */}
        {isLiveTracking && (
          <div className="sm:max-w-md pointer-events-none">
            <div className="pointer-events-auto bg-travel-card/95 backdrop-blur-md border border-travel px-3 py-1.5 rounded-xl shadow-travel-card flex items-center justify-between gap-3 text-xs">
              {gpsStatus === 'waiting' && (
                <div className="flex items-center gap-2 text-travel-warning font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Waiting for GPS fix...</span>
                </div>
              )}
              {gpsStatus === 'acquired' && liveGps && (
                <div className="flex items-center justify-between w-full gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="w-2 h-2 rounded-full bg-[var(--color-success)]"></span>
                    <span className="text-travel-success font-semibold">Live GPS</span>
                    <span className="tabular-nums-clean text-travel-secondary text-[11px]">
                      {liveGps.lat.toFixed(4)}, {liveGps.lng.toFixed(4)}
                    </span>
                    <span className="text-travel-muted text-[10px] tabular-nums-clean">±{liveGps.accuracy}m</span>
                  </div>
                  {!followUser && (
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      className="text-[11px] font-bold text-travel-accent hover:underline shrink-0"
                    >
                      Resume Follow
                    </button>
                  )}
                </div>
              )}
              {gpsStatus === 'low_accuracy' && (
                <div className="flex items-center gap-2 text-travel-warning font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Low GPS accuracy {liveGps ? `(±${liveGps.accuracy}m)` : ''} — acquiring stronger signal</span>
                </div>
              )}
              {gpsStatus === 'denied' && (
                <div className="flex items-center gap-2 text-travel-error font-medium">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>Location permission denied in browser</span>
                </div>
              )}
              {(gpsStatus === 'unavailable' || gpsStatus === 'timeout') && (
                <div className="flex items-center gap-2 text-travel-error font-medium">
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>{gpsError || 'GPS location unavailable'}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Map Render Target */}
      {mapViewMode === 'leaflet' && !mapError ? (
        <div ref={mapContainerRef} style={{ height, width: '100%' }} className="z-0 bg-travel-card" />
      ) : (
        /* Genuine Safety & Route Vector Schematic Canvas (Emphasizes Zone Boundaries, Positions & Route Geometry) */
        (() => {
          const allPts = [];
          const showWaypoints = visibleLayers?.waypoints !== false && visibleLayers?.route !== false;
          const showSafe = visibleLayers?.safeZones !== false;
          const showDanger = visibleLayers?.dangerZones !== false;
          const showAlerts = visibleLayers?.recentAlerts !== false;
          const showUser = visibleLayers?.userLocation !== false;
          const showGroup = visibleLayers?.groupMembers !== false;

          if (showWaypoints) {
            waypoints.forEach((wp) => {
              if (wp?.coords?.[0] != null && wp?.coords?.[1] != null) {
                allPts.push({ lat: Number(wp.coords[0]), lng: Number(wp.coords[1]) });
              }
            });
          }
          if (showSafe) {
            savedZones.forEach((z) => {
              const lat = z.coords?.[0] ?? z.lat;
              const lng = z.coords?.[1] ?? z.lng;
              if (lat != null && lng != null) allPts.push({ lat: Number(lat), lng: Number(lng) });
            });
          }
          if (showDanger) {
            dangerZones.forEach((d) => {
              if (d?.lat != null && d?.lng != null) allPts.push({ lat: Number(d.lat), lng: Number(d.lng) });
            });
          }
          if (showAlerts) {
            recentAlerts.forEach((a) => {
              const lat = a.coordinates?.lat ?? a.lat;
              const lng = a.coordinates?.lng ?? a.lng;
              if (lat != null && lng != null) allPts.push({ lat: Number(lat), lng: Number(lng) });
            });
          }
          if (showGroup) {
            groupMemberMarkers.forEach((m) => {
              if (m?.lat != null && m?.lng != null) allPts.push({ lat: Number(m.lat), lng: Number(m.lng) });
            });
          }
          if (showUser && liveGps?.lat != null && liveGps?.lng != null) {
            allPts.push({ lat: Number(liveGps.lat), lng: Number(liveGps.lng) });
          }

          let minLat = 21.5;
          let maxLat = 25.5;
          let minLng = 75.5;
          let maxLng = 80.5;
          if (allPts.length > 0) {
            const lats = allPts.map((p) => p.lat);
            const lngs = allPts.map((p) => p.lng);
            const rawMinLat = Math.min(...lats);
            const rawMaxLat = Math.max(...lats);
            const rawMinLng = Math.min(...lngs);
            const rawMaxLng = Math.max(...lngs);
            const padLat = Math.max((rawMaxLat - rawMinLat) * 0.22, 0.015);
            const padLng = Math.max((rawMaxLng - rawMinLng) * 0.22, 0.02);
            minLat = rawMinLat - padLat;
            maxLat = rawMaxLat + padLat;
            minLng = rawMinLng - padLng;
            maxLng = rawMaxLng + padLng;
          }

          const W = 800;
          const H = 340;
          const padX = 56;
          const padY = 36;
          const spanLng = Math.max(maxLng - minLng, 0.001);
          const spanLat = Math.max(maxLat - minLat, 0.001);
          const project = (lat, lng) => ({
            x: padX + ((Number(lng) - minLng) / spanLng) * (W - padX * 2),
            y: H - padY - ((Number(lat) - minLat) / spanLat) * (H - padY * 2),
          });
          const metersToPx = (meters) => {
            const deg = (Number(meters) || 300) / 111320;
            const px = (deg / spanLat) * (H - padY * 2);
            return Math.min(72, Math.max(14, px));
          };

          const plottedWaypoints = showWaypoints
            ? waypoints.filter((w) => w?.coords?.[0] != null && w?.coords?.[1] != null)
            : [];
          const routePath = plottedWaypoints
            .map((wp, idx) => {
              const pt = project(wp.coords[0], wp.coords[1]);
              return `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
            })
            .join(' ');

          return (
            <div
              style={{ height }}
              className="relative w-full bg-travel-card p-4 flex flex-col justify-between overflow-hidden select-none"
            >
              {/* Top schematic status bar */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-travel-accent bg-travel-accent-soft px-3 py-1 rounded-full border border-travel">
                  <Compass className="w-3.5 h-3.5" />
                  <span>
                    {mapError
                      ? 'Vector Schematic Fallback (Live Tiles Unavailable)'
                      : 'Safety & Route Tactical Schematic'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMapError(false);
                    setMapViewMode('leaflet');
                  }}
                  className="text-xs text-travel-secondary hover:text-travel-primary flex items-center gap-1.5 bg-travel-subtle px-3 py-1 rounded-lg border border-travel transition font-medium"
                >
                  <RefreshCw className="w-3 h-3" />
                  Return to Live Map
                </button>
              </div>

              {/* SVG Projected Vector Canvas */}
              <div className="relative flex-1 min-h-0 my-2 rounded-xl border border-travel bg-travel-subtle/40 overflow-hidden">
                {allPts.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                    <Compass className="w-9 h-9 text-travel-muted" />
                    <h4 className="text-sm font-bold text-travel-primary">No Coordinates Plotted Yet</h4>
                    <p className="text-xs text-travel-muted max-w-sm">
                      Add waypoints, safe havens, danger zones, or turn on live GPS to render coordinate geometry here.
                    </p>
                  </div>
                ) : (
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" role="img" aria-label="Safety and route vector schematic">
                    {/* Coordinate Graticule */}
                    {[0.25, 0.5, 0.75].map((frac) => (
                      <g key={frac}>
                        <line
                          x1={0}
                          y1={H * frac}
                          x2={W}
                          y2={H * frac}
                          stroke="var(--border-subtle)"
                          strokeWidth="1"
                          strokeDasharray="4 6"
                        />
                        <line
                          x1={W * frac}
                          y1={0}
                          x2={W * frac}
                          y2={H}
                          stroke="var(--border-subtle)"
                          strokeWidth="1"
                          strokeDasharray="4 6"
                        />
                      </g>
                    ))}

                    {/* Compass Indicator */}
                    <g transform={`translate(${W - 38}, 30)`} opacity="0.75">
                      <circle r="14" fill="var(--bg-card)" stroke="var(--border-default)" strokeWidth="1" />
                      <text y="4" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text-primary)">
                        N
                      </text>
                    </g>

                    {/* Route Polyline */}
                    {plottedWaypoints.length > 1 && (
                      <path
                        d={routePath}
                        fill="none"
                        stroke="var(--accent-primary)"
                        strokeWidth="2.5"
                        strokeDasharray="7 4"
                      />
                    )}

                    {/* Danger Zone Boundaries */}
                    {showDanger &&
                      dangerZones
                        .filter((d) => d?.lat != null && d?.lng != null)
                        .map((dz) => {
                          const pt = project(dz.lat, dz.lng);
                          const r = metersToPx(dz.radiusMeters || 350);
                          const isHigh = dz.severity === 'high' || dz.severity === 'critical';
                          const color = !dz.active
                            ? '#64748b'
                            : isHigh
                            ? '#ef4444'
                            : '#f59e0b';
                          return (
                            <g
                              key={`dz-${dz.id || dz._id}`}
                              className="cursor-pointer"
                              onClick={() =>
                                setSelectedWaypoint({
                                  id: dz.id || dz._id,
                                  title: `${dz.name} (${dz.severity || 'medium'} danger zone)`,
                                  category: `Radius ${dz.radiusMeters || 300}m`,
                                  time: dz.active ? 'Armed' : 'Paused',
                                  notes: dz.description || 'Monitored danger zone perimeter.',
                                  coords: [Number(dz.lat), Number(dz.lng)],
                                })
                              }
                            >
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={r}
                                fill={color}
                                fillOpacity={dz.active ? 0.16 : 0.06}
                                stroke={color}
                                strokeWidth="2"
                                strokeDasharray={dz.active ? '5 4' : '2 4'}
                              />
                              <circle cx={pt.x} cy={pt.y} r="5" fill={color} stroke="#ffffff" strokeWidth="1.5" />
                              <text
                                x={pt.x}
                                y={pt.y - r - 5}
                                textAnchor="middle"
                                fontSize="10"
                                fontWeight="700"
                                fill={color}
                              >
                                {dz.name?.slice(0, 20)}
                              </text>
                            </g>
                          );
                        })}

                    {/* Safe Haven Boundaries */}
                    {showSafe &&
                      savedZones
                        .filter((z) => (z.coords?.[0] ?? z.lat) != null && (z.coords?.[1] ?? z.lng) != null)
                        .map((zone) => {
                          const lat = zone.coords?.[0] ?? zone.lat;
                          const lng = zone.coords?.[1] ?? zone.lng;
                          const pt = project(lat, lng);
                          const r = metersToPx(zone.radiusMeters || 250);
                          const inside = zone.currentStatus === 'inside';
                          return (
                            <g
                              key={`sz-${zone.id || zone._id}`}
                              className="cursor-pointer"
                              onClick={() =>
                                setSelectedWaypoint({
                                  id: zone.id || zone._id,
                                  title: `${zone.name} (Safe Zone)`,
                                  category: zone.category || 'Safe Haven',
                                  time: inside ? 'Inside' : `${zone.radiusMeters || 250}m radius`,
                                  notes: zone.notes || zone.address || 'Safe zone perimeter',
                                  coords: [Number(lat), Number(lng)],
                                })
                              }
                            >
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={r}
                                fill="#10b981"
                                fillOpacity={inside ? 0.22 : 0.11}
                                stroke="#10b981"
                                strokeWidth="2"
                              />
                              <circle cx={pt.x} cy={pt.y} r="5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
                              <text
                                x={pt.x}
                                y={pt.y - r - 5}
                                textAnchor="middle"
                                fontSize="10"
                                fontWeight="600"
                                fill="var(--color-success)"
                              >
                                {zone.name?.slice(0, 18)}
                              </text>
                            </g>
                          );
                        })}

                    {/* Recent Alert Markers */}
                    {showAlerts &&
                      recentAlerts
                        .filter((a) => (a.coordinates?.lat ?? a.lat) != null && (a.coordinates?.lng ?? a.lng) != null)
                        .slice(0, 12)
                        .map((a, idx) => {
                          const lat = a.coordinates?.lat ?? a.lat;
                          const lng = a.coordinates?.lng ?? a.lng;
                          const pt = project(lat, lng);
                          return (
                            <g key={`al-${a._id || a.id || idx}`}>
                              <circle cx={pt.x} cy={pt.y} r="11" fill="#f97316" fillOpacity="0.18" stroke="#f97316" strokeWidth="1.5" />
                              <circle cx={pt.x} cy={pt.y} r="3.5" fill="#f97316" />
                            </g>
                          );
                        })}

                    {/* Route Waypoints */}
                    {plottedWaypoints.map((wp, idx) => {
                      const pt = project(wp.coords[0], wp.coords[1]);
                      const fill = wp.isOrigin
                        ? 'var(--accent-primary)'
                        : wp.isDestination
                        ? 'var(--color-success)'
                        : 'var(--bg-card)';
                      return (
                        <g
                          key={`wp-${wp.id || idx}`}
                          className="cursor-pointer"
                          onClick={() => setSelectedWaypoint(wp)}
                        >
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="7"
                            fill={fill}
                            stroke="var(--accent-primary)"
                            strokeWidth="2.5"
                          />
                          <text
                            x={pt.x}
                            y={pt.y + 18}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="700"
                            fill="var(--text-primary)"
                          >
                            {wp.title?.slice(0, 18)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Group Member Consented Positions */}
                    {showGroup &&
                      groupMemberMarkers
                        .filter((m) => m?.lat != null && m?.lng != null)
                        .map((m, idx) => {
                          const pt = project(m.lat, m.lng);
                          return (
                            <g key={`gm-${m.userId || m.id || idx}`}>
                              <circle cx={pt.x} cy={pt.y} r="7" fill="#0ea5e9" stroke="#ffffff" strokeWidth="2" />
                              <text
                                x={pt.x}
                                y={pt.y - 11}
                                textAnchor="middle"
                                fontSize="10"
                                fontWeight="700"
                                fill="#0284c7"
                              >
                                {m.name?.split(' ')[0] || 'Member'}
                              </text>
                            </g>
                          );
                        })}

                    {/* Current User GPS Beacon */}
                    {showUser && liveGps?.lat != null && liveGps?.lng != null && (() => {
                      const pt = project(liveGps.lat, liveGps.lng);
                      return (
                        <g>
                          <circle cx={pt.x} cy={pt.y} r="14" fill="var(--accent-primary)" fillOpacity="0.2" />
                          <circle cx={pt.x} cy={pt.y} r="6" fill="var(--accent-primary)" stroke="#ffffff" strokeWidth="2" />
                          <text
                            x={pt.x}
                            y={pt.y + 20}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="800"
                            fill="var(--accent-primary)"
                          >
                            YOU (±{liveGps.accuracy || '?'}m)
                          </text>
                        </g>
                      );
                    })()}
                  </svg>
                )}
              </div>

              {/* Schematic Legend */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 text-[11px] text-travel-muted pt-2 border-t border-travel">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" /> Safe Havens
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" /> Danger Zones
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#f97316]" /> Recent Alerts
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)]" /> Route / You
                  </span>
                </div>
                <span className="font-mono text-[10px] text-travel-secondary">
                  Bounds: {minLat.toFixed(2)}°–{maxLat.toFixed(2)}°N, {minLng.toFixed(2)}°–{maxLng.toFixed(2)}°E
                </span>
              </div>
            </div>
          );
        })()
      )}

      {/* Floating Waypoint Detail Pill if user clicked marker */}
      {selectedWaypoint && (
        <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-md z-[400] bg-travel-card backdrop-blur-md p-3.5 rounded-xl border border-travel shadow-2xl animate-fade-in flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-travel-accent bg-travel-accent-soft px-2 py-0.5 rounded border border-travel">
                Stop Detail
              </span>
              <span className="text-xs text-travel-muted">🕒 {selectedWaypoint.time || 'Day schedule'}</span>
            </div>
            <h4 className="text-sm font-bold text-travel-primary">{selectedWaypoint.title}</h4>
            {selectedWaypoint.notes && (
              <p className="text-xs text-travel-secondary mt-1 line-clamp-2">{selectedWaypoint.notes}</p>
            )}
            {selectedWaypoint.coords && (
              <p className="text-[10px] font-mono text-travel-accent mt-1">
                📍 {selectedWaypoint.coords[0].toFixed(4)}, {selectedWaypoint.coords[1].toFixed(4)}
              </p>
            )}
          </div>
          <button
            onClick={() => setSelectedWaypoint(null)}
            className="text-travel-muted hover:text-travel-primary text-xs px-2 py-1 rounded bg-travel-subtle"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
