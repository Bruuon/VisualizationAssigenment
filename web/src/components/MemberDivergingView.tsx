import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { EyeOff, CheckCircle2 } from 'lucide-react';
import type { MC2Bundle, SourceKey } from '../types';
import { AnimatedNumber } from './AnimatedNumber';

interface MemberDivergingViewProps {
  bundle: MC2Bundle;
  activeSource: SourceKey;
  showBlindspot: boolean;
  selectedMember: string | null;
  selectedTopic: string | null;
  excludedTopics: Set<string>;
  onSelectMember: (memberId: string | null) => void;
}

type MetricMode = 'count' | 'stance';

export function MemberDivergingView({
  bundle,
  activeSource,
  showBlindspot,
  selectedMember,
  selectedTopic,
  excludedTopics,
  onSelectMember,
}: MemberDivergingViewProps) {
  const [metricMode, setMetricMode] = useState<MetricMode>('stance');

  const rows = useMemo(() => {
    const personParts = bundle.participations.filter(
      (p) =>
        p.actorType === 'person' &&
        !excludedTopics.has(p.topicId) &&
        (!selectedTopic || p.topicId === selectedTopic)
    );

    return bundle.members.map((m) => {
      const mAll = personParts.filter((p) => p.actorId === m.id);
      const mActive = mAll.filter((p) => p.inSources[activeSource]);

      const calcSide = (list: typeof personParts) => {
        let fishSupport = 0;
        let fishOppose = 0;
        let fishScore = 0;
        let tourSupport = 0;
        let tourOppose = 0;
        let tourScore = 0;
        let ceremonial = 0;
        let unrecorded = 0;

        for (const r of list) {
          if (r.topicCategory === 'ceremonial') {
            ceremonial += 1;
          }
          if (r.sentiment === null) {
            unrecorded += 1;
            continue;
          }
          const isTour = r.topicCategory === 'tourism' || r.industries.includes('tourism');
          const isFish =
            r.topicCategory === 'fishing' ||
            r.industries.includes('small vessel') ||
            r.industries.includes('large vessel');

          if (isFish) {
            if (r.sentiment > 0) {
              fishSupport += 1;
              fishScore += r.sentiment;
            } else if (r.sentiment < 0) {
              fishOppose += 1;
              fishScore += r.sentiment; // subtracts
            }
          }
          if (isTour) {
            if (r.sentiment > 0) {
              tourSupport += 1;
              tourScore += r.sentiment;
            } else if (r.sentiment < 0) {
              tourOppose += 1;
              tourScore += r.sentiment;
            }
          }
        }
        return {
          total: list.length,
          fishSupport,
          fishOppose,
          fishPosScore: list.reduce((acc, r) => {
            const isFish =
              r.topicCategory === 'fishing' ||
              r.industries.includes('small vessel') ||
              r.industries.includes('large vessel');
            return acc + (isFish && r.sentiment && r.sentiment > 0 ? r.sentiment : 0);
          }, 0),
          tourSupport,
          tourOppose,
          tourPosScore: list.reduce((acc, r) => {
            const isTour = r.topicCategory === 'tourism' || r.industries.includes('tourism');
            return acc + (isTour && r.sentiment && r.sentiment > 0 ? r.sentiment : 0);
          }, 0),
          fishNet: Number(fishScore.toFixed(2)),
          tourNet: Number(tourScore.toFixed(2)),
          ceremonial,
          unrecorded,
        };
      };

      // Deduplicated discussion counts per source (official verification benchmark)
      const discBySource: Record<SourceKey, number> = {
        filah: new Set(
          mAll.filter((p) => p.kind === 'discussion' && p.inSources.filah).map((p) => p.itemId)
        ).size,
        trout: new Set(
          mAll.filter((p) => p.kind === 'discussion' && p.inSources.trout).map((p) => p.itemId)
        ).size,
        journalist: new Set(
          mAll.filter((p) => p.kind === 'discussion' && p.inSources.journalist).map((p) => p.itemId)
        ).size,
      };

      const tripsInSource = bundle.trips.filter(
        (tr) => tr.personId === m.id && tr.inSources[activeSource]
      ).length;
      const tripsFull = bundle.trips.filter((tr) => tr.personId === m.id).length;

      return {
        member: m,
        cur: calcSide(mActive),
        full: calcSide(mAll),
        discBySource,
        tripsInSource,
        tripsFull,
      };
    });
  }, [bundle, activeSource, selectedTopic, excludedTopics]);

  const maxSpan = useMemo(() => {
    let mx = 10;
    for (const r of rows) {
      if (metricMode === 'stance') {
        mx = Math.max(mx, r.full.fishPosScore, r.full.tourPosScore, Math.abs(r.full.fishNet), Math.abs(r.full.tourNet));
      } else {
        mx = Math.max(mx, r.full.fishSupport + r.full.fishOppose, r.full.tourSupport + r.full.tourOppose);
      }
    }
    return Math.max(mx, 1);
  }, [rows, metricMode]);

  return (
    <section className="panel-sheet">
      <div className="panel-header">
        <div>
          <div className="panel-index">VIEW 01 · 三源覆盖度与委员立场对称比对</div>
          <h2 className="panel-title">六位委员向哪边倾斜？谁被悄悄抹去了？</h2>
          <p className="panel-desc">
            中轴向左代表支持渔业基建，向右代表支持旅游开发；右侧单独拆出“立碑改名仪式事务”与“未登记态度”。点击任一委员可联动全页。
          </p>
        </div>

        <div className="segmented-group" style={{ flexShrink: 0 }}>
          {(['stance', 'count'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setMetricMode(mode)}
              className={`seg-btn ${metricMode === mode ? 'active' : ''}`}
              style={{ padding: '4px 9px', fontSize: '11.5px' }}
            >
              {metricMode === mode && (
                <motion.span
                  layoutId="v1-metric-pill"
                  className="seg-pill-bg"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              {mode === 'stance' ? '按支持分值累加' : '按发言条数统计'}
            </button>
          ))}
        </div>
      </div>

      {/* Top Legend */}
      <div
        className="legend-row"
        style={{
          justifyContent: 'space-between',
          marginBottom: 10,
          padding: '6px 10px',
          background: 'var(--bg-well)',
          borderRadius: 2,
        }}
      >
        <div className="legend-row">
          <span className="legend-item">
            <span className="swatch" style={{ background: 'var(--fishing)' }} />
            ← 支持渔业与船只
          </span>
          <span className="legend-item">
            <span className="swatch" style={{ background: 'var(--tourism)' }} />
            支持旅游与文旅 →
          </span>
          <span className="legend-item">
            <span
              className="swatch"
              style={{
                background: 'transparent',
                border: '1.5px solid var(--oppose)',
              }}
            />
            投反对票扣减
          </span>
        </div>
        <div className="legend-row">
          <span className="legend-item">
            <span className="swatch" style={{ background: 'var(--ceremonial)' }} />
            立碑改名虚务
          </span>
          {activeSource !== 'journalist' && showBlindspot && (
            <span className="legend-item" style={{ color: 'var(--blindspot)', fontWeight: 600 }}>
              <span
                className="swatch"
                style={{
                  background:
                    'repeating-linear-gradient(45deg, rgba(143,36,36,0.28) 0 2px, transparent 2px 5px)',
                  border: '1px dashed var(--blindspot)',
                }}
              />
              被当前卷宗隐瞒的记录
            </span>
          )}
        </div>
      </div>

      {/* 6 Members Rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map(({ member, cur, full, discBySource, tripsInSource, tripsFull }) => {
          const isSelected = selectedMember === member.id;
          const isDimmed = selectedMember !== null && !isSelected;
          const isCompletelyOmitted = cur.total === 0 && full.total > 0;

          const curFishVal = metricMode === 'stance' ? cur.fishPosScore : cur.fishSupport;
          const fullFishVal = metricMode === 'stance' ? full.fishPosScore : full.fishSupport;
          const curTourVal = metricMode === 'stance' ? cur.tourPosScore : cur.tourSupport;
          const fullTourVal = metricMode === 'stance' ? full.tourPosScore : full.tourSupport;

          const fishPct = Math.min(100, (curFishVal / maxSpan) * 100);
          const fishGhostPct = Math.min(100, (fullFishVal / maxSpan) * 100);
          const tourPct = Math.min(100, (curTourVal / maxSpan) * 100);
          const tourGhostPct = Math.min(100, (fullTourVal / maxSpan) * 100);

          const netDiff = Number((cur.tourNet - cur.fishNet).toFixed(2));

          return (
            <motion.div
              key={member.id}
              layout
              onClick={() => onSelectMember(isSelected ? null : member.id)}
              whileHover={{ x: 2 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              style={{
                border: isSelected
                  ? '1.5px solid var(--rule-heavy)'
                  : '1px solid var(--rule-light)',
                background: isSelected
                  ? '#fffdf8'
                  : isCompletelyOmitted
                  ? '#faf5ef'
                  : '#fdfcf9',
                boxShadow: isSelected ? '3px 3px 0 var(--rule-heavy)' : 'none',
                padding: '9px 11px',
                borderRadius: 2,
                cursor: 'pointer',
                opacity: isDimmed ? 0.48 : 1,
                transition: 'opacity 0.2s ease, background 0.2s ease',
              }}
            >
              {/* Top line: Member Name + Role + Source Discussion Deduplicated Counts */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontWeight: 700,
                      fontSize: '14px',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    {member.shortZh}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      padding: '1px 6px',
                      background: 'var(--bg-well)',
                      color: 'var(--ink-secondary)',
                      borderRadius: 2,
                    }}
                  >
                    {member.roleZh}
                  </span>
                  {isCompletelyOmitted && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: '11px',
                        color: 'var(--blindspot)',
                        background: 'var(--blindspot-bg)',
                        border: '1px dashed var(--blindspot)',
                        padding: '0 6px',
                        borderRadius: 2,
                        fontWeight: 600,
                      }}
                    >
                      <EyeOff size={11} />
                      当前卷宗会议记录为 0（记者查出 {full.total} 条）
                    </span>
                  )}
                  {isSelected && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: '11px',
                        color: 'var(--ink-primary)',
                        fontWeight: 600,
                      }}
                    >
                      <CheckCircle2 size={12} />
                      已锁定联动
                    </span>
                  )}
                </div>

                {/* Tri-source deduplicated discussion pill */}
                <div
                  className="tabular-nums"
                  title="按讨论编号去重后的参与场数：渔业卷 / 旅游卷 / 记者完整卷"
                  style={{
                    fontSize: '11px',
                    color: 'var(--ink-muted)',
                    flexShrink: 0,
                  }}
                >
                  讨论去重：
                  <span
                    style={{
                      fontWeight: activeSource === 'filah' ? 700 : 400,
                      color: activeSource === 'filah' ? 'var(--fishing)' : undefined,
                    }}
                  >
                    渔 {discBySource.filah}
                  </span>
                  {' / '}
                  <span
                    style={{
                      fontWeight: activeSource === 'trout' ? 700 : 400,
                      color: activeSource === 'trout' ? 'var(--tourism)' : undefined,
                    }}
                  >
                    旅 {discBySource.trout}
                  </span>
                  {' / '}
                  <span
                    style={{
                      fontWeight: activeSource === 'journalist' ? 700 : 600,
                      color: 'var(--ink-primary)',
                    }}
                  >
                    记 {discBySource.journalist}
                  </span>
                </div>
              </div>

              {/* Middle line: Diverging Butterfly Bar + Ceremonial/Meta Pills */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 148px',
                  gap: 10,
                  alignItems: 'center',
                }}
              >
                {/* Diverging Butterfly Track */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 2px 1fr',
                    alignItems: 'center',
                    height: 22,
                    background: '#f2ede2',
                    borderRadius: 2,
                    padding: '0 4px',
                    position: 'relative',
                  }}
                >
                  {/* Left half: Fishing */}
                  <div
                    style={{
                      position: 'relative',
                      height: 14,
                      display: 'flex',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                    }}
                  >
                    {activeSource !== 'journalist' && showBlindspot && fishGhostPct > fishPct && (
                      <motion.div
                        initial={false}
                        animate={{ width: `${fishGhostPct}%` }}
                        transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                        style={{
                          position: 'absolute',
                          right: 0,
                          height: 14,
                          background:
                            'repeating-linear-gradient(45deg, rgba(27,94,107,0.25) 0 2px, transparent 2px 5px)',
                          border: '1px dashed var(--blindspot)',
                          borderRight: 'none',
                          borderRadius: '2px 0 0 2px',
                        }}
                      />
                    )}
                    <motion.div
                      initial={false}
                      animate={{ width: `${fishPct}%` }}
                      transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                      style={{
                        height: 14,
                        background: 'var(--fishing)',
                        borderRadius: '2px 0 0 2px',
                        position: 'relative',
                      }}
                    />
                    {cur.fishOppose > 0 && (
                      <span
                        className="tabular-nums"
                        title={`对渔业相关议案投出 ${cur.fishOppose} 次反对票`}
                        style={{
                          position: 'absolute',
                          left: 4,
                          fontSize: '10px',
                          color: 'var(--oppose)',
                          fontWeight: 600,
                        }}
                      >
                        反渔×{cur.fishOppose}
                      </span>
                    )}
                  </div>

                  {/* Center Zero Axis */}
                  <div
                    style={{
                      width: 2,
                      height: 22,
                      background: 'var(--rule-heavy)',
                    }}
                  />

                  {/* Right half: Tourism */}
                  <div
                    style={{
                      position: 'relative',
                      height: 14,
                      display: 'flex',
                      justifyContent: 'flex-start',
                      alignItems: 'center',
                    }}
                  >
                    {activeSource !== 'journalist' && showBlindspot && tourGhostPct > tourPct && (
                      <motion.div
                        initial={false}
                        animate={{ width: `${tourGhostPct}%` }}
                        transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                        style={{
                          position: 'absolute',
                          left: 0,
                          height: 14,
                          background:
                            'repeating-linear-gradient(45deg, rgba(196,73,45,0.25) 0 2px, transparent 2px 5px)',
                          border: '1px dashed var(--blindspot)',
                          borderLeft: 'none',
                          borderRadius: '0 2px 2px 0',
                        }}
                      />
                    )}
                    <motion.div
                      initial={false}
                      animate={{ width: `${tourPct}%` }}
                      transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                      style={{
                        height: 14,
                        background: 'var(--tourism)',
                        borderRadius: '0 2px 2px 0',
                      }}
                    />
                    {cur.tourOppose > 0 && (
                      <span
                        className="tabular-nums"
                        title={`对旅游相关议案投出 ${cur.tourOppose} 次反对票`}
                        style={{
                          position: 'absolute',
                          right: 4,
                          fontSize: '10px',
                          color: 'var(--oppose)',
                          fontWeight: 600,
                        }}
                      >
                        反旅×{cur.tourOppose}
                      </span>
                    )}
                  </div>
                </div>

                {/* Right stats: Net inclination + Ceremonial + Trips */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '11px',
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 600,
                      color:
                        cur.total === 0
                          ? 'var(--ink-faint)'
                          : netDiff > 1
                          ? 'var(--tourism)'
                          : netDiff < -1
                          ? 'var(--fishing)'
                          : 'var(--ink-secondary)',
                    }}
                  >
                    {cur.total === 0 ? (
                      '无记录'
                    ) : (
                      <>
                        {netDiff > 1 ? '偏旅 ' : netDiff < -1 ? '偏渔 ' : '均衡 '}
                        <AnimatedNumber
                          value={Math.abs(netDiff)}
                          decimals={1}
                        />
                      </>
                    )}
                  </span>

                  <span
                    className="tabular-nums"
                    title={`立碑改名仪式事务 ${cur.ceremonial} 条（完整卷 ${full.ceremonial} 条）；公务出行 ${tripsInSource}/${tripsFull} 趟`}
                    style={{
                      color:
                        cur.ceremonial >= 10
                          ? 'var(--ceremonial)'
                          : 'var(--ink-muted)',
                      fontWeight: cur.ceremonial >= 10 ? 700 : 400,
                    }}
                  >
                    仪式{cur.ceremonial} · 行{tripsInSource}
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
