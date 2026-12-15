import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw, Search, SlidersHorizontal, FileText } from 'lucide-react';
import type { MC2Bundle, SourceKey, TopicCategory } from '../types';
import { AnimatedNumber } from './AnimatedNumber';

interface SensitivityAndEvidencePanelProps {
  bundle: MC2Bundle;
  activeSource: SourceKey;
  selectedMember: string | null;
  selectedTopic: string | null;
  excludedTopics: Set<string>;
  activeTab: 'sensitivity' | 'evidence';
  onChangeTab: (tab: 'sensitivity' | 'evidence') => void;
  onToggleExcludeTopic: (topicId: string) => void;
  onResetExcludedTopics: () => void;
  onSelectTopic: (topicId: string | null) => void;
}

const CAT_BADGE_COLOR: Record<TopicCategory, { bg: string; text: string; shortLabel: string }> = {
  tourism: { bg: 'var(--tourism-soft)', text: 'var(--tourism)', shortLabel: '旅游基建' },
  dual: { bg: 'var(--dual-soft)', text: 'var(--dual)', shortLabel: '渔旅双赢' },
  fishing: { bg: 'var(--fishing-soft)', text: 'var(--fishing)', shortLabel: '渔业船只' },
  ceremonial: { bg: 'var(--ceremonial-soft)', text: 'var(--ceremonial)', shortLabel: '立碑改名' },
};

export function SensitivityAndEvidencePanel({
  bundle,
  activeSource,
  selectedMember,
  selectedTopic,
  excludedTopics,
  activeTab,
  onChangeTab,
  onToggleExcludeTopic,
  onResetExcludedTopics,
  onSelectTopic,
}: SensitivityAndEvidencePanelProps) {
  const [recordFilter, setRecordFilter] = useState<'all' | 'missing' | 'oppose' | 'unrecorded'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Live recalculated bias score given currently excludedTopics
  const liveBias = useMemo(() => {
    const personParts = bundle.participations.filter(
      (p) => p.actorType === 'person' && !excludedTopics.has(p.topicId)
    );
    let tourNet = 0;
    let fishNet = 0;
    for (const p of personParts) {
      if (p.sentiment === null) continue;
      const isT = p.topicCategory === 'tourism' || p.industries.includes('tourism');
      const isF =
        p.topicCategory === 'fishing' ||
        p.industries.includes('small vessel') ||
        p.industries.includes('large vessel');
      if (isT) tourNet += p.sentiment;
      if (isF) fishNet += p.sentiment;
    }
    const netGap = Number((tourNet - fishNet).toFixed(2));
    return {
      activeRecords: personParts.length,
      tourNet: Number(tourNet.toFixed(2)),
      fishNet: Number(fishNet.toFixed(2)),
      netGap,
      baselineGap: bundle.sensitivity.baseline.netGap,
      deltaFromBaseline: Number((netGap - bundle.sensitivity.baseline.netGap).toFixed(2)),
    };
  }, [bundle, excludedTopics]);

  // Filtered raw evidence records for Tab B
  const evidenceInfo = useMemo(() => {
    const base = bundle.participations.filter((p) => {
      if (selectedMember && p.actorId !== selectedMember) return false;
      if (selectedTopic && p.topicId !== selectedTopic) return false;
      return true;
    });

    // Exact deduplicated discussion counts across the 3 sources for current selection
    const personDisc = base.filter((p) => p.actorType === 'person' && p.kind === 'discussion');
    const dedupDisc = {
      filah: new Set(personDisc.filter((p) => p.inSources.filah).map((p) => p.itemId)).size,
      trout: new Set(personDisc.filter((p) => p.inSources.trout).map((p) => p.itemId)).size,
      journalist: new Set(personDisc.filter((p) => p.inSources.journalist).map((p) => p.itemId)).size,
    };

    const filtered = base.filter((p) => {
      if (recordFilter === 'missing' && p.inSources.filah && p.inSources.trout) return false;
      if (recordFilter === 'oppose' && p.stance !== 'oppose') return false;
      if (recordFilter === 'unrecorded' && p.stance !== 'unrecorded') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${p.actorId} ${p.topicNameZh} ${p.itemId} ${p.reasonZh} ${p.reasonEn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return { dedupDisc, totalMatched: filtered.length, records: filtered };
  }, [bundle.participations, selectedMember, selectedTopic, recordFilter, searchQuery]);

  return (
    <section className="panel-sheet">
      <div className="panel-header">
        <div>
          <div className="panel-index">VIEW 04 · 排除单一议题检验与原始卷宗并排对质</div>
          <h2 className="panel-title">
            {activeTab === 'sensitivity'
              ? '自拟第 4 问：去掉任意议题后，委员会倾向会反转吗？'
              : '三方原始会议记录并排核查台（可溯源至记录编号）'}
          </h2>
          <p className="panel-desc">
            {activeTab === 'sensitivity'
              ? '点击下方任一议题将其暂时剔除，实时重算委员会“旅游净支持 − 渔业净支持”差值，检验结论是否被单一热门议题带偏。'
              : '逐条对比渔业卷、旅游卷与记者完整卷是否收录同一条发言，区分“资料未收录”与“实际未参加”。'}
          </p>
        </div>

        <div className="segmented-group" style={{ flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => onChangeTab('sensitivity')}
            className={`seg-btn ${activeTab === 'sensitivity' ? 'active' : ''}`}
            style={{ padding: '4px 9px', fontSize: '11.5px' }}
          >
            {activeTab === 'sensitivity' && (
              <motion.span
                layoutId="v4-tab-pill"
                className="seg-pill-bg"
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              />
            )}
            <SlidersHorizontal size={12} />
            排除议题实验
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('evidence')}
            className={`seg-btn ${activeTab === 'evidence' ? 'active' : ''}`}
            style={{ padding: '4px 9px', fontSize: '11.5px' }}
          >
            {activeTab === 'evidence' && (
              <motion.span
                layoutId="v4-tab-pill"
                className="seg-pill-bg"
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              />
            )}
            <FileText size={12} />
            原始记录对质（{evidenceInfo.totalMatched}）
          </button>
        </div>
      </div>

      {activeTab === 'sensitivity' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
          {/* Live Balance Meter */}
          <div
            style={{
              background: 'var(--bg-well)',
              border: '1px solid var(--rule-medium)',
              padding: '9px 12px',
              borderRadius: 2,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 6,
              }}
            >
              <div style={{ fontSize: '12px' }}>
                <strong>记者完整卷整体净倾向差</strong>（旅游支持总分 − 渔业支持总分）：基准{' '}
                <span className="tabular-nums" style={{ fontWeight: 700 }}>
                  +18.45
                </span>{' '}
                → 当前{' '}
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: '14px',
                    color:
                      liveBias.netGap > 0
                        ? 'var(--tourism)'
                        : liveBias.netGap < 0
                        ? 'var(--fishing)'
                        : 'var(--ink-primary)',
                  }}
                >
                  <AnimatedNumber value={liveBias.netGap} decimals={2} showSign />
                  {liveBias.netGap > 0 ? '（仍偏旅游）' : liveBias.netGap < 0 ? '（反转为偏渔业！）' : '（完全持平）'}
                </span>
                {excludedTopics.size > 0 && (
                  <span className="tabular-nums" style={{ marginLeft: 6, color: 'var(--ink-muted)' }}>
                    （已剔除 {excludedTopics.size} 项，偏移{' '}
                    {liveBias.deltaFromBaseline > 0 ? `+${liveBias.deltaFromBaseline}` : liveBias.deltaFromBaseline}）
                  </span>
                )}
              </div>

              {excludedTopics.size > 0 && (
                <button
                  type="button"
                  onClick={onResetExcludedTopics}
                  className="toggle-chip"
                  style={{ padding: '2px 8px', fontSize: '11px' }}
                >
                  <RotateCcw size={11} />
                  恢复全部 15 项议题
                </button>
              )}
            </div>

            {/* Visual Balance Gauge (-30 Fishing ... 0 ... +30 Tourism) */}
            <div
              style={{
                position: 'relative',
                height: 16,
                background: '#faf8f2',
                border: '1px solid var(--rule-medium)',
                borderRadius: 2,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: 0,
                  bottom: 0,
                  width: 1.5,
                  background: 'var(--rule-heavy)',
                }}
              />
              {/* Baseline marker at +18.45 / 30 */}
              <div
                title="未剔除任何议题时的基准位置 (+18.45)"
                style={{
                  position: 'absolute',
                  left: `${50 + (18.45 / 32) * 50}%`,
                  top: 1,
                  bottom: 1,
                  width: 2,
                  borderLeft: '2px dotted var(--ink-muted)',
                }}
              />
              {/* Animated Live Needle */}
              <motion.div
                initial={false}
                animate={{
                  left: `${Math.max(4, Math.min(96, 50 + (liveBias.netGap / 32) * 50))}%`,
                }}
                transition={{ type: 'spring', stiffness: 200, damping: 24 }}
                style={{
                  position: 'absolute',
                  top: -2,
                  bottom: -2,
                  width: 8,
                  marginLeft: -4,
                  background: liveBias.netGap >= 0 ? 'var(--tourism)' : 'var(--fishing)',
                  border: '1.5px solid var(--bg-sheet)',
                  borderRadius: 2,
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  left: 6,
                  top: 1,
                  fontSize: '10px',
                  color: 'var(--fishing)',
                  fontWeight: 600,
                }}
              >
                ← 整体偏向渔业
              </span>
              <span
                style={{
                  position: 'absolute',
                  right: 6,
                  top: 1,
                  fontSize: '10px',
                  color: 'var(--tourism)',
                  fontWeight: 600,
                }}
              >
                整体偏向旅游 →
              </span>
            </div>
          </div>

          {/* Tornado Table of All 15 Topics */}
          <div style={{ paddingRight: 2 }}>
            {bundle.sensitivity.leaveOneOut.map((row) => {
              const isExcluded = excludedTopics.has(row.topicId);
              const badge = CAT_BADGE_COLOR[row.category];
              const maxAbs = 14;
              const shiftPct = Math.min(100, (Math.abs(row.deltaGap) / maxAbs) * 100);

              return (
                <div
                  key={row.topicId}
                  onClick={() => onToggleExcludeTopic(row.topicId)}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '16px 158px 66px 1fr 96px',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderBottom: '1px solid var(--rule-light)',
                    background: isExcluded ? '#f5e8e4' : 'transparent',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isExcluded}
                    onChange={() => {}}
                    title="勾选即可暂时剔除该议题"
                    style={{ cursor: 'pointer', accentColor: '#8f2424' }}
                  />
                  <span
                    style={{
                      fontWeight: isExcluded ? 700 : 500,
                      textDecoration: isExcluded ? 'line-through' : 'none',
                      color: isExcluded ? 'var(--blindspot)' : 'var(--ink-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {row.nameZh}
                  </span>
                  <span
                    style={{
                      fontSize: '10.5px',
                      padding: '1px 5px',
                      borderRadius: 2,
                      background: badge.bg,
                      color: badge.text,
                      textAlign: 'center',
                    }}
                  >
                    {badge.shortLabel}
                  </span>

                  {/* Tornado shift bar */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1px 1fr',
                      alignItems: 'center',
                      height: 12,
                      background: '#f2ede2',
                      borderRadius: 2,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      {row.deltaGap < 0 && (
                        <div
                          style={{
                            width: `${shiftPct}%`,
                            height: 10,
                            background: 'var(--fishing)',
                            borderRadius: '2px 0 0 2px',
                          }}
                        />
                      )}
                    </div>
                    <div style={{ width: 1, height: 12, background: 'var(--rule-heavy)' }} />
                    <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                      {row.deltaGap > 0 && (
                        <div
                          style={{
                            width: `${shiftPct}%`,
                            height: 10,
                            background: 'var(--tourism)',
                            borderRadius: '0 2px 2px 0',
                          }}
                        />
                      )}
                    </div>
                  </div>

                  <span
                    className="tabular-nums"
                    style={{
                      textAlign: 'right',
                      fontSize: '11px',
                      color:
                        row.deltaGap === 0
                          ? 'var(--ink-faint)'
                          : row.deltaGap < 0
                          ? 'var(--fishing)'
                          : 'var(--tourism)',
                      fontWeight: Math.abs(row.deltaGap) >= 6 ? 700 : 500,
                    }}
                  >
                    {row.deltaGap === 0
                      ? `无偏移 (${row.recordCount}条)`
                      : `${row.deltaGap > 0 ? '+' : ''}${row.deltaGap.toFixed(2)} → ${row.afterGap.toFixed(1)}`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
          {/* Deduplicated Verification Strip (answers Tante Titan 0 / 0 / 28 check directly!) */}
          <div
            style={{
              background: 'var(--bg-well)',
              border: '1px solid var(--rule-medium)',
              padding: '7px 11px',
              borderRadius: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              fontSize: '12px',
            }}
          >
            <div>
              <strong>
                {selectedMember ? `${selectedMember} ` : '全员'}
                {selectedTopic
                  ? `在「${bundle.topics.find((t) => t.id === selectedTopic)?.nameZh}」`
                  : ''}
                去重讨论场数核验：
              </strong>
            </div>
            <div className="tabular-nums" style={{ display: 'flex', gap: 12, fontWeight: 700 }}>
              <span style={{ color: 'var(--fishing)' }}>
                渔业卷：{evidenceInfo.dedupDisc.filah} 条
              </span>
              <span style={{ color: 'var(--tourism)' }}>
                旅游卷：{evidenceInfo.dedupDisc.trout} 条
              </span>
              <span style={{ color: 'var(--ink-primary)' }}>
                记者完整卷：{evidenceInfo.dedupDisc.journalist} 条
              </span>
            </div>
          </div>

          {/* Search & Filter Controls */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                background: '#fdfcf9',
                border: '1px solid var(--rule-medium)',
                padding: '3px 8px',
                borderRadius: 2,
                flex: 1,
                minWidth: 160,
              }}
            >
              <Search size={13} color="#767065" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜委员、议题、理由或原始编号..."
                style={{
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontSize: '12px',
                  width: '100%',
                  fontFamily: 'var(--font-sans)',
                }}
              />
            </div>

            {(
              [
                ['all', '全部'],
                ['missing', '某方缺失'],
                ['oppose', '反对票'],
                ['unrecorded', '未记态度'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRecordFilter(k)}
                className="toggle-chip"
                style={{
                  padding: '3px 8px',
                  fontSize: '11.5px',
                  borderColor: recordFilter === k ? 'var(--rule-heavy)' : undefined,
                  background: recordFilter === k ? 'var(--ink-primary)' : undefined,
                  color: recordFilter === k ? 'var(--bg-sheet)' : undefined,
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Scrollable Raw Dossier Cards */}
          <div className="dossier-scroll" style={{ maxHeight: 390, paddingRight: 4 }}>
            {evidenceInfo.records.slice(0, 80).map((rec) => {
              const badge = CAT_BADGE_COLOR[rec.topicCategory] || CAT_BADGE_COLOR.ceremonial;
              return (
                <div key={rec.id} className="evidence-card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                      marginBottom: 5,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '12.5px' }}>{rec.actorId}</strong>
                      <span
                        onClick={() => onSelectTopic(rec.topicId)}
                        style={{
                          fontSize: '11px',
                          padding: '1px 6px',
                          background: badge.bg,
                          color: badge.text,
                          borderRadius: 2,
                          cursor: 'pointer',
                        }}
                      >
                        {rec.topicNameZh}
                      </span>
                      <span style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                        {rec.kindZh} · {rec.meetingId}
                      </span>
                    </div>

                    {/* 3 Source Presence Stamps */}
                    <div style={{ display: 'flex', gap: 4 }}>
                      <span
                        className={`stamp-badge ${
                          rec.inSources.filah ? 'stamp-present' : 'stamp-missing'
                        }`}
                      >
                        渔:{rec.inSources.filah ? '有' : '无'}
                      </span>
                      <span
                        className={`stamp-badge ${
                          rec.inSources.trout ? 'stamp-present' : 'stamp-missing'
                        }`}
                      >
                        旅:{rec.inSources.trout ? '有' : '无'}
                      </span>
                      <span className="stamp-badge stamp-present">记:有</span>
                    </div>
                  </div>

                  {/* Stance & Bilingual Reason */}
                  <div style={{ fontSize: '12px', color: 'var(--ink-primary)', lineHeight: 1.45 }}>
                    <span
                      className="tabular-nums"
                      style={{
                        display: 'inline-block',
                        padding: '0 5px',
                        marginRight: 6,
                        borderRadius: 2,
                        fontSize: '11px',
                        fontWeight: 700,
                        background:
                          rec.stance === 'support'
                            ? '#dceee7'
                            : rec.stance === 'oppose'
                            ? '#f7dfdc'
                            : '#ebe6dc',
                        color:
                          rec.stance === 'support'
                            ? 'var(--support)'
                            : rec.stance === 'oppose'
                            ? 'var(--oppose)'
                            : 'var(--ink-secondary)',
                      }}
                    >
                      {rec.sentiment === null
                        ? '未登记态度 (null)'
                        : rec.sentiment > 0
                        ? `支持 +${rec.sentiment}`
                        : rec.sentiment < 0
                        ? `反对 ${rec.sentiment}`
                        : '中立 0.0'}
                    </span>
                    {rec.reasonZh ? (
                      <span>{rec.reasonZh}</span>
                    ) : (
                      <span style={{ color: 'var(--ink-muted)' }}>
                        （原始会议纪要仅登记该主体到场参与，未记录具体表态理由）
                      </span>
                    )}
                  </div>

                  <div
                    className="tabular-nums"
                    style={{
                      marginTop: 4,
                      fontSize: '10.5px',
                      color: 'var(--ink-muted)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span>记录编号: {rec.itemId}</span>
                    {rec.rawActorId !== rec.actorId && (
                      <span style={{ color: 'var(--blindspot)' }}>
                        已修正拼写: {rec.rawActorId} → {rec.actorId}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {evidenceInfo.records.length === 0 && (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-muted)' }}>
                当前筛选条件下没有匹配的记录。
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
