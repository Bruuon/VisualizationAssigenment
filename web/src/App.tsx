import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Eye,
  RotateCcw,
  ShieldCheck,
  X,
  Compass,
  ArrowRight,
} from 'lucide-react';
import rawBundle from './data/mc2_bundle.json';
import type { MC2Bundle, SourceKey, StoryKey } from './types';
import { AnimatedNumber } from './components/AnimatedNumber';
import { MemberDivergingView } from './components/MemberDivergingView';
import { TripartiteFlowGraph } from './components/TripartiteFlowGraph';
import { OceanusMapTimeline } from './components/OceanusMapTimeline';
import { SensitivityAndEvidencePanel } from './components/SensitivityAndEvidencePanel';

const bundle = rawBundle as unknown as MC2Bundle;

interface StoryPreset {
  key: StoryKey;
  kicker: string;
  heading: string;
  caption: string;
  whatWeDid: string;
  finding: string;
  apply: () => {
    source: SourceKey;
    blindspot: boolean;
    member: string | null;
    topic: string | null;
    excluded: string[];
    tab: 'sensitivity' | 'evidence';
  };
}

const STORY_PRESETS: StoryPreset[] = [
  {
    key: 'free',
    kicker: 'OVERVIEW · 全景总览',
    heading: '调查记者完整卷自由探索',
    caption: '还原全部 6 位委员、15 个议题与 342 趟公务出行的完整记录',
    whatWeDid:
      '汇总渔业协会、旅游业协会与记者补全的三份资料（按唯一编号去重，不叠加计数），从会议发言态度与公务出行两条线交叉核查。',
    finding:
      '委员会并非铁板一块偏袒某一方：亲旅游（Simone、Carol）与亲渔业（Teddy、Ed）各有两员主力针锋相对，主席 Seal 全程温和中立，而开会最多的 Tante Titan 把六成精力花在了立碑改名上。',
    apply: () => ({
      source: 'journalist',
      blindspot: true,
      member: null,
      topic: null,
      excluded: [],
      tab: 'sensitivity',
    }),
  },
  {
    key: 'q1_filah',
    kicker: 'QUESTION 01A · 官方第 1 问（渔业方）',
    heading: '渔业协会怎样裁剪出“偏袒旅游”？',
    caption: '只收亲旅游委员，删光亲渔业委员与政府/工业区行程点',
    whatWeDid:
      '切到渔业协会（FILAH）视角并开启“透视被隐瞒记录”，对比记者完整卷查看哪些委员和停靠点被删减。',
    finding:
      '渔业卷只收录了力挺旅游业的 Simone Kat（45条）与 Carol Limpet（21条）及中立主席 Seal，把支持渔业基建的 Teddy、Ed 和 Tante 三人删成 0 条；连出行记录也删光了政府与工业区停靠点，只留商业与旅游区。',
    apply: () => ({
      source: 'filah',
      blindspot: true,
      member: null,
      topic: null,
      excluded: [],
      tab: 'evidence',
    }),
  },
  {
    key: 'q1_trout',
    kicker: 'QUESTION 01B & 03 · 官方第 1、3 问',
    heading: '旅游协会的指控为何被完整证据推翻？',
    caption: '隐瞒 120 条亲旅游与中立记录，出行仅拿到 0040 批次 18 趟',
    whatWeDid:
      '切到旅游业协会（TROUT）视角，对照记者完整卷检查旅游方指控“委员会偏袒渔业”在补齐证据后是加强还是削弱。',
    finding:
      '旅游卷镜像式地把两位旅游业铁杆支持者 Simone（45条）、Carol（21条）及 Tante（54条）的会议表态全部裁成 0 条，只留下反旅游的财务 Teddy 与偏渔民的 Ed。补齐这 120 条缺失记录后，整体净支持反而偏向旅游（+18.45），旅游方指控被大幅削弱。',
    apply: () => ({
      source: 'trout',
      blindspot: true,
      member: null,
      topic: null,
      excluded: [],
      tab: 'evidence',
    }),
  },
  {
    key: 'q2',
    kicker: 'QUESTION 02 · 官方第 2 问核心线索',
    heading: '隐身第一人 Tante Titan 在忙什么？',
    caption: '双方卷宗均为 0 条，记者卷却有 28 场讨论（63% 在搞立碑改名）',
    whatWeDid:
      '锁定委员 Tante Titan，核对她在三份资料中按讨论编号去重后的参与场数（0 / 0 / 28）以及全部 54 条参与记录的议题分布。',
    finding:
      '她在渔业与旅游两份资料中毫无会议记录，但在完整资料中参与了 28 场讨论、26 项计划（全员第一）。然而其中 34 条（占 63%）全花在公园改名、港区命名、立雕像等 4 项仪式性事务上，其余 20 条温和附和文旅活动。',
    apply: () => ({
      source: 'journalist',
      blindspot: true,
      member: 'Tante Titan',
      topic: null,
      excluded: [],
      tab: 'evidence',
    }),
  },
  {
    key: 'q4',
    kicker: 'QUESTION 04 · 本组自拟问题',
    heading: '逐一排除单个议题后，结论会反转吗？',
    caption: '去掉影响最大的《历史文化徒步游》，净差值缩减 70% 但未反转',
    whatWeDid:
      '在右下角实验台中每次去掉 1 个议题重算委员会净倾向差（旅游净支持 − 渔业净支持），目前已预勾选影响排第 1 的《开发历史文化徒步游》。',
    finding:
      '单一议题影响最大的是《开发历史文化徒步游》（净差值从 +18.45 降至 +5.45，缩减 13.00）与《新建海滨特色集市》（缩减 9.25），但单独剔除任何 1 项都不会让整体倾向反转为偏渔业；同时《商业渔港深水维护》9 条记录全未登记态度，证明“到场次数”不能等同于“支持度”。',
    apply: () => ({
      source: 'journalist',
      blindspot: true,
      member: null,
      topic: null,
      excluded: ['heritage_walking_tour'],
      tab: 'sensitivity',
    }),
  },
];

export function App() {
  const [activeSource, setActiveSource] = useState<SourceKey>('journalist');
  const [showBlindspot, setShowBlindspot] = useState<boolean>(true);
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [excludedTopics, setExcludedTopics] = useState<Set<string>>(new Set());
  const [dateRange, setDateRange] = useState<[string, string] | null>(null);
  const [rightBottomTab, setRightBottomTab] = useState<'sensitivity' | 'evidence'>('sensitivity');
  const [activeStory, setActiveStory] = useState<StoryKey>('free');
  const [showAuditModal, setShowAuditModal] = useState<boolean>(false);

  const handleApplyStory = (preset: StoryPreset) => {
    const next = preset.apply();
    setActiveStory(preset.key);
    setActiveSource(next.source);
    setShowBlindspot(next.blindspot);
    setSelectedMember(next.member);
    setSelectedTopic(next.topic);
    setExcludedTopics(new Set(next.excluded));
    setRightBottomTab(next.tab);
    setDateRange(null);
  };

  const handleResetAll = () => {
    setActiveStory('free');
    setActiveSource('journalist');
    setShowBlindspot(true);
    setSelectedMember(null);
    setSelectedTopic(null);
    setExcludedTopics(new Set());
      setRightBottomTab('sensitivity');
    setDateRange(null);
  };

  const handleToggleExcludeTopic = (tid: string) => {
    setExcludedTopics((prev) => {
      const next = new Set(prev);
      if (next.has(tid)) next.delete(tid);
      else next.add(tid);
      return next;
    });
  };

  // Top-level summary numbers for the currently active source
  const sourceStats = useMemo(() => {
    const personParts = bundle.participations.filter((p) => p.actorType === 'person');
    const inCur = personParts.filter((p) => p.inSources[activeSource]);
    const discCur = new Set(
      inCur.filter((p) => p.kind === 'discussion').map((p) => p.itemId)
    ).size;
    const discFull = new Set(
      personParts.filter((p) => p.kind === 'discussion').map((p) => p.itemId)
    ).size;
    const tripsCur = bundle.trips.filter((t) => t.inSources[activeSource]).length;
    const tripsFull = bundle.trips.length;
    const missingPct =
      personParts.length > 0
        ? ((personParts.length - inCur.length) / personParts.length) * 100
        : 0;

    return {
      partCur: inCur.length,
      partFull: personParts.length,
      discCur,
      discFull,
      tripsCur,
      tripsFull,
      missingPct,
    };
  }, [activeSource]);

  const currentStoryObj =
    STORY_PRESETS.find((s) => s.key === activeStory) || STORY_PRESETS[0];

  const hasAnyFilter =
    selectedMember !== null ||
    selectedTopic !== null ||
    excludedTopics.size > 0 ||
    dateRange !== null ||
    activeSource !== 'journalist';

  return (
    <div className="app-shell">
      {/* Editorial Broadsheet Masthead */}
      <header className="masthead">
        <div className="masthead-meta">
          <span>THE OCEANUS INVESTIGATION DESK · VAST CHALLENGE 2025 MC2</span>
          <span>可视语言与信息可视化（26271）综合项目 · 第 8 题</span>
          <button
            type="button"
            onClick={() => setShowAuditModal(true)}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--ink-primary)',
              fontWeight: 600,
              fontSize: '11.5px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              textDecoration: 'underline',
              padding: 0,
            }}
          >
            <ShieldCheck size={13} />
            数据清洗与原始编号校准台账（4 项修正）
          </button>
        </div>

        <div className="masthead-main">
          <div>
            <h1 className="masthead-title">{bundle.meta.titleZh}</h1>
            <p className="masthead-subtitle">{bundle.meta.subtitleZh}</p>
          </div>

          {/* Live Archival Metrics Ticker */}
          <div
            style={{
              display: 'flex',
              gap: 20,
              background: 'var(--bg-sheet)',
              border: '1px solid var(--rule-medium)',
              padding: '8px 16px',
              borderRadius: 2,
            }}
          >
            <div>
              <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>委员表态记录</div>
              <div style={{ fontSize: '18px', fontWeight: 700 }}>
                <AnimatedNumber value={sourceStats.partCur} />
                <span style={{ fontSize: '12px', color: 'var(--ink-muted)', fontWeight: 400 }}>
                  {' '}
                  / {sourceStats.partFull}
                </span>
              </div>
            </div>
            <div style={{ width: 1, background: 'var(--rule-light)' }} />
            <div>
              <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>去重公开讨论</div>
              <div style={{ fontSize: '18px', fontWeight: 700 }}>
                <AnimatedNumber value={sourceStats.discCur} />
                <span style={{ fontSize: '12px', color: 'var(--ink-muted)', fontWeight: 400 }}>
                  {' '}
                  / {sourceStats.discFull} 场
                </span>
              </div>
            </div>
            <div style={{ width: 1, background: 'var(--rule-light)' }} />
            <div>
              <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>委员公务出行</div>
              <div style={{ fontSize: '18px', fontWeight: 700 }}>
                <AnimatedNumber value={sourceStats.tripsCur} />
                <span style={{ fontSize: '12px', color: 'var(--ink-muted)', fontWeight: 400 }}>
                  {' '}
                  / {sourceStats.tripsFull} 趟
                </span>
              </div>
            </div>
            <div style={{ width: 1, background: 'var(--rule-light)' }} />
            <div>
              <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>当前卷宗漏收率</div>
              <div
                style={{
                  fontSize: '18px',
                  fontWeight: 700,
                  color: sourceStats.missingPct > 0 ? 'var(--blindspot)' : 'var(--support)',
                }}
              >
                <AnimatedNumber value={sourceStats.missingPct} decimals={1} suffix="%" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Source Switcher & Blindspot Ghost Overlay Bar */}
      <div className="control-strip">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink-secondary)' }}>
            切换证据卷宗视角：
          </span>
          <div className="segmented-group">
            {(
              [
                ['filah', '渔业协会举证卷 (FILAH · 396节点)'],
                ['trout', '旅游协会举证卷 (TROUT · 164节点)'],
                ['journalist', '调查记者完整卷 (Ms. Moray · 740节点)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveSource(key)}
                className={`seg-btn ${activeSource === key ? 'active' : ''}`}
              >
                {activeSource === key && (
                  <motion.span
                    layoutId="top-source-pill"
                    className="seg-pill-bg"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  />
                )}
                {label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={() => setShowBlindspot((v) => !v)}
            className={`toggle-chip ${
              showBlindspot && activeSource !== 'journalist' ? 'active-blindspot' : ''
            }`}
            title="在查看渔业卷或旅游卷时，用红色斜纹与虚线叠印出被该方删掉的记者完整记录"
          >
            <Eye size={14} />
            {showBlindspot ? '已开启“被隐瞒记录”叠印透视' : '开启“被隐瞒记录”叠印透视'}
          </button>

          {hasAnyFilter && (
            <button type="button" onClick={handleResetAll} className="toggle-chip">
              <RotateCcw size={13} />
              重置全部筛选
            </button>
          )}
        </div>
      </div>

      {/* 4-Question Interactive Walkthrough Cards */}
      <div className="story-strip">
        {STORY_PRESETS.map((preset) => {
          const isAct = activeStory === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              onClick={() => handleApplyStory(preset)}
              className={`story-card ${isAct ? 'active' : ''}`}
            >
              <div className="story-kicker">
                <span>{preset.kicker}</span>
                <ArrowRight size={12} opacity={isAct ? 1 : 0.4} />
              </div>
              <div className="story-heading">{preset.heading}</div>
              <div className="story-caption">{preset.caption}</div>
            </button>
          );
        })}
      </div>

      {/* Live Investigation Reasoning Banner */}
      <motion.div
        key={currentStoryObj.key}
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="reasoning-banner"
      >
        <div style={{ fontSize: '12.5px', lineHeight: 1.55 }}>
          <div>
            <strong style={{ fontFamily: 'var(--font-serif)' }}>
              <Compass
                size={13}
                style={{ verticalAlign: '-2px', marginRight: 5 }}
              />
              操作与核查路径：
            </strong>
            <span style={{ color: 'var(--ink-secondary)' }}>{currentStoryObj.whatWeDid}</span>
          </div>
          <div style={{ marginTop: 3 }}>
            <strong style={{ fontFamily: 'var(--font-serif)', color: 'var(--blindspot)' }}>
              证据链结论：
            </strong>
            <span>{currentStoryObj.finding}</span>
          </div>
        </div>
      </motion.div>

      {/* Active Filter Breadcrumbs */}
      {hasAnyFilter && (
        <div className="filter-bar">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>当前联动筛选条件：</span>
            {activeSource !== 'journalist' && (
              <button
                type="button"
                className="filter-tag secondary"
                onClick={() => setActiveSource('journalist')}
              >
                卷宗：{activeSource === 'filah' ? '渔业协会 (FILAH)' : '旅游协会 (TROUT)'} ×
              </button>
            )}
            {selectedMember && (
              <button
                type="button"
                className="filter-tag"
                onClick={() => setSelectedMember(null)}
              >
                锁定委员：{selectedMember} ×
              </button>
            )}
            {selectedTopic && (
              <button
                type="button"
                className="filter-tag"
                onClick={() => setSelectedTopic(null)}
              >
                锁定议题：{bundle.topics.find((t) => t.id === selectedTopic)?.nameZh || selectedTopic} ×
              </button>
            )}
            {dateRange && (
              <button
                type="button"
                className="filter-tag"
                onClick={() => setDateRange(null)}
              >
                框选时段：{dateRange[0].slice(5)} 至 {dateRange[1].slice(5)} ×
              </button>
            )}
            {excludedTopics.size > 0 && (
              <button
                type="button"
                className="filter-tag secondary"
                onClick={() => setExcludedTopics(new Set())}
              >
                已剔除 {excludedTopics.size} 个议题 ×
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4-View Synchronized Visual Analytics Grid */}
      <main className="workspace-grid">
        <MemberDivergingView
          bundle={bundle}
          activeSource={activeSource}
          showBlindspot={showBlindspot}
          selectedMember={selectedMember}
          selectedTopic={selectedTopic}
          excludedTopics={excludedTopics}
          onSelectMember={(m) => {
            setSelectedMember(m);
            setActiveStory('free');
          }}
        />

        <TripartiteFlowGraph
          bundle={bundle}
          activeSource={activeSource}
          showBlindspot={showBlindspot}
          selectedMember={selectedMember}
          selectedTopic={selectedTopic}
          excludedTopics={excludedTopics}
          onSelectMember={(m) => {
            setSelectedMember(m);
            setActiveStory('free');
          }}
          onSelectTopic={(t) => {
            setSelectedTopic(t);
            if (t) setRightBottomTab('evidence');
            setActiveStory('free');
          }}
        />

        <OceanusMapTimeline
          bundle={bundle}
          activeSource={activeSource}
          showBlindspot={showBlindspot}
          selectedMember={selectedMember}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          onSelectMember={(m) => {
            setSelectedMember(m);
            setActiveStory('free');
          }}
        />

        <SensitivityAndEvidencePanel
          bundle={bundle}
          activeSource={activeSource}
          selectedMember={selectedMember}
          selectedTopic={selectedTopic}
          excludedTopics={excludedTopics}
          activeTab={rightBottomTab}
          onChangeTab={setRightBottomTab}
          onToggleExcludeTopic={handleToggleExcludeTopic}
          onResetExcludedTopics={() => setExcludedTopics(new Set())}
          onSelectTopic={(t) => setSelectedTopic(selectedTopic === t ? null : t)}
        />
      </main>

      {/* Data Cleaning & Provenance Audit Modal */}
      <AnimatePresence>
        {showAuditModal && (
          <motion.div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="数据清洗与原始编号校准台账"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAuditModal(false)}
          >
            <motion.div
              className="modal-sheet"
              initial={{ scale: 0.96, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 10 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderBottom: '2px solid var(--rule-heavy)',
                  paddingBottom: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <div className="panel-index">DATA CLEANING & PROVENANCE AUDIT</div>
                  <h3 style={{ margin: '2px 0 0', fontFamily: 'var(--font-serif)', fontSize: '19px' }}>
                    三份原始图谱的数据清洗与校准记录（可直接用于报告第 2 章）
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuditModal(false)}
                  className="toggle-chip"
                  style={{ padding: '4px 8px' }}
                >
                  <X size={15} />
                  关闭
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '13px' }}>
                <div className="evidence-card">
                  <strong>1. 地点节点经纬度颠倒校准（共修正 {bundle.meta.cleaningAudit.coordSwappedPlacesFixed} 个地点）</strong>
                  <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
                    原始 JSON 将经度（约 -165.6°）写入了 <code>lat</code> 字段、纬度（约 39.5°）写入了 <code>lon</code> 字段。脚本与官方{' '}
                    <code>oceanus_map.geojson</code> 及 <code>road_map.json</code> 边界比对后自动翻转校准，使全部停靠点精准落回岛屿陆地与港口。
                  </p>
                </div>

                <div className="evidence-card">
                  <strong>2. 缺失类型节点补全与主席姓名拼写归并（共修复 19 个无类型节点）</strong>
                  <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
                    原始记者图谱中有 13 个带坐标地点、2 家机构（<code>Bay Harvest Corporation</code>、<code>Harbor Odyssey Tours</code>）和 2 项计划缺失{' '}
                    <code>type</code> 字段；另有编号 <code>10803677425</code> 节点无坐标，已从路网文件反查补齐；第 14 次会议港区命名讨论中将主席{' '}
                    <code>Seal</code> 误拼为 <code>Sean</code>，已归并并保留原始编号可查。
                  </p>
                </div>

                <div className="evidence-card">
                  <strong>3. 跨纪年出行日期（0040 与 2040）统一时间轴对齐与采集源识别</strong>
                  <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
                    342 趟公务出行中，104 趟年份记为 <code>0040</code>、238 趟记为 <code>2040</code>。核查发现旅游协会（TROUT）收录的 18 趟行程{' '}
                    <strong>100% 来自 0040 年份批次</strong>（说明其仅掌握单一旧采集源的残缺监控）。系统保留原始年份批次供一键透视，同时对齐到统一的 3—8 月时间轴。
                  </p>
                </div>

                <div className="evidence-card">
                  <strong>4. 三源子集独立去重统计与四分类态度拆解</strong>
                  <p style={{ margin: '4px 0 0', color: 'var(--ink-secondary)' }}>
                    记者数据已包含渔业、旅游两方子集，三份资料严格按讨论/计划唯一编号分别去重统计，绝不直接相加。同时将参与连线拆为“支持（&gt;0）、反对（&lt;0）、中立（=0）、未登记态度（null）”四类，区分“到场参与”与“实际支持”。
                  </p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
