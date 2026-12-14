/**
 * Solid rock: keep the ship outside terrain masses so landings and hull hits
 * have something to bump into.
 */
import {
  containAgainstOpenings,
  throughOpening,
  type FrameOpening,
} from "./exit-zone";
import {
  BREAK_SPEED,
  applyTraction,
  chartFaded,
  FIXED_DT,
  GRAVITY,
  MASS_HIT_SPEED,
  SHIP_R,
  TRACTION_MIN_NY,
  hullLogicalRadii,
  motionOf,
  worldFor,
  type MotionScale,
  fromSvgPoint,
  isSlopedStep,
  launchVelocity,
  ledgeById,
  ledgesFor,
  step,
  type Aim,
  type AimMode,
  type Body,
  type Ledge,
  type RegionId,
  type StepPolicy,
} from "./sim";
import { insideMass, massesFor, type Mass, type Point } from "./terrain";

export { MASS_BUMP_SPEED, MASS_HIT_SPEED } from "./sim";

/** Maximum simulated frames for the live trajectory preview (10 s at 60 Hz). */
const CHART_SOLID_FRAMES = 600;
/** Squared logical travel per frame below which an unseated preview counts as stalled on rock. */
const CHART_STALL_STEP_SQ = 0.25;
/** Consecutive stalled frames before terminating a rock-wedged preview. */
const CHART_STALL_LIMIT = 6;

export interface LogicalMass {
  id: string;
  outline: Point[];
}

interface PreparedMass {
  id: string;
  outline: readonly Point[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  ax: Float64Array;
  ay: Float64Array;
  dx: Float64Array;
  dy: Float64Array;
  invLenSq: Float64Array;
  nx: Float64Array;
  ny: Float64Array;
  edgeCount: number;
}

const logicalCache = new WeakMap<readonly Mass[], readonly LogicalMass[]>();
const preparedMassCache = new WeakMap<LogicalMass, PreparedMass>();
const preparedListCache = new WeakMap<
  readonly LogicalMass[],
  readonly PreparedMass[]
>();

function prepareMass(mass: LogicalMass): PreparedMass {
  const hit = preparedMassCache.get(mass);
  if (hit) return hit;

  const ring = mass.outline;
  const n = ring.length;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const axArr: number[] = [];
  const ayArr: number[] = [];
  const dxArr: number[] = [];
  const dyArr: number[] = [];
  const invLenSqArr: number[] = [];
  const nxArr: number[] = [];
  const nyArr: number[] = [];

  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.y > maxY) maxY = a.y;

    const b = ring[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-12) continue;

    const len = Math.sqrt(lenSq);
    let nx = -dy / len;
    let ny = dx / len;
    const probe = {
      x: a.x + dx * 0.5 + nx * 0.05,
      y: a.y + dy * 0.5 + ny * 0.05,
    };
    if (insideMass(probe, mass)) {
      nx = -nx;
      ny = -ny;
    }

    axArr.push(a.x);
    ayArr.push(a.y);
    dxArr.push(dx);
    dyArr.push(dy);
    invLenSqArr.push(1 / lenSq);
    nxArr.push(nx);
    nyArr.push(ny);
  }

  const prepared: PreparedMass = {
    id: mass.id,
    outline: ring,
    minX,
    minY,
    maxX,
    maxY,
    ax: Float64Array.from(axArr),
    ay: Float64Array.from(ayArr),
    dx: Float64Array.from(dxArr),
    dy: Float64Array.from(dyArr),
    invLenSq: Float64Array.from(invLenSqArr),
    nx: Float64Array.from(nxArr),
    ny: Float64Array.from(nyArr),
    edgeCount: axArr.length,
  };
  preparedMassCache.set(mass, prepared);
  return prepared;
}

function preparedList(masses: readonly LogicalMass[]): readonly PreparedMass[] {
  let cached = preparedListCache.get(masses);
  if (cached) return cached;
  cached = masses.map(prepareMass);
  preparedListCache.set(masses, cached);
  return cached;
}

function logicalMasses(regionId: RegionId): readonly LogicalMass[] {
  const view = massesFor(regionId);
  let cached = logicalCache.get(view);
  if (cached) return cached;
  cached = view.map((mass) => ({
    id: mass.id,
    outline: mass.outline.map((point) =>
      fromSvgPoint(point.x, point.y, regionId),
    ),
  }));
  logicalCache.set(view, cached);
  return cached;
}

/** Drawn hull: a rounded rect, radius `ry`, reaching `rx` to either side. */
export interface HullRadii {
  rx: number;
  ry: number;
}

const CIRCLE: HullRadii = { rx: SHIP_R, ry: SHIP_R };

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Closest points on two segments. */
function closestSegSeg(
  a0x: number,
  a0y: number,
  a1x: number,
  a1y: number,
  b0x: number,
  b0y: number,
  b1x: number,
  b1y: number,
): { ax: number; ay: number; bx: number; by: number } {
  const d1x = a1x - a0x;
  const d1y = a1y - a0y;
  const d2x = b1x - b0x;
  const d2y = b1y - b0y;
  const rx = a0x - b0x;
  const ry = a0y - b0y;
  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const f = d2x * rx + d2y * ry;
  let s: number;
  let t: number;
  if (a <= 1e-8 && e <= 1e-8) {
    return { ax: a0x, ay: a0y, bx: b0x, by: b0y };
  }
  if (a <= 1e-8) {
    s = 0;
    t = clamp01(f / e);
  } else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-8) {
      t = 0;
      s = clamp01(-c / a);
    } else {
      const b = d1x * d2x + d1y * d2y;
      const denom = a * e - b * b;
      s = denom > 1e-8 ? clamp01((b * f - c * e) / denom) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  return {
    ax: a0x + d1x * s,
    ay: a0y + d1y * s,
    bx: b0x + d2x * t,
    by: b0y + d2y * t,
  };
}

function resolveOne(
  body: Body,
  prep: PreparedMass,
  motion: MotionScale,
  radii: HullRadii,
): { body: Body; hit: boolean; into: number; resolved: boolean } {
  const cx = body.x;
  const cy = body.y;
  const reach = radii.rx;
  const radius = radii.ry;
  if (
    prep.edgeCount === 0 ||
    cx < prep.minX - reach ||
    cx > prep.maxX + reach ||
    cy < prep.minY - radius ||
    cy > prep.maxY + radius
  ) {
    return { body, hit: false, into: 0, resolved: false };
  }

  // The art is a rounded rect: a circle of radius `ry` swept across `rx`.
  const spine = Math.max(0, reach - radius);
  const s0x = cx - spine;
  const s1x = cx + spine;
  let bestDistSq = Infinity;
  let bestSx = cx;
  let bestSy = cy;
  let bestPx = cx;
  let bestPy = cy;
  let bestNx = 0;
  let bestNy = 1;
  const { ax, ay, dx, dy, nx, ny, edgeCount } = prep;

  for (let i = 0; i < edgeCount; i++) {
    const hit = closestSegSeg(
      s0x,
      cy,
      s1x,
      cy,
      ax[i]!,
      ay[i]!,
      ax[i]! + dx[i]!,
      ay[i]! + dy[i]!,
    );
    const ox = hit.ax - hit.bx;
    const oy = hit.ay - hit.by;
    const distSq = ox * ox + oy * oy;
    if (distSq >= bestDistSq) continue;
    bestDistSq = distSq;
    bestSx = hit.ax;
    bestSy = hit.ay;
    bestPx = hit.bx;
    bestPy = hit.by;
    bestNx = nx[i]!;
    bestNy = ny[i]!;
  }

  const dist = Math.sqrt(bestDistSq);
  // The nearest point on the hull's centerline. If that point is inside,
  // the whole contact is buried; a nearer outside point is handled as a graze.
  const inside = insideMass({ x: bestSx, y: bestSy }, prep);
  const touchLimit = radius - 0.01;
  if (dist >= touchLimit && !inside) {
    return { body, hit: false, into: 0, resolved: false };
  }

  let sepX = bestSx - bestPx;
  let sepY = bestSy - bestPy;
  const sepLen = Math.hypot(sepX, sepY);
  if (sepLen > 1e-6) {
    sepX /= sepLen;
    sepY /= sepLen;
  } else {
    sepX = bestNx;
    sepY = bestNy;
  }
  // Outside, the vector from the wall to the spine already points out.
  // Inside, it points deeper, so flip it to the rock's outward normal.
  if (inside && sepX * bestNx + sepY * bestNy < 0) {
    sepX = -sepX;
    sepY = -sepY;
  }
  const push = inside ? dist + radius : radius - dist;
  let x = cx + sepX * push;
  let y = cy + sepY * push;
  // Speed into the rock (positive = driving into the wall).
  const into = Math.max(0, -(body.vx * sepX + body.vy * sepY));
  // Kill inward velocity; keep tangential slide.
  const vn = body.vx * sepX + body.vy * sepY;
  let vx = body.vx;
  let vy = body.vy;
  if (vn < 0) {
    vx -= vn * sepX;
    vy -= vn * sepY;
    // Traction on ground-like surfaces: brake the slide by the normal impulse.
    ({ vx, vy } = applyTraction(vx, vy, sepX, sepY, -vn));
    // Gripped on a slope: lift straight up onto the surface instead of along
    // its normal, which would creep the ship downhill a little every frame.
    if (
      sepY >= TRACTION_MIN_NY &&
      sepY < 1 - 1e-9 &&
      vx * vx + vy * vy < 1e-9
    ) {
      x = cx;
      y = cy + (y - cy) / sepY;
    }
  }
  bestNx = sepX;
  bestNy = sepY;
  // Clear resting if the rock shoved us; impact HP only on hard contact speed.
  // `into` is reported in portrait-logical units so MASS_HIT_SPEED still applies
  // after a wide level's velocities have been stretched.
  const weight = Math.hypot(bestNx * motion.x, bestNy * motion.y) || 1;
  const intoPortrait = into / weight;
  return {
    body: { x, y, vx, vy, restingOn: null },
    hit: intoPortrait >= MASS_HIT_SPEED,
    into: intoPortrait,
    resolved: true,
  };
}

/**
 * Push the ship out of every rock mass for this region.
 * `hit` is true when an impact should cost hull (hard contact).
 * `into` is the strongest inward speed seen this resolve (for soft bumps).
 */
export function resolveMasses(
  body: Body,
  regionId: RegionId,
  from?: { x: number; y: number },
): { body: Body; hit: boolean; massId: string | null; into: number } {
  return resolvePreparedMasses(
    body,
    preparedList(logicalMasses(regionId)),
    motionOf(regionId),
    hullLogicalRadii(regionId),
    from,
  );
}

/**
 * Same push-out against masses the caller supplies (logical space, +y up).
 * The level editor's playtest uses this so authored rock never touches the
 * region registry.
 */
export function resolveMassesAgainst(
  body: Body,
  masses: readonly LogicalMass[],
  motion: MotionScale = { x: 1, y: 1 },
  radii: HullRadii = CIRCLE,
  from?: { x: number; y: number },
): { body: Body; hit: boolean; massId: string | null; into: number } {
  return resolvePreparedMasses(body, preparedList(masses), motion, radii, from);
}

/** Clearance from the drawn hull to rock. 0 when the hull centerline is inside. */
function hullGap(
  body: Body,
  prepared: readonly PreparedMass[],
  radii: HullRadii,
): number {
  const spine = Math.max(0, radii.rx - radii.ry);
  let best = Infinity;
  for (let m = 0; m < prepared.length; m++) {
    const prep = prepared[m]!;
    if (
      body.x < prep.minX - radii.rx ||
      body.x > prep.maxX + radii.rx ||
      body.y < prep.minY - radii.ry ||
      body.y > prep.maxY + radii.ry
    ) {
      continue;
    }
    if (
      insideMass(body, prep) ||
      insideMass({ x: body.x - spine, y: body.y }, prep) ||
      insideMass({ x: body.x + spine, y: body.y }, prep)
    ) {
      return 0;
    }
    const { ax, ay, dx, dy, edgeCount } = prep;
    for (let i = 0; i < edgeCount; i++) {
      const hit = closestSegSeg(
        body.x - spine,
        body.y,
        body.x + spine,
        body.y,
        ax[i]!,
        ay[i]!,
        ax[i]! + dx[i]!,
        ay[i]! + dy[i]!,
      );
      const gap = Math.hypot(hit.ax - hit.bx, hit.ay - hit.by);
      if (gap < best) best = gap;
    }
  }
  return best;
}

function pushOut(
  body: Body,
  prepared: readonly PreparedMass[],
  motion: MotionScale,
  radii: HullRadii,
): { body: Body; hit: boolean; massId: string | null; into: number } {
  let current = body;
  let hit = false;
  let massId: string | null = null;
  let bestInto = 0;
  // A few passes so corners of overlapping masses settle.
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (let i = 0; i < prepared.length; i++) {
      const mass = prepared[i]!;
      const result = resolveOne(current, mass, motion, radii);
      if (!result.resolved) continue;
      current = result.body;
      moved = true;
      if (result.into > bestInto) {
        bestInto = result.into;
        massId = mass.id;
      }
      if (result.hit) hit = true;
    }
    if (!moved) break;
  }
  return { body: current, hit, massId: hit ? massId : null, into: bestInto };
}

function resolvePreparedMasses(
  body: Body,
  prepared: readonly PreparedMass[],
  motion: MotionScale,
  radii: HullRadii = CIRCLE,
  from?: { x: number; y: number },
): { body: Body; hit: boolean; massId: string | null; into: number } {
  const direct = pushOut(body, prepared, motion, radii);
  if (!from) return direct;
  const travel = Math.hypot(body.x - from.x, body.y - from.y);
  if (travel < 1e-4) return direct;
  // Step along the move so a gap smaller than the hull stops the ship
  // instead of letting one frame pop the center out the far side.
  const steps = Math.min(12, Math.max(1, Math.ceil(travel / (radii.ry * 0.5))));
  const fit = radii.ry - 0.75;
  const start = { ...body, x: from.x, y: from.y };
  if (hullGap(start, prepared, radii) < fit) return direct;
  const dirX = body.x - from.x;
  const dirY = body.y - from.y;
  let safe = pushOut(start, prepared, motion, radii);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sample = {
      ...body,
      x: from.x + dirX * t,
      y: from.y + dirY * t,
    };
    const pushed = pushOut(sample, prepared, motion, radii);
    const progress =
      (pushed.body.x - from.x) * dirX + (pushed.body.y - from.y) * dirY;
    const sampleProgress = t * travel * travel;
    // A push that lands further along the move than this sample popped through.
    const leaked = progress > sampleProgress + radii.ry * travel;
    if (leaked || hullGap(pushed.body, prepared, radii) < fit) {
      return {
        ...safe,
        body: { ...safe.body, vx: 0, vy: 0 },
        hit: safe.hit || pushed.hit,
        into: Math.max(safe.into, pushed.into),
        massId: pushed.massId ?? safe.massId,
      };
    }
    safe = pushed;
  }
  return safe;
}

/** Test helper: view-space mass still available for drawing checks. */
export function massIdsFor(regionId: RegionId): readonly string[] {
  return massesFor(regionId).map((mass: Mass) => mass.id);
}

/**
 * One sim frame with solid rock. Flat ledge seats skip mass pushes.
 */
export function stepSolid(
  body: Body,
  ledges: readonly Ledge[],
  dt: number,
  regionId: RegionId,
  gravity = GRAVITY,
  policy: StepPolicy = { breakSpeed: BREAK_SPEED, catchBands: false },
): { body: Body; landedId: string | null; massHit: boolean } {
  const result = step(body, ledges, dt, gravity, policy, motionOf(regionId));
  const seat = ledgeById(ledges, result.body.restingOn);
  if (result.body.restingOn && !isSlopedStep(seat)) {
    return { body: result.body, landedId: result.landedId, massHit: false };
  }
  const solid = resolveMasses(result.body, regionId, body);
  return {
    body: solid.body,
    landedId: result.landedId,
    massHit: solid.hit,
  };
}

/**
 * Side-effect-free fractional sub-step (`0 < dt < FIXED_DT`) matching live
 * `tickSim` (ledges + rock + sealed openings) so slow-mo Anachrometer renders
 * smoothly at display rate without mutating authoritative fixed-step state.
 */
export function previewSubstepSolid(
  body: Body,
  ledges: readonly Ledge[],
  dt: number,
  regionId: RegionId,
  openings: readonly FrameOpening[] = [],
  policy: StepPolicy = { breakSpeed: BREAK_SPEED, catchBands: false },
): Body {
  if (dt <= 1e-6) return body;
  const result = step(body, ledges, Math.min(dt, FIXED_DT), GRAVITY, policy, motionOf(regionId));
  let next = result.body;
  const seat = ledgeById(ledges, next.restingOn);
  if (!next.restingOn || isSlopedStep(seat)) {
    next = resolveMasses(next, regionId, body).body;
    if (openings.length > 0) {
      next = containAgainstOpenings(next, openings, worldFor(regionId)).body;
    }
  }
  return next;
}

/** Shot preview that respects solid rock and optional sealed level borders. */
export function chartShotSolid(
  regionId: RegionId,
  body: Body,
  aim: Aim,
  inset = 0,
  mode: AimMode = regionId === "launch" ? "vertical" : "free",
  openings?: readonly FrameOpening[],
): {
  points: { x: number; y: number }[];
  apex: { x: number; y: number } | null;
  landedOn: string | null;
} {
  const home = body.restingOn ?? "";
  const velocity = launchVelocity(regionId, home, aim, inset, mode);
  let current: Body = { ...body, ...velocity, restingOn: null };
  const ledges = ledgesFor(regionId);
  const prepared = preparedList(logicalMasses(regionId));
  const radii = hullLogicalRadii(regionId);
  const hasOpenings = Boolean(openings && openings.length > 0);
  const world = worldFor(regionId);
  const motion = motionOf(regionId);
  const policy: StepPolicy = { breakSpeed: BREAK_SPEED, catchBands: true };
  const points = [{ x: body.x, y: body.y }];
  let apex: { x: number; y: number } | null = { x: current.x, y: current.y };
  let landedOn: string | null = null;
  let stillFrames = 0;
  let length = 0;
  let apexLength = 0;

  for (let frame = 0; frame < CHART_SOLID_FRAMES && !landedOn; frame++) {
    const prevX = current.x;
    const prevY = current.y;
    const result = step(current, ledges, FIXED_DT, GRAVITY, policy, motion);
    let next = result.body;
    const seat = ledgeById(ledges, next.restingOn);
    if (!next.restingOn || isSlopedStep(seat)) {
      next = resolvePreparedMasses(next, prepared, motion, radii, {
        x: prevX,
        y: prevY,
      }).body;
      if (hasOpenings && openings) {
        next = containAgainstOpenings(next, openings, world).body;
      }
    }
    current = next;

    if (frame % 2 === 0) points.push({ x: current.x, y: current.y });
    length += Math.hypot(current.x - prevX, current.y - prevY);
    if (!apex || current.y >= apex.y) {
      apex = { x: current.x, y: current.y };
      apexLength = length;
    }
    if (chartFaded(current.vy, length, apexLength, motion.y)) {
      points.push({ x: current.x, y: current.y });
      break;
    }

    if (hasOpenings && openings) {
      let exited = false;
      for (let i = 0; i < openings.length; i++) {
        const op = openings[i]!;
        if (throughOpening(op, current, world)) {
          exited = true;
          break;
        }
      }
      if (exited) {
        points.push({ x: current.x, y: current.y });
        break;
      }
    }

    if (
      current.y < -240 ||
      current.y > world.h + 240 ||
      current.x < -120 ||
      current.x > world.w + 120
    ) {
      break;
    }

    const moveDx = current.x - prevX;
    const moveDy = current.y - prevY;
    if (!current.restingOn && moveDx * moveDx + moveDy * moveDy < CHART_STALL_STEP_SQ) {
      stillFrames += 1;
      if (stillFrames >= CHART_STALL_LIMIT) {
        points.push({ x: current.x, y: current.y });
        break;
      }
    } else {
      stillFrames = 0;
    }

    if (isSlopedStep(seat)) continue;
    if (!result.landedId) continue;
    points.push({ x: current.x, y: current.y });
    if (!current.restingOn) continue;
    landedOn = result.landedId;
  }

  return { points, apex, landedOn };
}

/**
 * The highest rock surface directly below (x, y), in logical space, or null
 * over open sky. Used to plant an exit band under a Borealis.
 */
export function surfaceBelow(
  masses: readonly LogicalMass[],
  x: number,
  y: number,
): number | null {
  let best: number | null = null;
  for (const mass of masses) {
    const ring = mass.outline;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      if (a.x === b.x) continue;
      const lo = Math.min(a.x, b.x);
      const hi = Math.max(a.x, b.x);
      if (x < lo || x > hi) continue;
      const surface = a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
      if (surface > y) continue;
      if (best === null || surface > best) best = surface;
    }
  }
  return best;
}

/** Logical rock for a registered region (cached). */
export function logicalMassesFor(regionId: RegionId): readonly LogicalMass[] {
  return logicalMasses(regionId);
}
