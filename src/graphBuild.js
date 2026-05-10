import data from './miserables.json';

export function linkEndpointId(end) {
  if (end && typeof end === 'object' && 'id' in end) return end.id;
  return typeof end === 'string' ? end : undefined;
}

export function incidentLinkCounts(linksArr) {
  const deg = new Map();
  for (const l of linksArr) {
    const s = linkEndpointId(l.source);
    const t = linkEndpointId(l.target);
    if (s) deg.set(s, (deg.get(s) || 0) + 1);
    if (t) deg.set(t, (deg.get(t) || 0) + 1);
  }
  return deg;
}

function pickCoreId(members, deg) {
  let bestId = null;
  let bestDeg = -1;
  for (const id of members) {
    const c = deg.get(id) ?? 0;
    if (
      bestId === null ||
      c > bestDeg ||
      (c === bestDeg && id.localeCompare(bestId) < 0)
    ) {
      bestDeg = c;
      bestId = id;
    }
  }
  return bestId;
}

export function nodeLabelText(d) {
  if (d.isAggregate) {
    return `group ${d.aggregateGroup} · コア: ${d.coreId} · ${d.memberCount} 人（群内 ${d.linkCount} 本）`;
  }
  return d.id;
}

export function buildAggregateGraph() {
  const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
  const groups = [...new Set(data.nodes.map((n) => n.group))].sort(
    (a, b) => a - b,
  );
  const coreByGroup = new Map();

  const aggregateNodes = [];
  for (const g of groups) {
    const members = data.nodes.filter((n) => n.group === g).map((n) => n.id);
    const memberSet = new Set(members);
    const internalLinks = data.links.filter(
      (l) => memberSet.has(l.source) && memberSet.has(l.target),
    );
    const deg = new Map(members.map((id) => [id, 0]));
    for (const l of internalLinks) {
      deg.set(l.source, (deg.get(l.source) || 0) + 1);
      deg.set(l.target, (deg.get(l.target) || 0) + 1);
    }
    const coreId = pickCoreId(members, deg);
    coreByGroup.set(g, coreId);
    const meta = nodeById.get(coreId);
    aggregateNodes.push({
      id: `agg-g${g}`,
      aggregateGroup: g,
      coreId,
      memberCount: members.length,
      linkCount: internalLinks.length,
      isAggregate: true,
      group: meta?.group ?? g,
    });
  }

  const aggregateLinks = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const g1 = groups[i];
      const g2 = groups[j];
      const c1 = coreByGroup.get(g1);
      const c2 = coreByGroup.get(g2);
      if (c1 === c2) continue;
      const cnt = data.links.filter(
        (l) =>
          (l.source === c1 && l.target === c2) ||
          (l.source === c2 && l.target === c1),
      ).length;
      if (cnt > 0) {
        aggregateLinks.push({
          source: `agg-g${g1}`,
          target: `agg-g${g2}`,
          value: cnt,
        });
      }
    }
  }

  return { nodes: aggregateNodes, links: aggregateLinks };
}

export function getCoreByGroupMap() {
  return new Map(
    buildAggregateGraph().nodes.map((n) => [n.aggregateGroup, n.coreId]),
  );
}

export function buildExpandedCombinedMulti(expandedSet) {
  const base = buildAggregateGraph();
  const aggId = (g) => `agg-g${g}`;

  const aggNodes = base.nodes.filter((n) => !expandedSet.has(n.aggregateGroup));
  const members = data.nodes
    .filter((n) => expandedSet.has(n.group))
    .map((d) => ({ ...d }));
  const memberIds = new Set(members.map((m) => m.id));

  const aggAggLinks = base.links
    .filter((l) => {
      const s = linkEndpointId(l.source);
      const t = linkEndpointId(l.target);
      for (const g of expandedSet) {
        if (s === aggId(g) || t === aggId(g)) return false;
      }
      return true;
    })
    .map((l) => ({ ...l }));

  const memberMemberLinks = data.links
    .filter((l) => memberIds.has(l.source) && memberIds.has(l.target))
    .map((l) => ({ ...l }));

  const crossBest = new Map();
  for (const l of data.links) {
    const sIn = memberIds.has(l.source);
    const tIn = memberIds.has(l.target);
    if (sIn === tIn) continue;
    const u = sIn ? l.source : l.target;
    const v = sIn ? l.target : l.source;
    const vMeta = data.nodes.find((n) => n.id === v);
    if (!vMeta || expandedSet.has(vMeta.group)) continue;
    const targetAgg = aggId(vMeta.group);
    if (!aggNodes.some((n) => n.id === targetAgg)) continue;
    const key = `${u}\0${targetAgg}`;
    const prev = crossBest.get(key);
    if (!prev || l.value > prev.value) {
      crossBest.set(key, { source: u, target: targetAgg, value: l.value });
    }
  }
  const crossLinks = [...crossBest.values()].map((l) => ({ ...l }));

  return {
    nodes: [...aggNodes, ...members],
    links: [...aggAggLinks, ...memberMemberLinks, ...crossLinks],
  };
}
