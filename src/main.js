import * as d3 from 'd3';
import {
  chartDimensions,
  createAggregateRadiusScale,
  createGroupColorScale,
  forces as f,
  svgTheme,
} from './graphConfig.js';
import {
  buildAggregateGraph,
  buildExpandedCombinedMulti,
  getCoreByGroupMap,
  incidentLinkCounts,
  linkEndpointId,
  nodeLabelText,
} from './graphBuild.js';

const { width, height } = chartDimensions;
const color = createGroupColorScale();
const chartEl = document.getElementById('chart');

let simulation = null;
let hoveredNode = null;
const expandedGroups = new Set();

function stopSimulation() {
  if (simulation) {
    simulation.stop();
    simulation = null;
  }
}

function renderGraph() {
  stopSimulation();
  chartEl.replaceChildren();
  hoveredNode = null;

  if (expandedGroups.size === 0) {
    runForceGraph({ ...buildAggregateGraph(), mode: 'aggregate' });
  } else {
    runForceGraph({
      ...buildExpandedCombinedMulti(expandedGroups),
      mode: 'combined',
    });
  }
}

function runForceGraph({ nodes, links, mode }) {
  const isCombined = mode === 'combined';
  const svg = d3
    .create('svg')
    .attr('width', width)
    .attr('height', height)
    .attr('viewBox', [0, 0, width, height])
    .attr('style', 'max-width: 100%; height: auto;');

  const link = svg
    .append('g')
    .attr('stroke', svgTheme.linkStroke)
    .attr('stroke-opacity', svgTheme.linkStrokeOpacity)
    .selectAll()
    .data(links)
    .join('line')
    .attr('stroke-width', (d) => Math.sqrt(d.value));

  const nodeLayer = svg
    .append('g')
    .attr('stroke', f.defaultStroke)
    .attr('stroke-width', f.defaultStrokeWidth);

  const aggNodesForScale = nodes.filter((d) => d.isAggregate);
  const aggregateRadius =
    aggNodesForScale.length > 0
      ? createAggregateRadiusScale(aggNodesForScale)
      : null;

  const visualRadius = (d) =>
    d.isAggregate && aggregateRadius ? aggregateRadius(d.memberCount) : 5;

  const coreByGroupMap = getCoreByGroupMap();
  const isExpandedCoreNode = (d) =>
    isCombined &&
    !d.isAggregate &&
    expandedGroups.has(d.group) &&
    coreByGroupMap.get(d.group) === d.id;

  const node = nodeLayer
    .selectAll()
    .data(nodes)
    .join('circle')
    .attr('r', visualRadius)
    .attr('fill', (d) => color(d.group))
    .attr('stroke', (d) =>
      isExpandedCoreNode(d) ? f.coreStroke : f.defaultStroke,
    )
    .attr('stroke-width', (d) =>
      isExpandedCoreNode(d) ? f.coreStrokeWidth : f.defaultStrokeWidth,
    )
    .style('cursor', 'grab');

  node.append('title').text(nodeLabelText);

  const labelYOffset = (d) => visualRadius(d) + 8;

  const label = svg
    .append('text')
    .attr('text-anchor', 'middle')
    .attr('fill', svgTheme.labelFill)
    .attr('font-size', svgTheme.labelFontSize)
    .attr('font-family', 'system-ui, sans-serif')
    .attr('stroke', svgTheme.labelHaloStroke)
    .attr('stroke-width', svgTheme.labelHaloWidth)
    .attr('paint-order', 'stroke')
    .attr('pointer-events', 'none')
    .style('opacity', 0);

  node
    .on('pointerenter', (_, d) => {
      hoveredNode = d;
      label.text(nodeLabelText(d)).style('opacity', 1);
    })
    .on('pointerleave', () => {
      hoveredNode = null;
      label.style('opacity', 0);
    });

  const dragState = { moved: false, sx: 0, sy: 0 };

  const dragstarted = (event) => {
    if (!event.active) simulation.alphaTarget(0.3).restart();
    event.subject.fx = event.subject.x;
    event.subject.fy = event.subject.y;
  };

  const dragged = (event) => {
    event.subject.fx = event.x;
    event.subject.fy = event.y;
  };

  const dragended = (event) => {
    if (!event.active) simulation.alphaTarget(0);
    event.subject.fx = null;
    event.subject.fy = null;
  };

  node.call(
    d3
      .drag()
      .on('start', (event) => {
        dragState.moved = false;
        dragState.sx = event.x;
        dragState.sy = event.y;
        dragstarted(event);
      })
      .on('drag', (event) => {
        if (
          (event.x - dragState.sx) ** 2 + (event.y - dragState.sy) ** 2 >
          f.dragClickDistSq
        ) {
          dragState.moved = true;
        }
        dragged(event);
      })
      .on('end', (event, d) => {
        dragended(event);
        if (dragState.moved) return;
        if (d.isAggregate) {
          expandedGroups.add(d.aggregateGroup);
          renderGraph();
        } else if (
          isCombined &&
          expandedGroups.has(d.group) &&
          coreByGroupMap.get(d.group) === d.id
        ) {
          expandedGroups.delete(d.group);
          renderGraph();
        }
      }),
  );

  const ticked = () => {
    link
      .attr('x1', (d) => d.source.x)
      .attr('y1', (d) => d.source.y)
      .attr('x2', (d) => d.target.x)
      .attr('y2', (d) => d.target.y);
    node.attr('cx', (d) => d.x).attr('cy', (d) => d.y);
    if (hoveredNode) {
      label
        .attr('x', hoveredNode.x)
        .attr('y', hoveredNode.y - labelYOffset(hoveredNode))
        .text(nodeLabelText(hoveredNode));
    }
  };

  const linkIncident = incidentLinkCounts(links);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const endpointRadius = (end) => {
    const n =
      end && typeof end === 'object' && 'id' in end
        ? end
        : nodeById.get(linkEndpointId(end));
    return n ? visualRadius(n) : f.refR;
  };

  const linkForce = d3.forceLink(links).id((d) => d.id);
  linkForce.distance((d) => {
    const rs = endpointRadius(d.source);
    const rt = endpointRadius(d.target);
    const mr = f.memberRThreshold;
    const bothMembers = rs <= mr && rt <= mr;
    const hasAggregate = rs > mr || rt > mr;
    let pad = isCombined ? f.linkPadCombinedBase : f.linkPadAggregate;
    if (isCombined && bothMembers) pad = f.linkPadCombinedBothMembers;
    else if (isCombined && hasAggregate && !bothMembers) {
      pad = f.linkPadCombinedMemberAggregate;
    }
    return rs + rt + pad;
  });

  if (isCombined) {
    linkForce.strength((d) => {
      const sn =
        typeof d.source === 'object' && d.source?.id != null
          ? d.source
          : nodeById.get(d.source);
      const tn =
        typeof d.target === 'object' && d.target?.id != null
          ? d.target
          : nodeById.get(d.target);
      if (!sn || !tn) return f.linkStrengthDefault;
      const isMem = (x) => !x.isAggregate && expandedGroups.has(x.group);
      if (isMem(sn) && isMem(tn)) {
        return sn.group === tn.group
          ? f.linkStrengthSameGroup
          : f.linkStrengthCrossGroup;
      }
      return f.linkStrengthDefault;
    });
  }

  const charge = d3
    .forceManyBody()
    .strength((d) => {
      const r = visualRadius(d);
      const t = Math.max(0.45, r / f.refR);
      if (isCombined) {
        if (!d.isAggregate) {
          const scaled = Math.max(1.1, Math.min(1.5, t ** 0.85));
          const smallBoost = t < 0.55 ? 1.12 : 1;
          return -f.chargeCombinedMemberBase * scaled * smallBoost;
        }
        const scaled = Math.min(1.35, t ** 1.05);
        const inc = linkIncident.get(d.id) || 0;
        const iso = inc === 0 ? f.isolatedAggregateChargeFactor : 1;
        return -f.chargeCombinedAggregateBase * scaled * iso;
      }
      const scaled = Math.min(2.1, t ** 1.15);
      const smallBoost = t < 1 ? 1.12 : 1;
      let mag = f.chargeAggregateBase * scaled * smallBoost;
      if ((linkIncident.get(d.id) || 0) === 0) {
        mag *= f.isolatedAggregateChargeFactor;
      }
      return -mag;
    })
    .distanceMax(
      Math.min(width, height) *
        (isCombined ? f.distanceMaxCombined : f.distanceMaxAggregate),
    );

  const collide = d3
    .forceCollide()
    .radius((d) => {
      const pad =
        !d.isAggregate && isCombined
          ? f.collidePadMemberCombined
          : f.collidePadDefault;
      return visualRadius(d) + pad;
    })
    .iterations(
      isCombined ? f.collideIterationsCombined : f.collideIterationsDefault,
    );

  simulation = d3
    .forceSimulation(nodes)
    .force('link', linkForce)
    .force('charge', charge)
    .force('collide', collide)
    .force('center', d3.forceCenter(width / 2, height / 2))
    .on('tick', ticked);

  if (isCombined) {
    const expandedList = [...expandedGroups].sort((a, b) => a - b);
    const ringR = Math.min(width, height) * f.clusterRingFactor;
    const cx = new Map();
    const cy = new Map();
    expandedList.forEach((g, i) => {
      const angle = (2 * Math.PI * i) / expandedList.length - Math.PI / 2;
      cx.set(g, width / 2 + Math.cos(angle) * ringR);
      cy.set(g, height / 2 + Math.sin(angle) * ringR);
    });
    const cs = f.clusterStrength;
    const clusterX = (d) =>
      d.isAggregate || !expandedGroups.has(d.group)
        ? width / 2
        : (cx.get(d.group) ?? width / 2);
    const clusterY = (d) =>
      d.isAggregate || !expandedGroups.has(d.group)
        ? height / 2
        : (cy.get(d.group) ?? height / 2);
    const clusterStrengthFn = (d) =>
      d.isAggregate || !expandedGroups.has(d.group) ? 0 : cs;
    simulation
      .force('clusterX', d3.forceX(clusterX).strength(clusterStrengthFn))
      .force('clusterY', d3.forceY(clusterY).strength(clusterStrengthFn));
  }

  chartEl.append(svg.node());
}

if (import.meta.hot) {
  import.meta.hot.dispose(stopSimulation);
}

renderGraph();
