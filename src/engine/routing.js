// Shortest path over the walking network with costs per mobility group. Runs in the
// browser when the routing server cannot be reached. All geometry is in local metres.
//
// network.nodes: [[x, y], …]
// network.edges: { a, b, c: line, l: length, dir: 0 both ways | 1 only a→b | -1 only b→a, … }
import { projectOnSegment } from '../lib/geo.js';
import { directedSlope, edgeAllowed, edgeCost, edgeViolations } from './costs.js';
import { Heap } from './heap.js';
import { hasRestrictions, relaxationTiers, resolveOptions } from './profiles.js';

// Search radius around start and destination, widened only if nothing is found: a point
// inside a building site still gets a route. Same steps as the server (engine.py).
const SNAP_STEPS = [50, 300, 1500, 5000];
const TINY = 1e-12;

// For every node the edges that may be walked from it: [neighbour, edge index, forward].
export function buildAdjacency({ nodes, edges }) {
  const adjacency = nodes.map(() => []);
  edges.forEach((edge, index) => {
    if (edge.dir !== -1) adjacency[edge.a].push([edge.b, index, true]);
    if (edge.dir !== 1) adjacency[edge.b].push([edge.a, index, false]);
  });
  return adjacency;
}

// Numbers the connected parts of the network that remain with these options, so that
// start and destination are never attached to two separate islands.
export function buildComponents({ nodes, edges }, options = {}) {
  const resolved = resolveOptions(options);
  const neighbours = nodes.map(() => []);
  for (const edge of edges) {
    if (!edgeAllowed(edge, resolved)) continue;
    neighbours[edge.a].push(edge.b);
    neighbours[edge.b].push(edge.a);
  }
  const component = new Int32Array(nodes.length).fill(-1);
  let count = 0;
  for (let start = 0; start < nodes.length; start++) {
    if (component[start] >= 0 || !neighbours[start].length) continue;
    const stack = [start];
    component[start] = count;
    while (stack.length)
      for (const next of neighbours[stack.pop()])
        if (component[next] < 0) {
          component[next] = count;
          stack.push(next);
        }
    count++;
  }
  return component;
}

function edgesNear(network, [x, y], radius) {
  const { snapIndex, snapGrid } = network;
  if (!snapIndex || !snapGrid) return network.edges.keys();
  const reach = Math.ceil(radius / snapGrid) + 1;
  const column = Math.floor(x / snapGrid);
  const row = Math.floor(y / snapGrid);
  const found = new Set();
  for (let i = column - reach; i <= column + reach; i++)
    for (let j = row - reach; j <= row + reach; j++)
      for (const index of snapIndex[`${i}_${j}`] ?? []) found.add(index);
  return found.size ? found : network.edges.keys();
}

// Closest usable edge in each connected part of the network.
function snapByComponent(network, point, components, options) {
  const best = new Map();
  for (const index of edgesNear(network, point, options.maxSnap)) {
    const edge = network.edges[index];
    const component = components[edge.a];
    if (component < 0 || !edgeAllowed(edge, options)) continue;
    const snap = projectOnSegment(point, edge.c[0], edge.c.at(-1));
    if (snap.distance > options.maxSnap) continue;
    if (!(snap.distance >= best.get(component)?.distance)) best.set(component, { index, ...snap });
  }
  return best;
}

// Start and destination on the same part of the network, closest pair first.
function snapPair(network, start, end, components, options) {
  const starts = snapByComponent(network, start, components, options);
  const ends = snapByComponent(network, end, components, options);
  let pair = null;
  for (const [component, from] of starts) {
    const to = ends.get(component);
    if (!to) continue;
    const distance = from.distance + to.distance;
    if (!pair || distance < pair.distance) pair = { from, to, distance };
  }
  return pair;
}

export function findRoute(network, adjacency, shades, start, end, requested = {}) {
  const options = { maxSnap: 30, ...resolveOptions(requested) };
  const components = options.components ?? buildComponents(network, options);
  const pair = snapPair(network, start, end, components, options);
  if (!pair) {
    if (!hasRestrictions(options)) return { error: 'outside' };
    network.allComponents ??= buildComponents(network);
    const reachable = snapPair(network, start, end, network.allComponents, { maxSnap: options.maxSnap });
    return { error: reachable ? 'profileBlocked' : 'outside' };
  }

  const { from, to } = pair;
  const { nodes, edges } = network;
  const usable = (index, forward) =>
    edges[index].dir !== (forward ? -1 : 1) && !edgeViolations(edges[index], forward, options).length;
  const costOf = ({ index, forward, t0, t1 }) =>
    edges[index].l * Math.abs(t1 - t0) * edgeCost(edges[index], options, shades[index] || 0, forward);

  let best = Infinity;
  let direct = null;
  if (from.index === to.index) {
    const forward = to.fraction >= from.fraction;
    if (usable(from.index, forward)) {
      direct = {
        index: from.index,
        forward,
        t0: from.fraction,
        t1: to.fraction,
        line: [from.point, to.point],
      };
      if (edges[from.index].l * Math.abs(to.fraction - from.fraction) < 0.01) return { error: 'same' };
      best = costOf(direct);
    }
  }

  // The first and last pieces run from the snapped point to the ends of its edge.
  const firstPiece = new Map();
  const lastPiece = new Map();
  const cost = new Float64Array(nodes.length).fill(Infinity);
  const cameFrom = new Int32Array(nodes.length).fill(-1);
  const cameBy = new Int32Array(nodes.length).fill(-1);
  const heap = new Heap();

  const leave = (node, piece) => {
    const value = costOf(piece);
    if (value >= cost[node]) return;
    cost[node] = value;
    firstPiece.set(node, piece);
    heap.push([value, node]);
  };
  const arrive = (node, piece) => {
    const value = costOf(piece);
    if (!(value >= lastPiece.get(node)?.cost)) lastPiece.set(node, { cost: value, piece });
  };
  const { index: first, fraction: t0 } = from;
  const { index: last, fraction: t1 } = to;
  const a = edges[first];
  const b = edges[last];
  if (t0 < TINY || usable(first, false))
    leave(a.a, { index: first, forward: false, t0, t1: 0, line: [from.point, nodes[a.a]] });
  if (1 - t0 < TINY || usable(first, true))
    leave(a.b, { index: first, forward: true, t0, t1: 1, line: [from.point, nodes[a.b]] });
  if (t1 < TINY || usable(last, true))
    arrive(b.a, { index: last, forward: true, t0: 0, t1, line: [nodes[b.a], to.point] });
  if (1 - t1 < TINY || usable(last, false))
    arrive(b.b, { index: last, forward: false, t0: 1, t1, line: [nodes[b.b], to.point] });

  let target = -1;
  while (heap.size) {
    const [value, node] = heap.pop();
    if (value !== cost[node]) continue;
    if (value >= best) break;
    const final = lastPiece.get(node);
    if (final && value + final.cost < best) {
      best = value + final.cost;
      target = node;
    }
    for (const [next, index, forward] of adjacency[node]) {
      if (edgeViolations(edges[index], forward, options).length) continue;
      const total = value + edges[index].l * edgeCost(edges[index], options, shades[index] || 0, forward);
      if (total >= cost[next]) continue;
      cost[next] = total;
      cameFrom[next] = node;
      cameBy[next] = index;
      heap.push([total, next]);
    }
  }

  let pieces;
  if (target < 0) {
    if (!direct) return { error: hasRestrictions(options) ? 'profileBlocked' : 'disconnected' };
    pieces = [direct];
  } else {
    pieces = [lastPiece.get(target).piece];
    let node = target;
    while (cameFrom[node] >= 0) {
      const index = cameBy[node];
      const forward = edges[index].b === node;
      const line = forward ? edges[index].c : edges[index].c.toReversed();
      pieces.unshift({ index, forward, t0: forward ? 0 : 1, t1: forward ? 1 : 0, line });
      node = cameFrom[node];
    }
    pieces.unshift(firstPiece.get(node));
  }
  return {
    ...describe(network, shades, pieces, options),
    snaps: [from.point, to.point],
    snapDistances: [from.distance, to.distance],
  };
}

// Length, walking time, shade, heights and data coverage of a finished route.
function describe({ edges }, shades, pieces, options) {
  let length = 0;
  let shaded = 0;
  let ascent = 0;
  let descent = 0;
  let steps = 0;
  let escalators = 0;
  let heightsComplete = true;
  const coords = [];
  const profile = [];
  const known = { surface: 0, slope: 0, wheelchair: 0 };
  let poorSurface = 0;

  for (const { index, forward, t0, t1, line } of pieces) {
    const edge = edges[index];
    const metres = edge.l * Math.abs(t1 - t0);
    if (Number.isFinite(edge.z0) && Number.isFinite(edge.z1)) {
      const rise = edge.z1 - edge.z0;
      profile.push([length, edge.z0 + rise * t0], [length + metres, edge.z0 + rise * t1]);
      ascent += Math.max(0, rise * (t1 - t0));
      descent += Math.max(0, rise * (t0 - t1));
    } else heightsComplete = false;
    length += metres;
    shaded += metres * shades[index];
    if (metres > 0.01) {
      steps += Number(edge.steps);
      escalators += Number(edge.escalator);
    }
    if (edge.surface) known.surface += metres;
    if (edge.surface === 3) poorSurface += metres;
    if (edge.wheelchair) known.wheelchair += metres;
    if (directedSlope(edge, forward) !== null) known.slope += metres;
    for (const point of line)
      if (!coords.length || Math.hypot(coords.at(-1)[0] - point[0], coords.at(-1)[1] - point[1]) > 0.001)
        coords.push(point);
  }

  const share = (metres) => (length ? metres / length : 0);
  const speed = Math.max(1, options.speedMpm ?? 75);
  const minutesPerMetreUp = (options.ascentMinutesPer10m ?? 1) / 10;
  return {
    pieces,
    coords,
    length,
    steps,
    escalators,
    shade: share(shaded),
    profile: heightsComplete ? profile : [],
    ascent: heightsComplete ? ascent : null,
    descent: heightsComplete ? descent : null,
    minutes: heightsComplete ? Math.ceil(length / speed + ascent * minutesPerMetreUp) : null,
    poorSurface: share(poorSurface),
    known: { surface: share(known.surface), slope: share(known.slope), wheelchair: share(known.wheelchair) },
    avoidWheelchairNo: Boolean(options.avoidWheelchairNo),
  };
}

// Best route for a mobility group. Requirements are relaxed step by step before the search
// radius grows, and every piece that breaks an original requirement is listed as a warning.
// componentsFor(options) may return cached components for the same options.
export function findBestRoute(network, adjacency, shades, start, end, options = {}, componentsFor) {
  const tiers = relaxationTiers(options);
  const [{ options: wanted }] = tiers;
  let failure = { error: 'outside' };
  for (const maxSnap of SNAP_STEPS)
    for (const tier of tiers) {
      const candidate = { ...tier.options, maxSnap };
      candidate.components = componentsFor?.(candidate);
      const route = findRoute(network, adjacency, shades, start, end, candidate);
      if (route.error === 'same') return { route, options: candidate };
      if (route.error) {
        if (maxSnap === SNAP_STEPS[0] || route.error !== 'outside') failure = route;
        if (route.error === 'profileBlocked') continue;
        break;
      }
      route.relaxed = tier.relaxed;
      route.warnings = route.pieces.flatMap(({ index, forward, line }) => {
        const edge = network.edges[index];
        const reasons = edgeViolations(edge, forward, wanted);
        const slope = directedSlope(edge, forward);
        if (!reasons.length) return [];
        return [
          { coords: line, reasons, slope: slope === null ? null : Math.abs(slope), limit: wanted.maxSlope },
        ];
      });
      return { route, options: candidate };
    }
  return { route: failure, options: { ...wanted, maxSnap: SNAP_STEPS.at(-1) } };
}
