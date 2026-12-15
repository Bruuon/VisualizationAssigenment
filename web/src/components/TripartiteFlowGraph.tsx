import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import * as d3 from 'd3';
import type { MC2Bundle, SourceKey, TopicCategory } from '../types';

interface TripartiteFlowGraphProps {
  bundle: MC2Bundle;
  activeSource: SourceKey;
  showBlindspot: boolean;
  selectedMember: string | null;
  selectedTopic: string | null;
  excludedTopics: Set<string>;
  onSelectMember: (memberId: string | null) => void;
  onSelectTopic: (topicId: string | null) => void;
}

type GraphMode = 'flow' | 'force';

const CATEGORY_COLOR: Record<TopicCategory, string> = {
  tourism: '#c4492d',
  dual: '#486b4c',
  fishing: '#1b5e6b',
  ceremonial: '#a47929',
};

const CATEGORY_LABEL: Record<TopicCategory, string> = {
  tourism: '旅游基建',
  dual: '渔旅双赢',
  fishing: '渔业船只',
  ceremonial: '立碑改名',
};

function stanceColor(avg: number | null): string {
  if (avg === null) return '#9f988c';
  if (avg > 0.05) return '#1c6b50';
  if (avg < -0.05) return '#b8392b';
  return '#7d776c';
}

export function TripartiteFlowGraph({
  bundle,
  activeSource,
  showBlindspot,
  selectedMember,
  selectedTopic,
  excludedTopics,
  onSelectMember,
  onSelectTopic,
}: TripartiteFlowGraphProps) {
  const [graphMode, setGraphMode] = useState<GraphMode>('flow');
  const [hoverNode, setHoverNode] = useState<{ kind: 'member' | 'topic' | 'org'; id: string } | null>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; title: string; detail: string } | null>(null);
  const forceSvgRef = useRef<SVGSVGElement | null>(null);

  const flowData = useMemo(() => {
    const memberTopicMap = new Map<
      string,
      {
        memberId: string;
        topicId: string;
        curCount: number;
        fullCount: number;
        curSents: number[];
        fullSents: number[];
      }
    >();

    const topicOrgMap = new Map<
      string,
      {
        topicId: string;
        orgId: string;
        curCount: number;
        fullCount: number;
        curSents: number[];
        fullSents: number[];
      }
    >();

    const memberCounts = new Map<string, { cur: number; full: number }>();
    const topicCounts = new Map<string, { cur: number; full: number }>();
    const orgCounts = new Map<string, { cur: number; full: number }>();

    for (const p of bundle.participations) {
      const inCur = p.inSources[activeSource];
      const tc = topicCounts.get(p.topicId) || { cur: 0, full: 0 };
      tc.full += 1;
      if (inCur) tc.cur += 1;
      topicCounts.set(p.topicId, tc);

      if (p.actorType === 'person') {
        const mc = memberCounts.get(p.actorId) || { cur: 0, full: 0 };
        mc.full += 1;
        if (inCur) mc.cur += 1;
        memberCounts.set(p.actorId, mc);

        const key = `${p.actorId}__${p.topicId}`;
        const entry = memberTopicMap.get(key) || {
          memberId: p.actorId,
          topicId: p.topicId,
          curCount: 0,
          fullCount: 0,
          curSents: [],
          fullSents: [],
        };
        entry.fullCount += 1;
        if (p.sentiment !== null) entry.fullSents.push(p.sentiment);
        if (inCur) {
          entry.curCount += 1;
          if (p.sentiment !== null) entry.curSents.push(p.sentiment);
        }
        memberTopicMap.set(key, entry);
      } else {
        const oc = orgCounts.get(p.actorId) || { cur: 0, full: 0 };
        oc.full += 1;
        if (inCur) oc.cur += 1;
        orgCounts.set(p.actorId, oc);

        const key = `${p.topicId}__${p.actorId}`;
        const entry = topicOrgMap.get(key) || {
          topicId: p.topicId,
          orgId: p.actorId,
          curCount: 0,
          fullCount: 0,
          curSents: [],
          fullSents: [],
        };
        entry.fullCount += 1;
        if (p.sentiment !== null) entry.fullSents.push(p.sentiment);
        if (inCur) {
          entry.curCount += 1;
          if (p.sentiment !== null) entry.curSents.push(p.sentiment);
        }
        topicOrgMap.set(key, entry);
      }
    }

    return {
      memberTopicLinks: Array.from(memberTopicMap.values()),
      topicOrgLinks: Array.from(topicOrgMap.values()),
      memberCounts,
      topicCounts,
      orgCounts,
    };
  }, [bundle, activeSource]);

  const W = 780;
  const H = 474;
  const colMemberX = 118;
  const colTopicX = 388;
  const colOrgX = 644;

  const memberY = useMemo(() => {
    const map = new Map<string, number>();
    const padTop = 52;
    const padBottom = 30;
    const step = (H - padTop - padBottom) / Math.max(bundle.members.length - 1, 1);
    bundle.members.forEach((m, i) => map.set(m.id, padTop + i * step));
    return map;
  }, [bundle.members]);

  const topicY = useMemo(() => {
    const map = new Map<string, number>();
    const padTop = 40;
    const padBottom = 22;
    const step = (H - padTop - padBottom) / Math.max(bundle.topics.length - 1, 1);
    bundle.topics.forEach((t, i) => map.set(t.id, padTop + i * step));
    return map;
  }, [bundle.topics]);

  const orgY = useMemo(() => {
    const map = new Map<string, number>();
    const padTop = 46;
    const padBottom = 26;
    const step = (H - padTop - padBottom) / Math.max(bundle.organizations.length - 1, 1);
    bundle.organizations.forEach((o, i) => map.set(o.id, padTop + i * step));
    return map;
  }, [bundle.organizations]);

  // Force simulation mounted cleanly on its own keyed SVG element
  useEffect(() => {
    if (graphMode !== 'force' || !forceSvgRef.current) return;
    const svg = d3.select(forceSvgRef.current);
    svg.selectAll('*').remove();

    interface SimNode extends d3.SimulationNodeDatum {
      id: string;
      label: string;
      kind: 'member' | 'topic' | 'org';
      color: string;
      r: number;
      targetX: number;
      targetY: number;
      omitted: boolean;
      excluded: boolean;
    }

    interface SimLink extends d3.SimulationLinkDatum<SimNode> {
      source: string | SimNode;
      target: string | SimNode;
      count: number;
      fullCount: number;
      color: string;
      dashed: boolean;
      ghost: boolean;
    }

    const simNodes: SimNode[] = [
      ...bundle.members.map((m) => {
        const cnt = flowData.memberCounts.get(m.id) || { cur: 0, full: 0 };
        const ty = memberY.get(m.id) || H / 2;
        return {
          id: `m:${m.id}`,
          label: m.shortZh,
          kind: 'member' as const,
          color: '#181715',
          r: 9 + Math.sqrt(Math.max(cnt.cur, 2)) * 1.5,
          targetX: 145,
          targetY: ty,
          omitted: cnt.cur === 0 && cnt.full > 0,
          excluded: false,
          x: 145,
          y: ty,
        };
      }),
      ...bundle.topics.map((t, idx) => {
        const cnt = flowData.topicCounts.get(t.id) || { cur: 0, full: 0 };
        const ty = topicY.get(t.id) || H / 2;
        const tx = W / 2 + ((idx % 3) - 1) * 86;
        return {
          id: `t:${t.id}`,
          label: t.nameZh,
          kind: 'topic' as const,
          color: CATEGORY_COLOR[t.category],
          r: 6.5 + Math.sqrt(Math.max(cnt.cur, 1)) * 1.25,
          targetX: tx,
          targetY: ty,
          omitted: cnt.cur === 0 && cnt.full > 0,
          excluded: excludedTopics.has(t.id),
          x: tx,
          y: ty,
        };
      }),
      ...bundle.organizations.map((o) => {
        const cnt = flowData.orgCounts.get(o.id) || { cur: 0, full: 0 };
        const ty = orgY.get(o.id) || H / 2;
        return {
          id: `o:${o.id}`,
          label: o.nameZh,
          kind: 'org' as const,
          color: o.sector === 'fishing' ? '#1b5e6b' : o.sector === 'tourism' ? '#c4492d' : '#7d776c',
          r: 6 + Math.sqrt(Math.max(cnt.cur, 1)) * 1.15,
          targetX: W - 145,
          targetY: ty,
          omitted: cnt.cur === 0 && cnt.full > 0,
          excluded: false,
          x: W - 145,
          y: ty,
        };
      }),
    ];

    const simLinks: SimLink[] = [];
    for (const l of flowData.memberTopicLinks) {
      if (l.curCount === 0 && !showBlindspot) continue;
      const sents = l.curCount > 0 ? l.curSents : l.fullSents;
      const avg = sents.length > 0 ? sents.reduce((a, b) => a + b, 0) / sents.length : null;
      simLinks.push({
        source: `m:${l.memberId}`,
        target: `t:${l.topicId}`,
        count: l.curCount,
        fullCount: l.fullCount,
        color: l.curCount === 0 ? '#8f2424' : stanceColor(avg),
        dashed: avg === null || Math.abs(avg) <= 0.05 || l.curCount === 0,
        ghost: l.curCount === 0,
      });
    }
    for (const l of flowData.topicOrgLinks) {
      if (l.curCount === 0 && !showBlindspot) continue;
      const sents = l.curCount > 0 ? l.curSents : l.fullSents;
      const avg = sents.length > 0 ? sents.reduce((a, b) => a + b, 0) / sents.length : null;
      simLinks.push({
        source: `t:${l.topicId}`,
        target: `o:${l.orgId}`,
        count: l.curCount,
        fullCount: l.fullCount,
        color: l.curCount === 0 ? '#8f2424' : stanceColor(avg),
        dashed: avg === null || Math.abs(avg) <= 0.05 || l.curCount === 0,
        ghost: l.curCount === 0,
      });
    }

    const gLinks = svg.append('g');
    const gNodes = svg.append('g');

    const linkSel = gLinks
      .selectAll('line')
      .data(simLinks)
      .join('line')
      .attr('stroke', (d) => d.color)
      .attr('stroke-width', (d) => Math.max(1.1, Math.min(6.5, (d.count || d.fullCount) * 0.6)))
      .attr('stroke-opacity', (d) => (d.ghost ? 0.26 : 0.52))
      .attr('stroke-dasharray', (d) => (d.dashed ? '4 3' : null));

    const nodeSel = gNodes
      .selectAll<SVGGElement, SimNode>('g')
      .data(simNodes)
      .join('g')
      .style('cursor', 'pointer')
      .on('click', (_, d) => {
        if (d.kind === 'member') {
          const rawId = d.id.slice(2);
          onSelectMember(selectedMember === rawId ? null : rawId);
        } else if (d.kind === 'topic') {
          const rawId = d.id.slice(2);
          onSelectTopic(selectedTopic === rawId ? null : rawId);
        }
      });

    nodeSel
      .append('circle')
      .attr('r', (d) => d.r)
      .attr('fill', (d) => (d.omitted ? '#faf3f0' : d.color))
      .attr('stroke', (d) => (d.omitted ? '#8f2424' : '#fbf9f4'))
      .attr('stroke-width', (d) => (d.omitted ? 1.5 : 1.8))
      .attr('stroke-dasharray', (d) => (d.omitted ? '3 2' : null))
      .attr('opacity', (d) => (d.excluded ? 0.3 : 1));

    // White halo under text for high readability without clutter
    nodeSel
      .append('text')
      .text((d) => d.label)
      .attr('y', (d) => d.r + 11)
      .attr('text-anchor', 'middle')
      .attr('font-size', (d) => (d.kind === 'member' ? '11px' : '9.5px'))
      .attr('font-weight', (d) => (d.kind === 'member' ? '700' : '500'))
      .attr('stroke', '#f7f3ea')
      .attr('stroke-width', 3)
      .attr('paint-order', 'stroke')
      .attr('fill', '#181715')
      .style('pointer-events', 'none');

    const drag = d3
      .drag<SVGGElement, SimNode>()
      .on('start', (event, d) => {
        if (!event.active) sim.alphaTarget(0.25).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event, d) => {
        d.fx = Math.max(54, Math.min(W - 54, event.x));
        d.fy = Math.max(26, Math.min(H - 34, event.y));
      })
      .on('end', (event, d) => {
        if (!event.active) sim.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });

    nodeSel.call(drag);

    const sim = d3
      .forceSimulation<SimNode>(simNodes)
      .force(
        'link',
        d3
          .forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance(108)
          .strength(0.32)
      )
      .force('charge', d3.forceManyBody().strength(-165))
      .force('x', d3.forceX<SimNode>((d) => d.targetX).strength(0.24))
      .force('y', d3.forceY<SimNode>((d) => d.targetY).strength(0.14))
      .force('collide', d3.forceCollide<SimNode>().radius((d) => d.r + (d.kind === 'topic' ? 27 : 21)))
      .on('tick', () => {
        for (const n of simNodes) {
          n.x = Math.max(56, Math.min(W - 56, n.x ?? W / 2));
          n.y = Math.max(24, Math.min(H - 34, n.y ?? H / 2));
        }
        linkSel
          .attr('x1', (d) => (d.source as SimNode).x!)
          .attr('y1', (d) => (d.source as SimNode).y!)
          .attr('x2', (d) => (d.target as SimNode).x!)
          .attr('y2', (d) => (d.target as SimNode).y!);
        nodeSel.attr('transform', (d) => `translate(${d.x},${d.y})`);
      });

    return () => {
      sim.stop();
    };
  }, [
    graphMode,
    bundle,
    flowData,
    showBlindspot,
    excludedTopics,
    selectedMember,
    selectedTopic,
    memberY,
    topicY,
    orgY,
    onSelectMember,
    onSelectTopic,
  ]);

  const focusCheck = useMemo(() => {
    const activeM = hoverNode?.kind === 'member' ? hoverNode.id : selectedMember;
    const activeT = hoverNode?.kind === 'topic' ? hoverNode.id : selectedTopic;
    const activeO = hoverNode?.kind === 'org' ? hoverNode.id : null;
    const hasFocus = Boolean(activeM || activeT || activeO);

    const relatedTopics = new Set<string>();
    const relatedMembers = new Set<string>();
    const relatedOrgs = new Set<string>();

    if (activeM) {
      relatedMembers.add(activeM);
      for (const l of flowData.memberTopicLinks) {
        if (l.memberId === activeM && (l.curCount > 0 || showBlindspot)) {
          relatedTopics.add(l.topicId);
        }
      }
      for (const l of flowData.topicOrgLinks) {
        if (relatedTopics.has(l.topicId) && (l.curCount > 0 || showBlindspot)) {
          relatedOrgs.add(l.orgId);
        }
      }
    }
    if (activeT) {
      relatedTopics.add(activeT);
      for (const l of flowData.memberTopicLinks) {
        if (l.topicId === activeT && (l.curCount > 0 || showBlindspot)) {
          relatedMembers.add(l.memberId);
        }
      }
      for (const l of flowData.topicOrgLinks) {
        if (l.topicId === activeT && (l.curCount > 0 || showBlindspot)) {
          relatedOrgs.add(l.orgId);
        }
      }
    }
    if (activeO) {
      relatedOrgs.add(activeO);
      for (const l of flowData.topicOrgLinks) {
        if (l.orgId === activeO && (l.curCount > 0 || showBlindspot)) {
          relatedTopics.add(l.topicId);
        }
      }
      for (const l of flowData.memberTopicLinks) {
        if (relatedTopics.has(l.topicId) && (l.curCount > 0 || showBlindspot)) {
          relatedMembers.add(l.memberId);
        }
      }
    }

    return { hasFocus, activeM, activeT, activeO, relatedMembers, relatedTopics, relatedOrgs };
  }, [hoverNode, selectedMember, selectedTopic, flowData, showBlindspot]);

  return (
    <section className="panel-sheet" style={{ position: 'relative' }}>
      <div className="panel-header">
        <div>
          <div className="panel-index">VIEW 02 · 知识图谱与利益阵营流向</div>
          <h2 className="panel-title">六位委员、15 项争议议题与 10 家涉事机构关系图</h2>
          <p className="panel-desc">
            连线粗细代表参与次数，颜色区分支持（青绿）、反对（砖红）与中立/未登记态度（灰虚线）。点击议题或委员可追查原始表态。
          </p>
        </div>

        <div className="segmented-group" style={{ flexShrink: 0 }}>
          {(
            [
              ['flow', '三层分类流向'],
              ['force', '力导向聚类网（可拖拽）'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setGraphMode(mode)}
              className={`seg-btn ${graphMode === mode ? 'active' : ''}`}
              style={{ padding: '4px 9px', fontSize: '11.5px' }}
            >
              {graphMode === mode && (
                <motion.span
                  layoutId="v2-mode-pill"
                  className="seg-pill-bg"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              {label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="legend-row"
        style={{
          justifyContent: 'space-between',
          marginBottom: 8,
          padding: '6px 10px',
          background: 'var(--bg-well)',
          borderRadius: 2,
        }}
      >
        <div className="legend-row">
          {(['tourism', 'dual', 'fishing', 'ceremonial'] as TopicCategory[]).map((cat) => (
            <span key={cat} className="legend-item">
              <span className="swatch" style={{ background: CATEGORY_COLOR[cat], borderRadius: '50%' }} />
              {CATEGORY_LABEL[cat]}
            </span>
          ))}
        </div>
        <div className="legend-row">
          <span className="legend-item">
            <span style={{ width: 14, height: 2.5, background: 'var(--support)', display: 'inline-block' }} />
            支持表态
          </span>
          <span className="legend-item">
            <span style={{ width: 14, height: 2.5, background: 'var(--oppose)', display: 'inline-block' }} />
            反对表态
          </span>
          <span className="legend-item">
            <span
              style={{
                width: 14,
                height: 0,
                borderTop: '2px dashed var(--neutral)',
                display: 'inline-block',
              }}
            />
            中立/未登记态度
          </span>
        </div>
      </div>

      <div style={{ position: 'relative', width: '100%', flex: 1 }}>
        {graphMode === 'flow' ? (
          <svg
            key="flow-svg"
            viewBox={`0 0 ${W} ${H}`}
            style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
            onMouseLeave={() => {
              setHoverNode(null);
              setTooltip(null);
            }}
          >
            <text x={colMemberX - 8} y={16} textAnchor="end" fontSize="10.5" fill="#767065" fontWeight={600}>
              委员会 6 人
            </text>
            <text x={colTopicX} y={16} textAnchor="middle" fontSize="10.5" fill="#767065" fontWeight={600}>
              15 项审议议题（点击筛选）
            </text>
            <text x={colOrgX + 12} y={16} textAnchor="start" fontSize="10.5" fill="#767065" fontWeight={600}>
              参与听证的 10 家机构
            </text>

            {/* Member -> Topic Ribbons */}
            <g>
              {flowData.memberTopicLinks.map((l) => {
                const isGhost = l.curCount === 0 && l.fullCount > 0;
                if (isGhost && (!showBlindspot || activeSource === 'journalist')) return null;
                if (l.curCount === 0 && !isGhost) return null;

                const y1 = memberY.get(l.memberId) ?? 0;
                const y2 = topicY.get(l.topicId) ?? 0;
                const x1 = colMemberX + 10;
                const x2 = colTopicX - 78;
                const cx1 = x1 + (x2 - x1) * 0.48;
                const cx2 = x1 + (x2 - x1) * 0.52;
                const pathD = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;

                const sents = l.curCount > 0 ? l.curSents : l.fullSents;
                const avg = sents.length > 0 ? sents.reduce((a, b) => a + b, 0) / sents.length : null;
                const stroke = isGhost ? '#8f2424' : stanceColor(avg);
                const countForWidth = isGhost ? l.fullCount : l.curCount;
                const width = Math.max(1.4, Math.min(9.5, countForWidth * 0.68));
                const isExcluded = excludedTopics.has(l.topicId);

                let isMatch = true;
                if (focusCheck.hasFocus) {
                  if (focusCheck.activeM && focusCheck.activeT) {
                    isMatch = l.memberId === focusCheck.activeM && l.topicId === focusCheck.activeT;
                  } else if (focusCheck.activeM) {
                    isMatch = l.memberId === focusCheck.activeM;
                  } else if (focusCheck.activeT) {
                    isMatch = l.topicId === focusCheck.activeT;
                  } else if (focusCheck.activeO) {
                    isMatch = focusCheck.relatedTopics.has(l.topicId);
                  }
                }

                const targetOpacity = isExcluded
                  ? 0.08
                  : focusCheck.hasFocus
                  ? isMatch
                    ? isGhost
                      ? 0.65
                      : 0.88
                    : 0.07
                  : isGhost
                  ? 0.28
                  : 0.46;

                return (
                  <motion.path
                    key={`${l.memberId}-${l.topicId}`}
                    d={pathD}
                    fill="none"
                    stroke={stroke}
                    initial={false}
                    animate={{
                      strokeWidth: width,
                      strokeOpacity: targetOpacity,
                    }}
                    transition={{ type: 'spring', stiffness: 210, damping: 26 }}
                    strokeDasharray={
                      isGhost || avg === null || Math.abs(avg) <= 0.05 ? '4 3' : undefined
                    }
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={(e) => {
                      const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                      if (rect) {
                        setTooltip({
                          x: e.clientX - rect.left,
                          y: e.clientY - rect.top,
                          title: `${l.memberId} → ${
                            bundle.topics.find((t) => t.id === l.topicId)?.nameZh || l.topicId
                          }`,
                          detail: isGhost
                            ? `当前卷宗缺失（0 条），记者完整卷查出 ${l.fullCount} 条记录（平均态度 ${
                                avg !== null ? avg.toFixed(2) : '未登记'
                              }）`
                            : `共参与 ${l.curCount} 次（平均态度：${
                                avg !== null ? (avg > 0 ? `+${avg.toFixed(2)}` : avg.toFixed(2)) : '未登记态度'
                              }）`,
                        });
                      }
                    }}
                    onClick={() => {
                      onSelectMember(l.memberId);
                      onSelectTopic(l.topicId);
                    }}
                  />
                );
              })}
            </g>

            {/* Topic -> Org Ribbons */}
            <g>
              {flowData.topicOrgLinks.map((l) => {
                const isGhost = l.curCount === 0 && l.fullCount > 0;
                if (isGhost && (!showBlindspot || activeSource === 'journalist')) return null;
                if (l.curCount === 0 && !isGhost) return null;

                const y1 = topicY.get(l.topicId) ?? 0;
                const y2 = orgY.get(l.orgId) ?? 0;
                const x1 = colTopicX + 78;
                const x2 = colOrgX - 8;
                const cx1 = x1 + (x2 - x1) * 0.45;
                const cx2 = x1 + (x2 - x1) * 0.55;
                const pathD = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;

                const sents = l.curCount > 0 ? l.curSents : l.fullSents;
                const avg = sents.length > 0 ? sents.reduce((a, b) => a + b, 0) / sents.length : null;
                const stroke = isGhost ? '#8f2424' : stanceColor(avg);
                const countForWidth = isGhost ? l.fullCount : l.curCount;
                const width = Math.max(1.2, Math.min(7, countForWidth * 0.72));
                const isExcluded = excludedTopics.has(l.topicId);

                let isMatch = true;
                if (focusCheck.hasFocus) {
                  if (focusCheck.activeO) {
                    isMatch = l.orgId === focusCheck.activeO;
                  } else if (focusCheck.activeT) {
                    isMatch = l.topicId === focusCheck.activeT;
                  } else if (focusCheck.activeM) {
                    isMatch = focusCheck.relatedTopics.has(l.topicId);
                  }
                }

                const targetOpacity = isExcluded
                  ? 0.08
                  : focusCheck.hasFocus
                  ? isMatch
                    ? 0.82
                    : 0.06
                  : isGhost
                  ? 0.25
                  : 0.38;

                return (
                  <motion.path
                    key={`${l.topicId}-${l.orgId}`}
                    d={pathD}
                    fill="none"
                    stroke={stroke}
                    initial={false}
                    animate={{ strokeWidth: width, strokeOpacity: targetOpacity }}
                    transition={{ type: 'spring', stiffness: 210, damping: 26 }}
                    strokeDasharray={
                      isGhost || avg === null || Math.abs(avg) <= 0.05 ? '3 3' : undefined
                    }
                  />
                );
              })}
            </g>

            {/* Left Column: Members */}
            {bundle.members.map((m) => {
              const y = memberY.get(m.id) ?? 0;
              const cnt = flowData.memberCounts.get(m.id) || { cur: 0, full: 0 };
              const omitted = cnt.cur === 0 && cnt.full > 0;
              const isSelected = selectedMember === m.id;
              const dimmed = focusCheck.hasFocus && !focusCheck.relatedMembers.has(m.id);

              return (
                <g
                  key={m.id}
                  transform={`translate(${colMemberX}, ${y})`}
                  style={{ cursor: 'pointer', opacity: dimmed ? 0.32 : 1, transition: 'opacity 0.18s' }}
                  onMouseEnter={() => setHoverNode({ kind: 'member', id: m.id })}
                  onMouseLeave={() => setHoverNode(null)}
                  onClick={() => onSelectMember(isSelected ? null : m.id)}
                >
                  <text
                    x={-12}
                    y={-2}
                    textAnchor="end"
                    fontSize="12"
                    fontWeight={isSelected ? 700 : 600}
                    fill="#181715"
                  >
                    {m.shortZh}
                  </text>
                  <text
                    x={-12}
                    y={11}
                    textAnchor="end"
                    fontSize="10"
                    fill={omitted ? '#8f2424' : '#767065'}
                  >
                    {omitted ? `缺失(原${cnt.full})` : `${cnt.cur}条记录`}
                  </text>
                  <motion.circle
                    r={isSelected ? 7.5 : 5.5}
                    fill={omitted ? '#fbf1ef' : '#181715'}
                    stroke={omitted ? '#8f2424' : isSelected ? '#c4492d' : '#fbf9f4'}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                    strokeDasharray={omitted ? '2 2' : undefined}
                  />
                </g>
              );
            })}

            {/* Middle Column: 15 Topics */}
            {bundle.topics.map((t) => {
              const y = topicY.get(t.id) ?? 0;
              const cnt = flowData.topicCounts.get(t.id) || { cur: 0, full: 0 };
              const isSelected = selectedTopic === t.id;
              const isExcluded = excludedTopics.has(t.id);
              const dimmed = focusCheck.hasFocus && !focusCheck.relatedTopics.has(t.id);
              const color = CATEGORY_COLOR[t.category];

              return (
                <g
                  key={t.id}
                  transform={`translate(${colTopicX}, ${y})`}
                  style={{
                    cursor: 'pointer',
                    opacity: isExcluded ? 0.28 : dimmed ? 0.32 : 1,
                    transition: 'opacity 0.18s',
                  }}
                  onMouseEnter={(e) => {
                    setHoverNode({ kind: 'topic', id: t.id });
                    const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                    if (rect) {
                      setTooltip({
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top - 10,
                        title: `${t.nameZh}（${t.categoryZh}）`,
                        detail: `${t.detailZh}｜当前卷宗 ${cnt.cur} 条 / 记者完整卷 ${cnt.full} 条`,
                      });
                    }
                  }}
                  onMouseLeave={() => {
                    setHoverNode(null);
                    setTooltip(null);
                  }}
                  onClick={() => onSelectTopic(isSelected ? null : t.id)}
                >
                  <rect
                    x={-76}
                    y={-10}
                    width={152}
                    height={20}
                    rx={2}
                    fill={isSelected ? color : '#fbf9f4'}
                    stroke={color}
                    strokeWidth={isSelected ? 1.8 : 1.1}
                  />
                  <rect x={-76} y={-10} width={4.5} height={20} fill={color} />
                  <text
                    x={-2}
                    y={3.5}
                    textAnchor="middle"
                    fontSize="10.8"
                    fontWeight={isSelected ? 700 : 500}
                    fill={isSelected ? '#fbf9f4' : '#181715'}
                    textDecoration={isExcluded ? 'line-through' : undefined}
                  >
                    {t.nameZh}
                  </text>
                </g>
              );
            })}

            {/* Right Column: 10 Organizations */}
            {bundle.organizations.map((o) => {
              const y = orgY.get(o.id) ?? 0;
              const cnt = flowData.orgCounts.get(o.id) || { cur: 0, full: 0 };
              const omitted = cnt.cur === 0 && cnt.full > 0;
              const dimmed = focusCheck.hasFocus && !focusCheck.relatedOrgs.has(o.id);
              const dotColor =
                o.sector === 'fishing'
                  ? '#1b5e6b'
                  : o.sector === 'tourism'
                  ? '#c4492d'
                  : '#7d776c';

              return (
                <g
                  key={o.id}
                  transform={`translate(${colOrgX}, ${y})`}
                  style={{ cursor: 'pointer', opacity: dimmed ? 0.3 : 1, transition: 'opacity 0.18s' }}
                  onMouseEnter={() => setHoverNode({ kind: 'org', id: o.id })}
                  onMouseLeave={() => setHoverNode(null)}
                >
                  <circle
                    r={4.5}
                    fill={omitted ? '#fbf1ef' : dotColor}
                    stroke={omitted ? '#8f2424' : '#fbf9f4'}
                    strokeWidth={1.3}
                    strokeDasharray={omitted ? '2 2' : undefined}
                  />
                  <text x={11} y={3.5} textAnchor="start" fontSize="10.8" fill="#181715">
                    {o.nameZh}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : (
          <svg
            key="force-svg"
            ref={forceSvgRef}
            viewBox={`0 0 ${W} ${H}`}
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              background: '#f7f3ea',
              border: '1px solid var(--rule-light)',
              borderRadius: 2,
            }}
          />
        )}

        {tooltip && graphMode === 'flow' && (
          <div
            style={{
              position: 'absolute',
              left: Math.min(tooltip.x + 12, 450),
              top: Math.max(8, tooltip.y - 44),
              background: 'var(--ink-primary)',
              color: 'var(--bg-sheet)',
              padding: '7px 10px',
              borderRadius: 2,
              fontSize: '11.5px',
              maxWidth: 310,
              pointerEvents: 'none',
              zIndex: 20,
              boxShadow: '3px 3px 0 rgba(24,23,21,0.22)',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{tooltip.title}</div>
            <div style={{ color: '#e3ddd1', fontSize: '11px', lineHeight: 1.38 }}>{tooltip.detail}</div>
          </div>
        )}
      </div>
    </section>
  );
}
