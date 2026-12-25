import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Globe,
  Plus,
  Minus,
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  ExternalLink,
  Search,
  X,
  RotateCcw,
  Navigation,
  Sparkles,
} from 'lucide-react';
import { Job } from '../../../types';
import { isJobActive } from '../../../lib/utils/jobCategoryUtils';

type MapStyleMode = 'streets' | 'clean' | 'satellite';

interface CityNode {
  id: string;
  label: string;
  aliases: string[];
  lat: number;
  lng: number;
  zoom: number;
}

/**
 * All 18 Iraqi governorates with real GPS coordinates (lat, lng).
 */
const IRAQ_CITIES: CityNode[] = [
  { id: 'duhok', label: 'دهوك', aliases: ['دهوك', 'زاخو', 'duhok', 'zakho'], lat: 36.8679, lng: 42.9885, zoom: 11 },
  { id: 'mosul', label: 'نينوى', aliases: ['نينوى', 'الموصل', 'موصل', 'تلعفر', 'mosul', 'nineveh'], lat: 36.335, lng: 43.1189, zoom: 11 },
  { id: 'erbil', label: 'أربيل', aliases: ['أربيل', 'اربيل', 'erbil', 'hawler'], lat: 36.1911, lng: 44.0092, zoom: 11 },
  { id: 'sulaymaniyah', label: 'السليمانية', aliases: ['السليمانية', 'سليمانية', 'حلبجة', 'sulaymaniyah', 'sulaimaniyah'], lat: 35.5613, lng: 45.4304, zoom: 11 },
  { id: 'kirkuk', label: 'كركوك', aliases: ['كركوك', 'kirkuk'], lat: 35.4681, lng: 44.3922, zoom: 11 },
  { id: 'salahaddin', label: 'صلاح الدين', aliases: ['صلاح الدين', 'تكريت', 'سامراء', 'بلد', 'salah', 'tikrit', 'samarra'], lat: 34.6114, lng: 43.6793, zoom: 10 },
  { id: 'anbar', label: 'الأنبار', aliases: ['الأنبار', 'الانبار', 'الرمادي', 'الفلوجة', 'هيت', 'حديثة', 'anbar', 'ramadi', 'fallujah'], lat: 33.4271, lng: 43.2992, zoom: 9 },
  { id: 'diyala', label: 'ديالى', aliases: ['ديالى', 'بعقوبة', 'خانقين', 'diyala', 'baqubah'], lat: 33.7486, lng: 44.6436, zoom: 10 },
  {
    id: 'baghdad',
    label: 'بغداد',
    aliases: ['بغداد', 'baghdad', 'الكرادة', 'المنصور', 'الدورة', 'الأعظمية', 'الكاظمية', 'الشعب', 'الجاديرية', 'زيونة', 'بغداد الجديدة'],
    lat: 33.3152,
    lng: 44.3661,
    zoom: 11,
  },
  { id: 'babil', label: 'بابل', aliases: ['بابل', 'الحلة', 'المسيب', 'hilla', 'babylon', 'babil'], lat: 32.4637, lng: 44.4196, zoom: 11 },
  { id: 'karbala', label: 'كربلاء', aliases: ['كربلاء', 'karbala'], lat: 32.616, lng: 44.0249, zoom: 11 },
  { id: 'wasit', label: 'واسط', aliases: ['واسط', 'الكوت', 'kut', 'wasit'], lat: 32.5128, lng: 45.8182, zoom: 10 },
  { id: 'najaf', label: 'النجف', aliases: ['النجف', 'نجف', 'الكوفة', 'najaf', 'kufa'], lat: 32.0, lng: 44.336, zoom: 11 },
  { id: 'qadisiyah', label: 'القادسية', aliases: ['القادسية', 'الديوانية', 'ديوانية', 'qadisiyah', 'diwaniyah'], lat: 31.9879, lng: 44.9255, zoom: 11 },
  { id: 'muthanna', label: 'المثنى', aliases: ['المثنى', 'السماوة', 'سماوة', 'muthanna', 'samawah'], lat: 31.3189, lng: 45.2806, zoom: 10 },
  { id: 'maysan', label: 'ميسان', aliases: ['ميسان', 'العمارة', 'amarah', 'maysan'], lat: 31.8356, lng: 47.1448, zoom: 10 },
  { id: 'dhiqar', label: 'ذي قار', aliases: ['ذي قار', 'الناصرية', 'الشطرة', 'nasiriyah', 'dhi qar'], lat: 31.0579, lng: 46.2573, zoom: 10 },
  { id: 'basra', label: 'البصرة', aliases: ['البصرة', 'بصرة', 'الزبير', 'أم قصر', 'basra'], lat: 30.5085, lng: 47.7835, zoom: 11 },
];

const IRAQ_BOUNDS: L.LatLngBoundsExpression = [
  [29.1, 38.7],
  [37.45, 48.65],
];

const IRAQ_CENTER: L.LatLngExpression = [33.2232, 43.6793];

/** Subtle neighborhood coordinates for common Baghdad/major sub-areas */
const SUB_AREA_OFFSETS: Record<string, [number, number]> = {
  الكرادة: [33.3017, 44.4216],
  المنصور: [33.3144, 44.3435],
  الدورة: [33.2494, 44.3911],
  الأعظمية: [33.3728, 44.3614],
  الكاظمية: [33.3789, 44.3378],
  زيونة: [33.3212, 44.455],
  الجاديرية: [33.2817, 44.3822],
  الفلوجة: [33.3504, 43.7842],
  سامراء: [34.1983, 43.8742],
  زاخو: [37.1431, 42.6817],
  الزبير: [30.3917, 47.7014],
  الكوفة: [32.0294, 44.4008],
};

function matchCityForJob(location?: string): string | null {
  const loc = (location || '').toLowerCase();
  if (!loc) return null;
  for (const city of IRAQ_CITIES) {
    if (city.aliases.some(alias => loc.includes(alias.toLowerCase()))) return city.id;
  }
  return null;
}

function getJobCoords(job: Job, city: CityNode, index: number, total: number): [number, number] {
  const loc = job.location || '';
  for (const [area, coords] of Object.entries(SUB_AREA_OFFSETS)) {
    if (loc.includes(area)) return coords;
  }
  if (total <= 1) return [city.lat, city.lng];
  // Deterministic spiral around city center so individual job markers never stack completely
  const angle = index * 2.39996; // golden angle
  const radiusDeg = 0.018 + Math.min(index, 12) * 0.008;
  return [city.lat + Math.sin(angle) * radiusDeg * 0.8, city.lng + Math.cos(angle) * radiusDeg];
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

function getGoogleMapsDirectionsUrl(lat: number, lng: number, userLoc?: [number, number] | null): string {
  if (userLoc) {
    return `https://www.google.com/maps/dir/?api=1&origin=${userLoc[0]},${userLoc[1]}&destination=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

interface IraqJobsMapCardProps {
  jobs: Job[];
  selectedLocation: string;
  onSelectCity: (cityName: string) => void;
  onOpenJob: (job: Job) => void;
}

const STYLE_OPTIONS: { id: MapStyleMode; label: string; desc: string; swatch: string }[] = [
  { id: 'streets', label: 'خريطة', desc: 'شوارع عربية وتفاصيل كاملة', swatch: 'from-amber-50 via-emerald-50 to-sky-100' },
  { id: 'clean', label: 'عصري', desc: 'تصميم هادئ يشبه خرائط Google', swatch: 'from-slate-50 via-sky-50 to-indigo-100' },
  { id: 'satellite', label: 'قمر صناعي', desc: 'صور جوية حقيقية عالية الدقة', swatch: 'from-emerald-900 via-stone-700 to-sky-900' },
];

export const IraqJobsMapCard: React.FC<IraqJobsMapCardProps> = ({
  jobs,
  selectedLocation,
  onSelectCity,
  onOpenJob,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeCityId, setActiveCityId] = useState<string>('baghdad');
  const [previewJobIdx, setPreviewJobIdx] = useState(0);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [mapStyle, setMapStyle] = useState<MapStyleMode>('streets');
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(6);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayersRef = useRef<L.TileLayer[]>([]);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const jobMarkersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerLayerRef = useRef<L.LayerGroup | null>(null);
  const geoTimerRef = useRef<number | null>(null);
  const lastViewRef = useRef<{ center: [number, number]; zoom: number } | null>(null);

  // Sync dark mode reactively from documentElement classes
  useEffect(() => {
    const el = document.documentElement;
    const sync = () => setIsDark(el.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  // Compute city job stats
  const { cityStats, activeJobsCount, activeCompaniesCount, remoteJobsCount } = useMemo(() => {
    const map: Record<string, { city: CityNode; jobs: Job[] }> = {};
    IRAQ_CITIES.forEach(c => {
      map[c.id] = { city: c, jobs: [] };
    });

    const activeJobs = jobs.filter(j => isJobActive(j));
    const companies = new Set<string>();
    let remote = 0;

    activeJobs.forEach(j => {
      if (j.company) companies.add(j.company.trim().toLowerCase());
      const locLower = (j.location || '').toLowerCase();
      if (locLower.includes('عن بعد') || locLower.includes('عن بُعد') || locLower.includes('remote')) {
        remote++;
      }
      const matched = matchCityForJob(j.location);
      if (matched && map[matched]) {
        map[matched].jobs.push(j);
      }
    });

    return {
      cityStats: Object.values(map),
      activeJobsCount: activeJobs.length,
      activeCompaniesCount: companies.size,
      remoteJobsCount: remote,
    };
  }, [jobs]);

  const activeNode = useMemo(() => {
    const bySelected = cityStats.find(c => c.city.id === activeCityId);
    if (bySelected) return bySelected;
    return cityStats.find(c => c.jobs.length > 0) || cityStats.find(c => c.city.id === 'baghdad') || cityStats[0];
  }, [cityStats, activeCityId]);

  // Reset preview index when city changes
  useEffect(() => {
    setPreviewJobIdx(0);
    setSelectedJobId(null);
  }, [activeCityId]);

  // If external selectedLocation changes to a city, fly to it
  useEffect(() => {
    if (!selectedLocation) return;
    const matched = matchCityForJob(selectedLocation);
    if (matched) {
      setActiveCityId(matched);
      const city = IRAQ_CITIES.find(c => c.id === matched);
      if (city && mapRef.current) {
        mapRef.current.flyTo([city.lat, city.lng], Math.max(mapRef.current.getZoom(), 9), { duration: 0.7 });
      }
    }
  }, [selectedLocation]);

  const previewJob = useMemo(() => {
    if (!activeNode || activeNode.jobs.length === 0) return null;
    if (selectedJobId) {
      const found = activeNode.jobs.find(j => j.id === selectedJobId);
      if (found) return found;
    }
    return activeNode.jobs[previewJobIdx % activeNode.jobs.length] || activeNode.jobs[0];
  }, [activeNode, previewJobIdx, selectedJobId]);

  const filteredSearchCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    const list = cityStats
      .filter(({ city }) => !q || city.label.toLowerCase().includes(q) || city.aliases.some(a => a.toLowerCase().includes(q)))
      .sort((a, b) => b.jobs.length - a.jobs.length);
    return list.slice(0, 6);
  }, [cityQuery, cityStats]);

  const showToast = useCallback((msg: string) => {
    setGeoMessage(msg);
    if (geoTimerRef.current) window.clearTimeout(geoTimerRef.current);
    geoTimerRef.current = window.setTimeout(() => setGeoMessage(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (geoTimerRef.current) window.clearTimeout(geoTimerRef.current);
    };
  }, []);

  // Lock body scroll in fullscreen mode & allow Escape to exit
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isFullscreen]);

  // Helper to apply tile layers cleanly
  const applyTileLayers = useCallback((map: L.Map, style: MapStyleMode, dark: boolean) => {
    tileLayersRef.current.forEach(layer => map.removeLayer(layer));
    tileLayersRef.current = [];

    const newLayers: L.TileLayer[] = [];

    if (style === 'satellite') {
      newLayers.push(
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 18,
          attribution: '© Esri World Imagery',
        })
      );
      newLayers.push(
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 18,
            opacity: 0.92,
            attribution: '',
          }
        )
      );
    } else if (style === 'clean') {
      const variant = dark ? 'dark_all' : 'rastertiles/voyager';
      newLayers.push(
        L.tileLayer(`https://{s}.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`, {
          subdomains: 'abcd',
          maxZoom: 19,
          attribution: '© OpenStreetMap • © CARTO',
        })
      );
    } else {
      // Standard OSM with rich native Arabic labels for Iraq streets & cities
      newLayers.push(
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          className: dark ? 'amal-osm-dark-tiles' : 'amal-osm-light-tiles',
          attribution: '© OpenStreetMap contributors',
        })
      );
    }

    newLayers.forEach(l => l.addTo(map));
    tileLayersRef.current = newLayers;
  }, []);

  // Initialize Leaflet map when container mounts (re-initializes cleanly when switching inline <-> fullscreen portal)
  useEffect(() => {
    if (!expanded && !isFullscreen) return;
    const container = mapContainerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: IRAQ_CENTER,
      zoom: 6,
      minZoom: 5,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: true,
      maxBounds: [
        [27.5, 36.5],
        [39.2, 51.0],
      ],
      maxBoundsViscosity: 0.65,
    });

    map.attributionControl.setPrefix(false);
    if (lastViewRef.current) {
      map.setView(lastViewRef.current.center, lastViewRef.current.zoom, { animate: false });
    } else {
      map.fitBounds(IRAQ_BOUNDS, { padding: [22, 22], animate: false });
    }

    const markersGroup = L.layerGroup().addTo(map);
    const jobMarkersGroup = L.layerGroup().addTo(map);
    const userGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = markersGroup;
    jobMarkersLayerRef.current = jobMarkersGroup;
    userMarkerLayerRef.current = userGroup;

    applyTileLayers(map, mapStyle, isDark);

    const onZoomEnd = () => {
      setCurrentZoom(map.getZoom());
      const c = map.getCenter();
      lastViewRef.current = { center: [c.lat, c.lng], zoom: map.getZoom() };
    };
    const onMoveEnd = () => {
      const c = map.getCenter();
      lastViewRef.current = { center: [c.lat, c.lng], zoom: map.getZoom() };
    };
    map.on('zoomend', onZoomEnd);
    map.on('moveend', onMoveEnd);
    setCurrentZoom(map.getZoom());

    const onMapClick = () => {
      setShowLayerMenu(false);
      setShowSearchResults(false);
    };
    map.on('click', onMapClick);

    const resizeObs = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObs.observe(container);

    // Ensure crisp layout after portal / animation mount
    const raf = window.setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 120);

    return () => {
      window.clearTimeout(raf);
      resizeObs.disconnect();
      map.off('zoomend', onZoomEnd);
      map.off('moveend', onMoveEnd);
      map.off('click', onMapClick);
      map.remove();
      mapRef.current = null;
      tileLayersRef.current = [];
      markersLayerRef.current = null;
      jobMarkersLayerRef.current = null;
      userMarkerLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, isFullscreen]);

  // Update tiles when style or theme changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    applyTileLayers(map, mapStyle, isDark);
  }, [mapStyle, isDark, applyTileLayers]);

  // Focus on city cleanly
  const focusCity = useCallback((city: CityNode, zoomOverride?: number) => {
    setActiveCityId(city.id);
    setShowSearchResults(false);
    setCityQuery('');
    const map = mapRef.current;
    if (map) {
      map.flyTo([city.lat, city.lng], zoomOverride ?? Math.max(map.getZoom(), Math.min(city.zoom, 10)), {
        duration: 0.75,
        easeLinearity: 0.25,
      });
    }
  }, []);

  // Render city markers & zoomed individual job markers
  useEffect(() => {
    const group = markersLayerRef.current;
    const jobGroup = jobMarkersLayerRef.current;
    if (!group || !jobGroup) return;

    group.clearLayers();
    jobGroup.clearLayers();

    const showIndividualJobs = currentZoom >= 9;

    cityStats.forEach(({ city, jobs: cityJobs }) => {
      const count = cityJobs.length;
      const isSelected = activeNode?.city.id === city.id;
      const isFilterMatched = Boolean(
        selectedLocation && city.aliases.some(a => selectedLocation.toLowerCase().includes(a.toLowerCase()))
      );
      const hasJobs = count > 0;

      // Hide crowded empty city badges at very low zoom only if not selected
      if (!hasJobs && !isSelected && !isFilterMatched && currentZoom <= 5) return;

      const bgClass =
        isSelected || isFilterMatched
          ? '#0a66c2'
          : hasJobs
            ? '#059669'
            : isDark
              ? '#1e293b'
              : '#ffffff';
      const fgClass = isSelected || isFilterMatched || hasJobs ? '#ffffff' : isDark ? '#cbd5e1' : '#334155';
      const borderColor =
        isSelected || isFilterMatched
          ? '#ffffff'
          : hasJobs
            ? '#ffffff'
            : isDark
              ? '#475569'
              : '#cbd5e1';

      const pillHtml = `
        <div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer;">
          ${isSelected ? '<span class="amal-pin-pulse-ring"></span>' : ''}
          <div style="
            display:inline-flex;
            align-items:center;
            gap:4px;
            padding:${isSelected ? '5px 10px' : hasJobs ? '3.5px 8px' : '2px 6px'};
            border-radius:9999px;
            background:${bgClass};
            color:${fgClass};
            border:2px solid ${borderColor};
            box-shadow:${isSelected ? '0 8px 20px rgba(10,102,194,0.45)' : '0 3px 10px rgba(15,23,42,0.22)'};
            font-weight:900;
            font-size:${isSelected ? '11px' : hasJobs ? '10px' : '9px'};
            line-height:1.1;
            white-space:nowrap;
            transition:transform 0.15s ease;
          ">
            <span>${escapeHtml(city.label)}</span>
            ${
              count > 0
                ? `<span style="background:rgba(255,255,255,0.24);padding:1px 5px;border-radius:9999px;font-size:9px;font-weight:900;">${count}</span>`
                : ''
            }
          </div>
          <div style="
            width:0;height:0;
            border-left:5px solid transparent;
            border-right:5px solid transparent;
            border-top:6px solid ${bgClass};
            margin-top:-1px;
            filter:drop-shadow(0 2px 2px rgba(0,0,0,0.2));
          "></div>
        </div>
      `;

      const marker = L.marker([city.lat, city.lng], {
        icon: L.divIcon({
          className: 'amal-map-pin-icon',
          html: pillHtml,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
        zIndexOffset: isSelected ? 1000 : isFilterMatched ? 700 : hasJobs ? 300 : 100,
      });

      marker.on('click', () => {
        focusCity(city);
      });

      marker.addTo(group);

      // When zoomed in, plot individual job pins around the city center like Google Maps
      if (showIndividualJobs && hasJobs) {
        cityJobs.slice(0, 18).forEach((job, idx) => {
          const coords = getJobCoords(job, city, idx, cityJobs.length);
          const isActiveJob = previewJob?.id === job.id;
          const jobPinHtml = `
            <div style="transform:translate(-50%,-100%);cursor:pointer;display:flex;flex-direction:column;align-items:center;">
              <div style="
                display:inline-flex;align-items:center;gap:3px;
                padding:${isActiveJob ? '4px 8px' : '2.5px 6px'};
                border-radius:10px;
                background:${isActiveJob ? '#0f172a' : '#0ea5e9'};
                color:#fff;
                border:1.5px solid #fff;
                box-shadow:0 4px 12px rgba(15,23,42,0.3);
                font-size:9px;font-weight:800;white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;
              ">
                <span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(job.title.slice(0, 18))}</span>
              </div>
              <div style="width:6px;height:6px;border-radius:9999px;background:${isActiveJob ? '#0f172a' : '#0ea5e9'};border:1.5px solid #fff;margin-top:1px;"></div>
            </div>
          `;
          const jobMarker = L.marker(coords, {
            icon: L.divIcon({
              className: 'amal-job-dot-icon',
              html: jobPinHtml,
              iconSize: [0, 0],
              iconAnchor: [0, 0],
            }),
            zIndexOffset: isActiveJob ? 1100 : 450,
          });

          jobMarker.on('click', () => {
            setActiveCityId(city.id);
            setSelectedJobId(job.id);
            setPreviewJobIdx(idx);
          });
          jobMarker.addTo(jobGroup);
        });
      }
    });
  }, [cityStats, activeNode, selectedLocation, isDark, currentZoom, previewJob, focusCity]);

  // Render user GPS blue dot & accuracy halo
  useEffect(() => {
    const group = userMarkerLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!userLocation) return;

    L.circle(userLocation, {
      radius: 12000,
      color: '#2563eb',
      fillColor: '#3b82f6',
      fillOpacity: 0.12,
      weight: 1,
    }).addTo(group);

    L.marker(userLocation, {
      icon: L.divIcon({
        className: 'amal-user-loc-icon',
        html: `
          <div style="position:relative;transform:translate(-50%,-50%);">
            <span class="amal-pin-pulse-ring" style="width:30px;height:30px;background:rgba(37,99,235,0.35);"></span>
            <div style="width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(37,99,235,0.6);"></div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      }),
      zIndexOffset: 1200,
    }).addTo(group);
  }, [userLocation]);

  const handleLocateMe = useCallback(() => {
    if (!navigator.geolocation) {
      showToast('المتصفح لا يدعم تحديد الموقع الجغرافي');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserLocation([lat, lng]);

        // Find nearest Iraqi city
        let nearest = IRAQ_CITIES[0];
        let minDist = Infinity;
        for (const c of IRAQ_CITIES) {
          const d = distanceKm(lat, lng, c.lat, c.lng);
          if (d < minDist) {
            minDist = d;
            nearest = c;
          }
        }
        setActiveCityId(nearest.id);
        mapRef.current?.flyTo([lat, lng], 10, { duration: 0.9 });
        showToast(`أقرب محافظة إليك: ${nearest.label} (${minDist} كم)`);
      },
      () => {
        setLocating(false);
        showToast('تعذر تحديد موقعك. تأكد من تفعيل صلاحية الموقع.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }, [showToast]);

  const handleResetView = useCallback(() => {
    mapRef.current?.fitBounds(IRAQ_BOUNDS, { padding: [22, 22], animate: true });
  }, []);

  const handleZoomIn = useCallback(() => mapRef.current?.zoomIn(), []);
  const handleZoomOut = useCallback(() => mapRef.current?.zoomOut(), []);

  const handleNextJob = useCallback(() => {
    if (!activeNode || activeNode.jobs.length <= 1) return;
    setSelectedJobId(null);
    setPreviewJobIdx(i => (i + 1) % activeNode.jobs.length);
  }, [activeNode]);

  const handlePrevJob = useCallback(() => {
    if (!activeNode || activeNode.jobs.length <= 1) return;
    setSelectedJobId(null);
    setPreviewJobIdx(i => (i - 1 + activeNode.jobs.length) % activeNode.jobs.length);
  }, [activeNode]);

  const activeDistanceKm = useMemo(() => {
    if (!userLocation || !activeNode) return null;
    return distanceKm(userLocation[0], userLocation[1], activeNode.city.lat, activeNode.city.lng);
  }, [userLocation, activeNode]);

  const mapWorkspace = (fullscreenMode: boolean) => (
    <div
      className={`amal-map-container relative w-full ${
        fullscreenMode ? 'h-full rounded-none border-0' : 'h-72 sm:h-80 md:h-[23rem] rounded-2xl border border-slate-200/80 dark:border-slate-700/80'
      } overflow-hidden isolate z-0 shadow-inner bg-slate-100 dark:bg-[#0b1324]`}
      dir="rtl"
    >
      {/* Real Leaflet Map Canvas */}
      <div ref={mapContainerRef} className="w-full h-full z-0" />

      {/* Top Overlay: Search Box + Remote Pill + Fullscreen Close */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-[500] flex items-start justify-between gap-2 pointer-events-none">
        {/* City Search Box (Google Maps style) */}
        <div className="relative flex-1 max-w-[235px] sm:max-w-[270px] pointer-events-auto">
          <div className="flex items-center gap-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 rounded-2xl px-2.5 py-1.5 shadow-md">
            <Search size={13} className="text-[#0a66c2] shrink-0" />
            <input
              type="text"
              value={cityQuery}
              onFocus={() => setShowSearchResults(true)}
              onChange={e => {
                setCityQuery(e.target.value);
                setShowSearchResults(true);
              }}
              placeholder="ابحث عن محافظة..."
              className="w-full bg-transparent text-[11px] font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none"
            />
            {cityQuery && (
              <button
                type="button"
                onClick={() => {
                  setCityQuery('');
                  setShowSearchResults(false);
                }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {showSearchResults && (
            <div className="absolute top-full mt-1.5 right-0 left-0 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden py-1">
              {filteredSearchCities.length > 0 ? (
                filteredSearchCities.map(({ city, jobs: cJobs }) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => focusCity(city, 10)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-right hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-black text-slate-800 dark:text-slate-100">
                      <MapPin size={11} className={cJobs.length > 0 ? 'text-emerald-600' : 'text-slate-400'} />
                      {city.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                        cJobs.length > 0
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {cJobs.length} وظيفة
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-3 py-2 text-[10px] font-bold text-slate-400 text-center">لا توجد نتائج</div>
              )}
            </div>
          )}
        </div>

        {/* Right/End shortcut pills */}
        <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectCity('عن بُعد');
              if (fullscreenMode) setIsFullscreen(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 text-[10px] font-black text-indigo-600 dark:text-indigo-400 shadow-md hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Globe size={11} />
            <span className="hidden sm:inline">عن بُعد</span>
            <span>({remoteJobsCount})</span>
          </button>

          {fullscreenMode && (
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-2xl bg-slate-900/90 dark:bg-white text-white dark:text-slate-900 shadow-lg cursor-pointer hover:scale-105 transition-transform"
              title="إغلاق وضع ملء الشاشة"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Geolocation / Map Status Toast */}
      {geoMessage && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-[520] px-3 py-1.5 rounded-full bg-slate-900/90 text-white text-[10px] font-black shadow-lg whitespace-nowrap pointer-events-none">
          {geoMessage}
        </div>
      )}

      {/* Left Floating Control Stack (Google Maps style) */}
      <div className="absolute left-2.5 top-1/2 -translate-y-1/2 z-[500] flex flex-col gap-1.5 pointer-events-auto">
        <div className="flex flex-col bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-md overflow-hidden">
          <button
            type="button"
            onClick={handleZoomIn}
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title="تكبير"
          >
            <Plus size={14} />
          </button>
          <div className="h-px bg-slate-200/80 dark:bg-slate-700/80" />
          <button
            type="button"
            onClick={handleZoomOut}
            className="w-8 h-8 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            title="تصغير"
          >
            <Minus size={14} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          className={`w-8 h-8 flex items-center justify-center rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 shadow-md cursor-pointer transition-colors ${
            userLocation ? 'text-[#0a66c2] dark:text-sky-400' : 'text-slate-700 dark:text-slate-200'
          } hover:bg-blue-50 dark:hover:bg-slate-800 ${locating ? 'animate-pulse' : ''}`}
          title="تحديد موقعي الحالي"
        >
          <Crosshair size={14} />
        </button>

        <button
          type="button"
          onClick={handleResetView}
          className="w-8 h-8 flex items-center justify-center rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          title="إظهار كامل العراق"
        >
          <RotateCcw size={13} />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLayerMenu(v => !v)}
            className={`w-8 h-8 flex items-center justify-center rounded-2xl backdrop-blur-md border shadow-md cursor-pointer transition-colors ${
              showLayerMenu
                ? 'bg-[#0a66c2] border-[#0a66c2] text-white'
                : 'bg-white/95 dark:bg-slate-900/95 border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="نوع الخريطة"
          >
            <Layers size={14} />
          </button>

          {showLayerMenu && (
            <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-1.5 min-w-[165px] space-y-1">
              {STYLE_OPTIONS.map(opt => {
                const active = mapStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMapStyle(opt.id);
                      setShowLayerMenu(false);
                    }}
                    className={`w-full flex items-center gap-2 p-1.5 rounded-xl text-right cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/60 border border-[#0a66c2]/40'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
                    }`}
                  >
                    <span className={`w-7 h-7 rounded-lg bg-gradient-to-br ${opt.swatch} border border-slate-300/60 shrink-0`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-black text-slate-900 dark:text-white leading-tight">
                        {opt.label}
                      </span>
                      <span className="block text-[8.5px] font-bold text-slate-500 dark:text-slate-400 truncate">
                        {opt.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsFullscreen(v => !v)}
          className="w-8 h-8 flex items-center justify-center rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          title={fullscreenMode ? 'تصغير الخريطة' : 'تكبير ملء الشاشة'}
        >
          {fullscreenMode ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      </div>

      {/* Zoom hint badge */}
      {currentZoom < 9 && (
        <div className="hidden sm:inline-flex items-center gap-1 absolute bottom-[5.8rem] right-2.5 z-[490] px-2.5 py-1 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 text-[9px] font-bold text-slate-600 dark:text-slate-300 shadow-sm pointer-events-none">
          <Sparkles size={10} className="text-[#0a66c2]" />
          <span>قرّب الخريطة لرؤية الوظائف الفردية والشوارع بالتفصيل</span>
        </div>
      )}

      {/* Floating Bottom City / Job Preview Card (Google Maps Place Card style) */}
      {activeNode && (
        <div className="absolute bottom-2.5 left-2.5 right-2.5 z-[500] bg-white/96 dark:bg-slate-900/96 backdrop-blur-md rounded-2xl border border-slate-200/90 dark:border-slate-700/90 p-2.5 sm:p-3 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div
            className={`min-w-0 flex-1 ${previewJob ? 'cursor-pointer group' : ''}`}
            onClick={() => {
              if (previewJob) {
                if (fullscreenMode) setIsFullscreen(false);
                onOpenJob(previewJob);
              }
            }}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#0a66c2] dark:text-sky-400 flex items-center justify-center shrink-0">
                <MapPin size={11} />
              </span>
              <span className="text-xs font-black text-slate-900 dark:text-white truncate group-hover:text-[#0a66c2] transition-colors">
                {previewJob ? previewJob.title : `${activeNode.city.label} — استكشاف الفرص`}
              </span>
              {activeNode.jobs.length > 1 && (
                <div
                  className="inline-flex items-center gap-0.5 mr-auto bg-slate-100 dark:bg-slate-800 rounded-lg px-1 py-0.5 shrink-0"
                  onClick={e => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={handlePrevJob}
                    className="p-0.5 text-slate-600 dark:text-slate-300 hover:text-[#0a66c2] cursor-pointer"
                    title="الوظيفة السابقة"
                  >
                    <ChevronRight size={12} />
                  </button>
                  <span className="text-[9px] font-black text-slate-600 dark:text-slate-300 px-0.5">
                    {(previewJobIdx % activeNode.jobs.length) + 1}/{activeNode.jobs.length}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextJob}
                    className="p-0.5 text-slate-600 dark:text-slate-300 hover:text-[#0a66c2] cursor-pointer"
                    title="الوظيفة التالية"
                  >
                    <ChevronLeft size={12} />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
              <span className="truncate max-w-[180px] sm:max-w-[260px]">
                {previewJob
                  ? `${previewJob.company} • ${previewJob.location || activeNode.city.label}`
                  : `لا توجد وظائف مفتوحة مسجلة حالياً في ${activeNode.city.label}`}
              </span>
              {previewJob?.salary && (
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black">
                  {previewJob.salary}
                </span>
              )}
              {activeDistanceKm !== null && (
                <span className="inline-flex items-center gap-0.5 text-[#0a66c2] dark:text-sky-400 font-black">
                  <Navigation size={9} />
                  {activeDistanceKm} كم
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <a
              href={getGoogleMapsDirectionsUrl(activeNode.city.lat, activeNode.city.lng, userLocation)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={e => e.stopPropagation()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-black transition-colors"
              title="فتح الموقع في خرائط Google"
            >
              <ExternalLink size={11} />
              <span>خرائط Google</span>
            </a>

            {selectedLocation ? (
              <button
                type="button"
                onClick={() => onSelectCity('')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-black cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                عرض الكل
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                onSelectCity(activeNode.city.label);
                if (fullscreenMode) setIsFullscreen(false);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0a66c2] hover:bg-[#004182] text-white text-[10px] font-black shadow-sm cursor-pointer active:scale-95 transition-transform"
            >
              <span>وظائف {activeNode.city.label}</span>
              <ArrowLeft size={11} />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  // Quick top governorate chips ranked by job count
  const quickCities = useMemo(
    () =>
      [...cityStats]
        .sort((a, b) => b.jobs.length - a.jobs.length)
        .filter((c, i) => c.jobs.length > 0 || i < 5)
        .slice(0, 8),
    [cityStats]
  );

  return (
    <>
      <div
        className="bg-white dark:bg-slate-900/90 rounded-[2rem] border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden transition-colors"
        dir="rtl"
      >
        {/* Header Bar */}
        <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0a66c2] dark:text-sky-400 flex items-center justify-center shrink-0">
              <MapPin size={14} />
            </span>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              خريطة الوظائف التفاعلية
            </h3>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0a66c2] text-white text-[10px] font-black shrink-0">
              <Briefcase size={10} />
              {activeJobsCount}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold shrink-0">
              <Building2 size={11} />
              الشركات {activeCompaniesCount}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeNode && (
              <a
                href={getGoogleMapsUrl(activeNode.city.lat, activeNode.city.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[10px] font-black text-[#0a66c2] dark:text-sky-400 transition-colors"
                title="فتح في خرائط Google"
              >
                <ExternalLink size={11} />
                <span>خرائط Google</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setExpanded(v => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-black text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
            >
              <span>{expanded ? 'إخفاء' : 'عرض الخريطة'}</span>
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>

        {expanded && (
          <div className="p-3 sm:p-4 space-y-2.5">
            {/* Inline Real Map (unmounted while fullscreen portal is open so only one Leaflet instance runs) */}
            {!isFullscreen && mapWorkspace(false)}

            {/* Quick Governorate Pills Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
              {quickCities.map(({ city, jobs: cJobs }) => {
                const isSelected = activeNode?.city.id === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => focusCity(city, 10)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                      isSelected
                        ? 'bg-[#0a66c2] text-white border-[#0a66c2] shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-[#0a66c2]/50'
                    }`}
                  >
                    <span>{city.label}</span>
                    {cJobs.length > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-black ${
                          isSelected
                            ? 'bg-white/25 text-white'
                            : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {cJobs.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Interactive Map Modal Portal */}
      {isFullscreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-950/80 backdrop-blur-sm flex flex-col">
            <div className="flex-1 w-full h-full">{mapWorkspace(true)}</div>
          </div>,
          document.body
        )}
    </>
  );
};
