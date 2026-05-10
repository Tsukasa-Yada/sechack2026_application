import * as d3 from 'd3';

export const chartDimensions = {
  width: 928,
  height: 600,
};

export function createGroupColorScale() {
  return d3.scaleOrdinal(d3.schemeCategory10);
}

/** 集約ノード半径（memberCount に応じたスケール） */
export function createAggregateRadiusScale(aggNodes) {
  const counts = aggNodes.map((d) => d.memberCount);
  const cMin = d3.min(counts);
  const cMax = d3.max(counts);
  if (cMin === cMax) {
    return () => 20;
  }
  return d3.scaleSqrt().domain([cMin, cMax]).range([10, 34]);
}

export const forces = {
  refR: 12,
  linkPadAggregate: 24,
  linkPadCombinedBase: 28,
  linkPadCombinedBothMembers: 52,
  linkPadCombinedMemberAggregate: 46,
  memberRThreshold: 5.5,
  linkStrengthCrossGroup: 0.28,
  linkStrengthDefault: 0.82,
  linkStrengthSameGroup: 1,
  chargeCombinedMemberBase: 54,
  chargeCombinedAggregateBase: 7,
  chargeAggregateBase: 17.5,
  isolatedAggregateChargeFactor: 0.42,
  distanceMaxCombined: 0.68,
  distanceMaxAggregate: 0.52,
  collidePadMemberCombined: 6,
  collidePadDefault: 4,
  collideIterationsCombined: 4,
  collideIterationsDefault: 3,
  clusterRingFactor: 0.3,
  clusterStrength: 0.19,
  dragClickDistSq: 36,
  coreStroke: '#b71c1c',
  coreStrokeWidth: 3.5,
  defaultStroke: '#fff',
  defaultStrokeWidth: 1.5,
};

export const svgTheme = {
  linkStroke: '#999',
  linkStrokeOpacity: 0.6,
  labelFill: '#111',
  labelFontSize: 12,
  labelHaloStroke: '#fff',
  labelHaloWidth: 4,
};
