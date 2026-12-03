import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Loader2, MapPin, Plane, Search } from 'lucide-react';
import { getFlightCorridorOverlays } from '../engine/flightCorridors';
import { DIMENSION_META } from '../engine/presets';
import type {
  AppSettings,
  CandidateHouse,
  DimensionKey,
  LatLng,
  PoiItem,
  ScoreReport,
  SearchPlaceSuggestion,
  Workplace,
} from '../types/rental';
import { searchPlaces } from '../services/geoProvider';

interface MapWorkspaceProps {
  settings: AppSettings;
  currentReport: ScoreReport | null;
  focusedPoi: PoiItem | null;
  workplaces: Workplace[];
  candidates: CandidateHouse[];
  loading: boolean;
  onSelectCoord: (coord: LatLng, name?: string, address?: string) => void;
  onSelectCandidate: (candidate: CandidateHouse) => void;
  onApiError: (err: unknown) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SHANGHAI_CENTER: LatLng = { lat: 31.2248, lng: 121.4567 };

export function MapWorkspace({
  settings,
  currentReport,
  focusedPoi,
  workplaces,
  candidates,
  loading,
  onSelectCoord,
  onSelectCandidate,
  onApiError,
}: MapWorkspaceProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchPlaceSuggestion[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [activeDimFilter, setActiveDimFilter] = useState<DimensionKey | 'all'>('all');
  const [showFlightCorridors, setShowFlightCorridors] = useState(true);

  const onSelectCoordRef = useRef(onSelectCoord);
  onSelectCoordRef.current = onSelectCoord;

  // Initialize Leaflet map with GCJ-02 AMap street tiles
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [SHANGHAI_CENTER.lat, SHANGHAI_CENTER.lng],
      zoom: 12,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer(
      'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      {
        subdomains: ['1', '2', '3', '4'],
        maxZoom: 18,
        minZoom: 9,
        attribution: '&copy; 高德地图底图',
      }
    ).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayLayerRef.current = layerGroup;

    map.on('click', (e: L.LeafletMouseEvent) => {
      onSelectCoordRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    return () => {
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
    };
  }, []);

  // Pan map when currentReport changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !currentReport) return;
    map.setView([currentReport.coord.lat, currentReport.coord.lng], Math.max(map.getZoom(), 14), {
      animate: true,
    });
  }, [currentReport?.locationId, currentReport?.coord.lat, currentReport?.coord.lng]);

  // Pan to focused POI
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedPoi) return;
    map.setView([focusedPoi.coord.lat, focusedPoi.coord.lng], 16, { animate: true });
  }, [focusedPoi]);

  // Render overlays: flight corridors, circles, POIs, risks, workplaces, candidates, active pin
  useEffect(() => {
    const group = overlayLayerRef.current;
    if (!group) return;
    group.clearLayers();

    // 0. Shanghai Airport Flight Corridors (non-interactive so map click-to-score still works)
    if (showFlightCorridors) {
      for (const corridor of getFlightCorridorOverlays()) {
        L.polygon(
          corridor.moderatePolygon.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: '#f59e0b',
            weight: 1,
            opacity: 0.4,
            dashArray: '4 4',
            fillColor: '#f59e0b',
            fillOpacity: 0.08,
            interactive: false,
          }
        ).addTo(group);

        L.polygon(
          corridor.severePolygon.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: '#e11d48',
            weight: 1.2,
            opacity: 0.55,
            fillColor: '#e11d48',
            fillOpacity: 0.14,
            interactive: false,
          }
        ).addTo(group);

        L.polyline(
          corridor.axisLine.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: '#be123c',
            weight: 1.5,
            opacity: 0.65,
            dashArray: '6 4',
            interactive: false,
          }
        ).addTo(group);
      }
    }

    // 1. Saved candidates pins
    for (const c of candidates) {
      if (currentReport && Math.abs(c.raw.coord.lat - currentReport.coord.lat) < 0.0002 && Math.abs(c.raw.coord.lng - currentReport.coord.lng) < 0.0002) {
        continue;
      }
      const icon = L.divIcon({
        className: 'custom-candidate-pin',
        html: `<div style="background:#0f172a;color:#fff;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25);">${escapeHtml(c.customName.slice(0, 8))}</div>`,
        iconSize: [0, 0],
        iconAnchor: [24, 12],
      });
      const marker = L.marker([c.raw.coord.lat, c.raw.coord.lng], { icon });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectCandidate(c);
      });
      marker.addTo(group);
    }

    // 2. Workplace pins
    for (const wp of workplaces) {
      const icon = L.divIcon({
        className: 'custom-wp-pin',
        html: `<div style="background:#2563eb;color:#fff;padding:3px 8px;border-radius:8px;font-size:11px;font-weight:600;white-space:nowrap;border:2px solid #fff;box-shadow:0 2px 8px rgba(37,99,235,.4);">🏢 ${escapeHtml(wp.label)}: ${escapeHtml(wp.name.slice(0, 8))}</div>`,
        iconSize: [0, 0],
        iconAnchor: [30, 14],
      });
      L.marker([wp.coord.lat, wp.coord.lng], { icon })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${escapeHtml(wp.label)}：${escapeHtml(wp.name)}</strong><br/>${escapeHtml(wp.address || '')}</div>`
        )
        .addTo(group);
    }

    // 3. Current active location & concentric circles & POIs
    if (currentReport) {
      const { coord } = currentReport;
      // 500m, 1000m, 1500m rings
      const rings: Array<{ radius: number; color: string; dash: string }> = [
        { radius: 1500, color: '#94a3b8', dash: '4 4' },
        { radius: 1000, color: '#64748b', dash: '4 4' },
        { radius: 500, color: '#2563eb', dash: '2 3' },
      ];
      for (const ring of rings) {
        L.circle([coord.lat, coord.lng], {
          radius: ring.radius,
          color: ring.color,
          weight: 1.2,
          opacity: 0.55,
          dashArray: ring.dash,
          fillColor: ring.color,
          fillOpacity: ring.radius === 500 ? 0.04 : 0.01,
          interactive: false,
        }).addTo(group);
      }

      // Highlighted POIs by dimension filter
      const dimsToRender: DimensionKey[] =
        activeDimFilter === 'all'
          ? ['commute', 'living', 'amenities', 'parking', 'noise', 'floorplan']
          : [activeDimFilter];

      const seenPoi = new Set<string>();
      for (const dimKey of dimsToRender) {
        const color = DIMENSION_META[dimKey].color;
        for (const poi of currentReport.dimensions[dimKey].matchedPois) {
          if (seenPoi.has(poi.id)) continue;
          seenPoi.add(poi.id);
          const isFocused = focusedPoi?.id === poi.id;
          const marker = L.circleMarker([poi.coord.lat, poi.coord.lng], {
            radius: isFocused ? 9 : 6,
            color: '#ffffff',
            weight: isFocused ? 3 : 1.5,
            fillColor: color,
            fillOpacity: 0.92,
          });
          marker.bindPopup(
            `<div style="font-size:12px;line-height:1.5;">
              <div style="font-weight:700;color:#0f172a;">${escapeHtml(poi.name)}</div>
              <div style="color:#475569;">${escapeHtml(DIMENSION_META[dimKey].label)} · 距目标约 ${poi.distance}m</div>
              ${poi.linesText ? `<div style="color:#2563eb;">${escapeHtml(poi.linesText)}</div>` : ''}
            </div>`
          );
          marker.addTo(group);
          if (isFocused) {
            marker.openPopup();
          }
        }
      }

      // Risk markers (300m)
      for (const risk of currentReport.risks) {
        if (!risk.coord) continue;
        const badgeColor =
          risk.severity === 'high' ? '#dc2626' : risk.severity === 'medium' ? '#d97706' : '#0284c7';
        const icon = L.divIcon({
          className: 'custom-risk-pin',
          html: `<div style="background:${badgeColor};color:#fff;width:20px;height:20px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);">!</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        const impactLabel =
          risk.category === 'noise'
            ? `噪音维度 -${risk.deduction}分（按噪音权重计入）`
            : `环境避坑 -${risk.deduction}分`;
        L.marker([risk.coord.lat, risk.coord.lng], { icon })
          .bindPopup(
            `<div style="font-size:12px;max-width:220px;">
              <div style="font-weight:700;color:${badgeColor};">⚠ 避坑提示：${escapeHtml(risk.name)}</div>
              <div style="margin-top:2px;">距离约 ${risk.distance}m · ${impactLabel}</div>
              <div style="margin-top:4px;color:#475569;">${escapeHtml(risk.advice)}</div>
            </div>`
          )
          .addTo(group);
      }

      // Active target marker
      const targetIcon = L.divIcon({
        className: 'custom-target-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
          <div style="background:#0f172a;color:#fff;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;border:2px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.35);">
            ${escapeHtml(currentReport.name.slice(0, 12))} · ${currentReport.finalScore}分
          </div>
          <div style="width:10px;height:10px;background:#ef4444;border:2px solid #fff;border-radius:999px;margin-top:2px;box-shadow:0 2px 4px rgba(0,0,0,.3);"></div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([coord.lat, coord.lng], { icon: targetIcon, zIndexOffset: 500 }).addTo(group);
    }
  }, [
    currentReport,
    focusedPoi,
    workplaces,
    candidates,
    activeDimFilter,
    showFlightCorridors,
    onSelectCandidate,
  ]);

  const handleSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    try {
      const list = await searchPlaces(q, settings);
      setSuggestions(list);
      setShowDropdown(true);
    } catch (err) {
      onApiError(err);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100">
      {/* Floating Search Bar */}
      <div className="absolute left-3 right-3 top-3 z-[400] flex flex-col gap-2 sm:left-4 sm:right-auto sm:w-[448px]">
        <div className="flex items-center gap-1.5 rounded-2xl bg-white/95 p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/8 backdrop-blur-md transition focus-within:ring-2 focus-within:ring-blue-500/40">
          <Search className="ml-2.5 h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="搜索上海小区/地铁/板块（如：静安寺、张江）"
            className="w-full bg-transparent px-1.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={handleSearch}
            disabled={searching}
            className="shrink-0 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:from-slate-800 hover:to-slate-700 disabled:opacity-50"
          >
            {searching ? '搜索中...' : '搜索打分'}
          </button>
        </div>

        {showDropdown && suggestions.length > 0 && (
          <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
            <div className="flex items-center justify-between px-2 py-1 text-[11px] text-slate-400">
              <span>选择地点即时打分（{suggestions.length} 条结果）</span>
              <button
                type="button"
                onClick={() => setShowDropdown(false)}
                className="text-slate-500 hover:text-slate-800"
              >
                关闭
              </button>
            </div>
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setShowDropdown(false);
                  setQuery(item.name);
                  onSelectCoord(item.coord, item.name, item.address);
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-blue-50"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                <div>
                  <div className="text-xs font-semibold text-slate-800">{item.name}</div>
                  <div className="text-[11px] text-slate-500">{item.address}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        {showDropdown && suggestions.length === 0 && !searching && (
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-lg">
            未找到匹配地点，你可以直接在地图上点击任意位置进行打分。
          </div>
        )}
      </div>

      {/* Dimension Filter Chips */}
      <div className="absolute bottom-4 left-3 z-[400] flex max-w-[calc(100%-64px)] flex-wrap gap-1 rounded-2xl bg-white/92 p-1.5 shadow-lg shadow-slate-900/10 ring-1 ring-slate-900/8 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveDimFilter('all')}
          className={`whitespace-nowrap rounded-xl px-2.5 py-1 text-[11px] font-semibold transition ${
            activeDimFilter === 'all'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900'
          }`}
        >
          全部配套点位
        </button>
        {(Object.keys(DIMENSION_META) as DimensionKey[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setActiveDimFilter(k)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 text-[11px] font-medium transition ${
              activeDimFilter === k
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900'
            }`}
          >
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: DIMENSION_META[k].color }}
            />
            {DIMENSION_META[k].shortLabel}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setShowFlightCorridors((v) => !v)}
          title="显示/隐藏虹桥及浦东机场起降飞机航道噪音带"
          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
            showFlightCorridors
              ? 'border-rose-300 bg-rose-50 text-rose-700'
              : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Plane className="h-3 w-3" />
          飞机航道
        </button>
      </div>

      {/* Loading Indicator */}
      {loading && (
        <div className="absolute right-4 top-4 z-[400] inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-blue-700 shadow-md">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          正在分析周边配套与通勤...
        </div>
      )}

      {/* Map Hint */}
      <div className="pointer-events-none absolute bottom-24 right-3 z-[400] hidden rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] text-white shadow-sm backdrop-blur-xs sm:block">
        点击地图任意位置即可打分 · 蓝圈 500m / 灰圈 1km & 1.5km
      </div>

      <div ref={mapContainerRef} className="h-full w-full" />
    </div>
  );
}
