import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { motion } from 'framer-motion';
import { Calendar, RotateCcw } from 'lucide-react';
import type { MC2Bundle, PlaceInfo, SourceKey } from '../types';

interface OceanusMapTimelineProps {
  bundle: MC2Bundle;
  activeSource: SourceKey;
  showBlindspot: boolean;
  selectedMember: string | null;
  dateRange: [string, string] | null;
  onChangeDateRange: (range: [string, string] | null) => void;
  onSelectMember: (memberId: string | null) => void;
}

const ZONE_COLORS: Record<string, string> = {
  tourism: '#c4492d',
  commercial: '#a47929',
  industrial: '#1b5e6b',
  government: '#3d3b36',
  residential: '#7c7569',
  connector: '#9d9588',
  unknown: '#b2aa9c',
};

const ZONE_SHORT: Record<string, string> = {
  tourism: '旅游景区',
  commercial: '商业集市',
  industrial: '工业渔港',
  government: '政府行政',
  residential: '居民社区',
  connector: '轮渡枢纽',
};

export function OceanusMapTimeline({
  bundle,
  activeSource,
  showBlindspot,
  selectedMember,
  dateRange,
  onChangeDateRange,
  onSelectMember,
}: OceanusMapTimelineProps) {
  const [colorByYearBatch, setColorByYearBatch] = useState(false);
  const [hoverPlace, setHoverPlace] = useState<{
    place: PlaceInfo;
    curVisits: number;
    fullVisits: number;
    x: number;
    y: number;
  } | null>(null);

  const brushSvgRef = useRef<SVGGElement | null>(null);
  const brushInstanceRef = useRef<d3.BrushBehavior<unknown> | null>(null);

  const MAP_W = 640;
  const MAP_H = 278;
  const TL_W = 640;
  const TL_H = 166;
  const TL_LEFT = 104;
  const TL_RIGHT = 18;
  const TL_TOP = 18;
  const TL_BOTTOM = 26;

  // Fit Mercator projection cleanly to the two inhabited islands (Suna Island & Thalassa Retreat)
  // where 100% of all 7 cities and 172 committee trip stops lie, clipping distant ocean buoys
  const { projection, regionPolygons, cityLabels } = useMemo(() => {
    const focusBox: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [-166.15, 38.89],
          [-164.1, 39.87],
        ],
      },
    };

    const proj = d3
      .geoMercator()
      .fitExtent(
        [
          [20, 16],
          [MAP_W - 20, MAP_H - 22],
        ],
        focusBox
      );
    const pathGen = d3.geoPath().projection(proj);

    const polygons: Array<{
      idx: number;
      name: string;
      kind: string;
      d: string;
      centroid: [number, number];
    }> = [];

    const cities: Array<{ name: string; x: number; y: number }> = [];

    bundle.geojson.features.forEach((feat, idx) => {
      const props = (feat.properties || {}) as Record<string, unknown>;
      const kind = String(props.Kind || '');
      const name = String(props.Name || '');
      const geomType = feat.geometry?.type;

      if (kind === 'buoy') return; // skip far-off ocean exit buoys

      if (kind === 'city' && geomType === 'Point') {
        const coords = (feat.geometry as GeoJSON.Point).coordinates as [number, number];
        const pt = proj(coords);
        if (pt) {
          cities.push({ name, x: pt[0], y: pt[1] });
        }
        return;
      }

      if (geomType === 'Polygon' || geomType === 'MultiPolygon') {
        const d = pathGen(feat) || '';
        const centroid = pathGen.centroid(feat);
        polygons.push({ idx, name, kind, d, centroid });
      }
    });

    return { projection: proj, regionPolygons: polygons, cityLabels: cities };
  }, [bundle.geojson]);

  const filteredTrips = useMemo(() => {
    return bundle.trips.filter((tr) => {
      if (selectedMember && tr.personId !== selectedMember) return false;
      if (dateRange && (tr.normDate < dateRange[0] || tr.normDate > dateRange[1])) {
        return false;
      }
      return true;
    });
  }, [bundle.trips, selectedMember, dateRange]);

  const mapOverlay = useMemo(() => {
    const placeById = new Map<string, PlaceInfo>();
    bundle.places.forEach((pl) => placeById.set(pl.id, pl));

    const visitMap = new Map<string, { cur: number; full: number }>();
    const routeMap = new Map<
      string,
      {
        p1: [number, number];
        p2: [number, number];
        cur: number;
        full: number;
      }
    >();

    for (const tr of filteredTrips) {
      const tripInCur = tr.inSources[activeSource];
      const coordsFull: Array<{ id: string; pt: [number, number]; inCur: boolean }> = [];

      for (const st of tr.stops) {
        const stopInCur = tripInCur && st.inSources[activeSource];
        const v = visitMap.get(st.placeId) || { cur: 0, full: 0 };
        v.full += 1;
        if (stopInCur) v.cur += 1;
        visitMap.set(st.placeId, v);

        const projected = projection([st.lon, st.lat]);
        if (projected) {
          coordsFull.push({
            id: st.placeId,
            pt: [projected[0], projected[1]],
            inCur: stopInCur,
          });
        }
      }

      for (let i = 0; i < coordsFull.length - 1; i++) {
        const a = coordsFull[i];
        const b = coordsFull[i + 1];
        if (a.id === b.id) continue;
        const key = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
        const seg = routeMap.get(key) || {
          p1: a.pt,
          p2: b.pt,
          cur: 0,
          full: 0,
        };
        seg.full += 1;
        if (a.inCur && b.inCur) seg.cur += 1;
        routeMap.set(key, seg);
      }
    }

    const placeDots = Array.from(visitMap.entries())
      .map(([pid, cnt]) => {
        const pl = placeById.get(pid);
        if (!pl) return null;
        const pt = projection([pl.lon, pl.lat]);
        if (!pt) return null;
        return {
          place: pl,
          x: pt[0],
          y: pt[1],
          cur: cnt.cur,
          full: cnt.full,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return {
      placeDots,
      routes: Array.from(routeMap.values()),
    };
  }, [bundle.places, filteredTrips, activeSource, projection]);

  const xScale = useMemo(() => {
    return d3
      .scaleTime()
      .domain([new Date('2040-03-27T00:00:00'), new Date('2040-08-05T23:59:59')])
      .range([TL_LEFT, TL_W - TL_RIGHT]);
  }, []);

  useEffect(() => {
    if (!brushSvgRef.current) return;
    const brush = d3
      .brushX()
      .extent([
        [TL_LEFT, TL_TOP],
        [TL_W - TL_RIGHT, TL_H - TL_BOTTOM],
      ])
      .on('end', (event) => {
        if (!event.sourceEvent) return;
        if (!event.selection) {
          onChangeDateRange(null);
          return;
        }
        const [x0, x1] = event.selection as [number, number];
        const d0 = xScale.invert(x0).toISOString().slice(0, 10);
        const d1 = xScale.invert(x1).toISOString().slice(0, 10);
        onChangeDateRange([d0, d1]);
      });

    brushInstanceRef.current = brush;
    const g = d3.select(brushSvgRef.current);
    g.call(brush);
  }, [xScale, onChangeDateRange]);

  useEffect(() => {
    if (!brushSvgRef.current || !brushInstanceRef.current) return;
    const g = d3.select(brushSvgRef.current);
    if (!dateRange) {
      g.call(brushInstanceRef.current.move, null);
    } else {
      const x0 = xScale(new Date(`${dateRange[0]}T00:00:00`));
      const x1 = xScale(new Date(`${dateRange[1]}T23:59:59`));
      g.call(brushInstanceRef.current.move, [x0, x1]);
    }
  }, [dateRange, xScale]);

  const activeTripCount = filteredTrips.filter((t) => t.inSources[activeSource]).length;
  const batch0040InActive = filteredTrips.filter(
    (t) => t.inSources[activeSource] && t.yearPrefix === '0040'
  ).length;
  const batch2040InActive = filteredTrips.filter(
    (t) => t.inSources[activeSource] && t.yearPrefix === '2040'
  ).length;

  return (
    <section className="panel-sheet">
      <div className="panel-header">
        <div>
          <div className="panel-index">VIEW 03 · 地理空间轨迹与出行时间线联动</div>
          <h2 className="panel-title">Oceanus 双主岛公务出行地图与 3—8 月时间轴框选</h2>
          <p className="panel-desc">
            上图聚焦两座主岛的 7 座城镇、海域保护区/渔场与停靠轨迹；下图横向拖拽即可框选时间段，并可透视 0040/2040 年份采集批次。
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setColorByYearBatch((v) => !v)}
            className={`toggle-chip ${colorByYearBatch ? 'active-blindspot' : ''}`}
            style={{ padding: '4px 9px', fontSize: '11.5px' }}
          >
            <Calendar size={12} />
            {colorByYearBatch ? '已开启 0040/2040 批次透视' : '透视 0040/2040 年份批次'}
          </button>
          {dateRange && (
            <button
              type="button"
              onClick={() => onChangeDateRange(null)}
              className="toggle-chip"
              style={{ padding: '4px 8px', fontSize: '11.5px' }}
              title="清除时间框选"
            >
              <RotateCcw size={12} />
              重置时段
            </button>
          )}
        </div>
      </div>

      <div
        className="legend-row"
        style={{
          justifyContent: 'space-between',
          marginBottom: 8,
          padding: '5px 10px',
          background: 'var(--bg-well)',
          borderRadius: 2,
        }}
      >
        <div className="legend-row" style={{ gap: 8 }}>
          {Object.entries(ZONE_SHORT).map(([z, label]) => (
            <span key={z} className="legend-item">
              <span
                className="swatch"
                style={{ background: ZONE_COLORS[z], borderRadius: '50%' }}
              />
              {label}
            </span>
          ))}
        </div>
        <div className="tabular-nums" style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}>
          行程 <strong>{activeTripCount}</strong>/{filteredTrips.length} 趟
          {colorByYearBatch && (
            <span>
              （0040批 <strong>{batch0040InActive}</strong> · 2040批 <strong>{batch2040InActive}</strong>）
            </span>
          )}
        </div>
      </div>

      {/* Oceanus Focused Archipelago Cartography */}
      <div
        style={{
          position: 'relative',
          background: '#e5dfd0',
          border: '1px solid var(--rule-light)',
          borderRadius: 2,
          overflow: 'hidden',
          marginBottom: 8,
        }}
      >
        <svg
          viewBox={`0 0 ${MAP_W} ${MAP_H}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          onMouseLeave={() => setHoverPlace(null)}
        >
          <defs>
            <clipPath id="oceanus-map-clip">
              <rect x={0} y={0} width={MAP_W} height={MAP_H} />
            </clipPath>
          </defs>

          <g clipPath="url(#oceanus-map-clip)">
            {/* Subtle Nautical Graticule */}
            {[0.25, 0.5, 0.75].map((p) => (
              <g key={p}>
                <line
                  x1={MAP_W * p}
                  y1={0}
                  x2={MAP_W * p}
                  y2={MAP_H}
                  stroke="#d5cebd"
                  strokeWidth={0.7}
                  strokeDasharray="2 3"
                />
                <line
                  x1={0}
                  y1={MAP_H * p}
                  x2={MAP_W}
                  y2={MAP_H * p}
                  stroke="#d5cebd"
                  strokeWidth={0.7}
                  strokeDasharray="2 3"
                />
              </g>
            ))}

            {/* Marine Preserves, Fishing Grounds & Main Islands */}
            {regionPolygons.map((f) => {
              const isIsland = f.kind === 'Island';
              const isFish = f.kind === 'Fishing Ground';
              const isPreserve = f.kind === 'Ecological Preserve';

              const inFrame =
                !Number.isNaN(f.centroid[0]) &&
                f.centroid[0] > 18 &&
                f.centroid[0] < MAP_W - 18 &&
                f.centroid[1] > 14 &&
                f.centroid[1] < MAP_H - 20;

              return (
                <g key={f.idx}>
                  <path
                    d={f.d}
                    fill={
                      isIsland
                        ? '#f9f6ee'
                        : isFish
                        ? '#cadde0'
                        : isPreserve
                        ? '#ead6ce'
                        : '#e2dccd'
                    }
                    fillOpacity={isIsland ? 0.97 : 0.48}
                    stroke={
                      isIsland
                        ? '#635d52'
                        : isFish
                        ? '#1b5e6b'
                        : isPreserve
                        ? '#c4492d'
                        : '#9e978b'
                    }
                    strokeWidth={isIsland ? 1.25 : 0.9}
                    strokeDasharray={isIsland ? undefined : isFish ? '5 3' : '2 2'}
                  />
                  {inFrame && (
                    <text
                      x={f.centroid[0]}
                      y={f.centroid[1]}
                      textAnchor="middle"
                      fontSize={isIsland ? '11' : '8.8'}
                      fontFamily="var(--font-serif)"
                      fontStyle={isIsland ? 'normal' : 'italic'}
                      fontWeight={isIsland ? 700 : 500}
                      fill={isIsland ? '#4e483f' : isFish ? '#1b5e6b' : '#9c3e28'}
                      opacity={isIsland ? 0.55 : 0.8}
                      style={{ pointerEvents: 'none' }}
                    >
                      {f.name}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Curved Trip Trajectory Arcs */}
            <g>
              {mapOverlay.routes.map((seg, idx) => {
                const isGhost = seg.cur === 0 && seg.full > 0;
                if (isGhost && (!showBlindspot || activeSource === 'journalist')) return null;
                if (seg.cur === 0 && !isGhost) return null;

                const mx = (seg.p1[0] + seg.p2[0]) / 2;
                const my = (seg.p1[1] + seg.p2[1]) / 2 - 12;
                const d = `M ${seg.p1[0]} ${seg.p1[1]} Q ${mx} ${my} ${seg.p2[0]} ${seg.p2[1]}`;

                return (
                  <path
                    key={idx}
                    d={d}
                    fill="none"
                    stroke={isGhost ? '#8f2424' : '#181715'}
                    strokeWidth={Math.min(3.5, 0.8 + Math.sqrt(seg.cur || seg.full) * 0.46)}
                    strokeOpacity={isGhost ? 0.28 : selectedMember ? 0.52 : 0.25}
                    strokeDasharray={isGhost ? '3 3' : undefined}
                    style={{ pointerEvents: 'none' }}
                  />
                );
              })}
            </g>

            {/* Stop Markers */}
            <g>
              {mapOverlay.placeDots.map((dot) => {
                const isGhost = dot.cur === 0 && dot.full > 0;
                if (isGhost && (!showBlindspot || activeSource === 'journalist')) return null;
                if (dot.cur === 0 && !isGhost) return null;

                const r = Math.min(
                  10.5,
                  2.8 + Math.sqrt(isGhost ? dot.full : dot.cur) * 0.92
                );
                const color = ZONE_COLORS[dot.place.zone] || ZONE_COLORS.unknown;

                return (
                  <motion.circle
                    key={dot.place.id}
                    cx={dot.x}
                    cy={dot.y}
                    initial={false}
                    animate={{ r }}
                    transition={{ type: 'spring', stiffness: 220, damping: 24 }}
                    fill={isGhost ? '#fbf1ef' : color}
                    fillOpacity={isGhost ? 0.72 : 0.9}
                    stroke={isGhost ? '#8f2424' : '#fbf9f4'}
                    strokeWidth={dot.place.isNamedLandmark ? 1.5 : 0.95}
                    strokeDasharray={isGhost ? '2 2' : undefined}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() =>
                      setHoverPlace({
                        place: dot.place,
                        curVisits: dot.cur,
                        fullVisits: dot.full,
                        x: dot.x,
                        y: dot.y,
                      })
                    }
                  />
                );
              })}
            </g>

            {/* Crisp Town Name Callouts */}
            <g style={{ pointerEvents: 'none' }}>
              {cityLabels.map((c) => {
                const alignLeft = c.name === 'Port Grove' || c.name === 'Himark';
                return (
                  <g key={c.name} transform={`translate(${c.x}, ${c.y})`}>
                    <rect
                      x={-2}
                      y={-2}
                      width={4}
                      height={4}
                      fill="#181715"
                    />
                    <text
                      x={alignLeft ? -6 : 6}
                      y={3}
                      textAnchor={alignLeft ? 'end' : 'start'}
                      fontSize="9.5"
                      fontWeight={700}
                      fill="#181715"
                      stroke="#f9f6ee"
                      strokeWidth={2.6}
                      paintOrder="stroke"
                    >
                      {c.name}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>

          <rect
            x={8}
            y={MAP_H - 20}
            width={344}
            height={15}
            rx={2}
            fill="rgba(251,249,244,0.86)"
          />
          <text x={13} y={MAP_H - 9} fontSize="9.2" fill="#4e483f" fontFamily="var(--font-mono)">
            SUNA & THALASSA ISLANDS · 青虚线=商业渔场 / 红点线=生态保护区
          </text>
        </svg>

        {hoverPlace && (
          <div
            style={{
              position: 'absolute',
              left: Math.min(hoverPlace.x + 12, MAP_W - 250),
              top: Math.max(8, hoverPlace.y - 48),
              background: 'var(--ink-primary)',
              color: 'var(--bg-sheet)',
              padding: '6px 10px',
              borderRadius: 2,
              fontSize: '11px',
              pointerEvents: 'none',
              boxShadow: '2px 2px 0 rgba(24,23,21,0.2)',
              zIndex: 15,
            }}
          >
            <div style={{ fontWeight: 700 }}>
              {hoverPlace.place.label}（{hoverPlace.place.zoneZh}）
            </div>
            <div style={{ color: '#e0d9cc' }}>
              当前卷宗停靠 {hoverPlace.curVisits} 次 / 记者完整卷 {hoverPlace.fullVisits} 次
              {hoverPlace.curVisits === 0 && hoverPlace.fullVisits > 0 && '（被当前卷宗删去）'}
            </div>
          </div>
        )}
      </div>

      {/* Brushable 6-Member Trip Timeline */}
      <div
        style={{
          background: '#f8f5ec',
          border: '1px solid var(--rule-light)',
          borderRadius: 2,
          padding: '5px 8px 3px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            fontSize: '10.8px',
            color: 'var(--ink-muted)',
            padding: '0 2px 3px',
          }}
        >
          <span>横向拖拽框选日期区间，地图轨迹同步过滤</span>
          {colorByYearBatch ? (
            <span>
              <strong style={{ color: '#b8831d' }}>● 0040 年份批次</strong>（旅游卷18趟全在此批） ·{' '}
              <strong style={{ color: '#1b5e6b' }}>● 2040 年份批次</strong>
            </span>
          ) : (
            <span>实心点=已收录行程 · 红虚圈=当前卷宗漏收</span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${TL_W} ${TL_H}`}
          style={{ width: '100%', height: 'auto', display: 'block', userSelect: 'none' }}
        >
          {['2040-04-01', '2040-05-01', '2040-06-01', '2040-07-01', '2040-08-01'].map(
            (dt, i) => {
              const x = xScale(new Date(`${dt}T00:00:00`));
              return (
                <g key={dt}>
                  <line
                    x1={x}
                    y1={TL_TOP - 4}
                    x2={x}
                    y2={TL_H - TL_BOTTOM}
                    stroke="#ded7c7"
                    strokeWidth={1}
                  />
                  <text
                    x={x + 4}
                    y={TL_H - 9}
                    fontSize="10"
                    fill="#767065"
                    fontFamily="var(--font-mono)"
                  >
                    {i + 4}月
                  </text>
                </g>
              );
            }
          )}

          {bundle.members.map((m, idx) => {
            const rowStep = (TL_H - TL_TOP - TL_BOTTOM) / bundle.members.length;
            const cy = TL_TOP + rowStep * idx + rowStep / 2;
            const isSel = selectedMember === m.id;
            const mTrips = bundle.trips.filter((t) => t.personId === m.id);

            return (
              <g
                key={m.id}
                opacity={selectedMember && !isSel ? 0.35 : 1}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectMember(isSel ? null : m.id)}
              >
                <line
                  x1={TL_LEFT}
                  y1={cy}
                  x2={TL_W - TL_RIGHT}
                  y2={cy}
                  stroke={isSel ? '#181715' : '#e5decfe0'}
                  strokeWidth={isSel ? 1.2 : 0.8}
                />
                <text
                  x={TL_LEFT - 8}
                  y={cy + 3.5}
                  textAnchor="end"
                  fontSize="10.5"
                  fontWeight={isSel ? 700 : 500}
                  fill="#181715"
                >
                  {m.shortZh}
                </text>

                {mTrips.map((tr) => {
                  const x = xScale(new Date(`${tr.normDate}T12:00:00`));
                  const inCur = tr.inSources[activeSource];
                  if (!inCur && (!showBlindspot || activeSource === 'journalist')) return null;

                  const inWindow =
                    !dateRange || (tr.normDate >= dateRange[0] && tr.normDate <= dateRange[1]);

                  let fill = '#181715';
                  if (!inCur) {
                    fill = 'transparent';
                  } else if (colorByYearBatch) {
                    fill = tr.yearPrefix === '0040' ? '#b8831d' : '#1b5e6b';
                  } else if (tr.zonesVisited.includes('tourism')) {
                    fill = '#c4492d';
                  } else if (tr.zonesVisited.includes('industrial')) {
                    fill = '#1b5e6b';
                  }

                  return (
                    <circle
                      key={tr.id}
                      cx={x}
                      cy={cy}
                      r={inCur ? 3.1 : 2.7}
                      fill={fill}
                      fillOpacity={inWindow ? (inCur ? 0.85 : 0.2) : 0.15}
                      stroke={!inCur ? '#8f2424' : '#fbf9f4'}
                      strokeWidth={!inCur ? 1 : 0.5}
                      strokeDasharray={!inCur ? '1.5 1.5' : undefined}
                    />
                  );
                })}
              </g>
            );
          })}

          <g ref={brushSvgRef} className="timeline-brush" />
        </svg>
      </div>
    </section>
  );
}
