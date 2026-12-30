import type { Design } from './design';
import { heeledPoses, poseAt } from './heeled';
import { cosineSpace, fullness, halfBreadth, profileZ, sheerZ } from './hull';
import { lateralPlane } from './appendages';
import { clamp, deg, lerp, rad } from './math';
import { tallest } from './rig';
import { gzAt } from './stability';
import type { GzPoint, ReefStep } from './types';
import { KN } from './units';
import { breaking, type Conditions, elevation, G, initialPhases, type Wave, waveTrain } from './waves';

const RHO = 1025;
const AIR = 1.225;

/** Piecewise-linear lookup in [x, y] rows. */
const table = (rows: readonly (readonly [number, number])[], x: number): number => {
  for (let i = 1; i < rows.length; i++) {
    const [x1, y1] = rows[i];
    const [x0, y0] = rows[i - 1];
    if (x <= x1) return lerp(y0, y1, clamp((x - x0) / (x1 - x0), 0, 1));
  }
  return rows[rows.length - 1][1];
};

/** Lift and drag of a well-trimmed main and jib against apparent wind angle, degrees. */
const LIFT = [[0, 0], [18, 0.05], [27, 1.05], [38, 1.5], [60, 1.45], [90, 1.2], [120, 0.9], [150, 0.45], [180, 0]] as const;
const DRAG = [[0, 0.12], [27, 0.15], [38, 0.22], [60, 0.34], [90, 0.55], [120, 0.85], [150, 1.1], [180, 1.2]] as const;
/** Wave-making resistance as a fraction of weight against Froude number. */
const WAVE_MAKING = [[0, 0], [0.15, 0.0002], [0.25, 0.0014], [0.3, 0.0034], [0.35, 0.0085], [0.4, 0.02], [0.45, 0.045], [0.5, 0.068], [0.6, 0.095], [0.8, 0.12], [1.2, 0.16]] as const;

/**
 * Share of a breaking crest's momentum that reaches the hull. Set so that the default 12 m cruiser,
 * lying beam-on, rides breakers of 30 % of its length and is rolled over at 60 %: the rule from
 * the model tests that followed the 1979 Fastnet Race.
 */
const SLAM = 0.1;

/** Rig loads a mast with its usual spreaders survives, in multiples of the boat's righting moment at 30°. */
const MAST_RESERVE = 4;
/** Rudder angle limit and stall angle, radians. */
const HARD_OVER = rad(35);
const STALL = rad(18);
/** Companionway opening, m², and what still gets past closed washboards and vents. */
const HATCH = { open: 0.45, closed: 0.004 };
/** Electric bilge pump, kg/s. */
const PUMP = 1.4;

/** Lift coefficient of a rudder blade: linear up to the stall, then falling away. */
const bladeLift = (slope: number, angle: number) => {
  const a = Math.abs(angle);
  const lift = a < STALL ? a : STALL * Math.max(0.6, 1 - 1.2 * (a - STALL));
  return slope * lift * Math.sign(angle);
};

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Righting arm at any heel, radians, positive to starboard. */
const armAt = (curve: GzPoint[], heel: number) => {
  const h = wrap(heel);
  return Math.sign(h) * gzAt(curve, Math.abs(deg(h)));
};

export interface Readout {
  /** Way made since the start, m. */
  sailed: number;
  /** Knots. */
  speed: number;
  /** Degrees, positive to starboard. */
  heel: number;
  maxHeel: number;
  pitch: number;
  /** Half the recent pitch range, degrees. */
  pitchSwing: number;
  apparentWind: number;
  /** Apparent wind angle off the bow, degrees, 0 to 180. */
  apparentAngle: number;
  sails: string;
  /** Seconds between meeting crests; null when the boat runs with the waves. */
  encounter: number | null;
  /** Times the bow went under. */
  dips: number;
  capsized: boolean;
  /** Slams per minute since the conditions were set, and the hardest jolt at the bow, g. */
  slams: number;
  jolt: number;
  /** Rudder angle, degrees, positive when it turns the boat to starboard. */
  rudder: number;
  rudderWet: number;
  /** Heading minus ordered course, degrees, positive to starboard. */
  offCourse: number;
  broaches: number;
  /** Water inside the boat, kg. */
  water: number;
  /** Highest share of the mast's strength used in the last seconds. */
  mastLoad: number;
  dismasted: boolean;
  sunk: boolean;
}

/** Time-domain motion of one design in wind and waves. Strip theory for heave and pitch, the design's own GZ curve for roll. */
export class SeaTrial {
  readonly waves: Wave[];
  /** Forward / starboard speed through the water, m/s. */
  u = 0;
  v = 0;
  heave = 0;
  pitch = 0;
  roll = 0;
  /** Heading, radians; the helmsman steers it towards the ordered course. */
  course: number;
  /** Rudder angle, radians, positive when it turns the boat to starboard. */
  rudder = 0;
  /** Share of the rudder blades under water. */
  rudderWet = 1;
  /** Turns off course that the rudder could not stop. */
  broaches = 0;
  /** Slamming: number of blows, hardest jolt at the bow in g, and the jolt now. */
  slams = 0;
  maxJolt = 0;
  jolt = 0;
  /** Water inside, kg. */
  water = 0;
  dismasted = false;
  sunk = false;
  /** Share of the mast's strength in use; it breaks at 1. */
  mastLoad = 0;
  /** Apparent wind over the deck: speed m/s, and the side it blows towards (1 = starboard). */
  aws = 0;
  awa = 0;
  leeward = 1;
  /** Sails as set now. */
  reef: ReefStep;
  /** 1 = sheeted for full power, lower when the crew eases. */
  trim = 1;
  breaker = 0;
  dips = 0;
  capsizes = 0;
  maxHeel = 0;
  /** Way made through the water since the start, m. */
  sailed = 0;
  /** Position since the start, m: east, north. */
  east = 0;
  north = 0;
  /** Centre of gravity aft of the stem. */
  readonly xcg: number;
  /** Natural roll period, s. */
  readonly rollPeriod: number;

  private vHeave = 0;
  private vPitch = 0;
  private vRoll = 0;
  private time = 0;
  private yawRate = 0;
  private helmBias = 0;
  private settled = true;
  private since = 0;
  private struck = false;
  private hullAccel = 0;
  private mastPeak = 0;
  private windEast = 0;
  private windNorth = 0;
  private bowUnder = false;
  private capsized = false;
  private pitchHi = 0;
  private pitchLo = 0;
  private meanAws = 0;
  private meanHeel = 0;
  private readonly m;
  private readonly poses;

  constructor(private readonly d: Design, c: Conditions) {
    const { form, hydro, app, mass, rig, clr, stability, deck, hull } = d;
    const total = mass.total;
    const keelVolume = app.keelVolume;
    const xs = cosineSpace(0.002 * form.loa, form.loa, 22);
    const LEVELS = 28;
    const strips = xs.map((x, i) => {
      const dx = ((xs[i + 1] ?? x) - (xs[i - 1] ?? x)) / 2;
      const zk = profileZ(form, x);
      const zs = sheerZ(form, x);
      const step = (zs - zk) / LEVELS;
      const half = Array.from({ length: LEVELS + 1 }, (_, j) => halfBreadth(form, x, zk + j * step));
      const area = [0];
      for (let j = 1; j <= LEVELS; j++) area.push(area[j - 1] + (half[j - 1] + half[j]) * step);
      // Forward rise of the bottom: slams there also push the boat back.
      const rise = clamp((profileZ(form, Math.max(x - 0.02 * form.loa, 0)) - zk) / (0.02 * form.loa), -0.5, 0.5);
      return { x, dx, zk, step, area, half, rise, beam: 2 * halfBreadth(form, x, 0) };
    });
    const areaAt = (s: (typeof strips)[number], z: number) => {
      const t = clamp((z - s.zk) / s.step, 0, LEVELS);
      const j = Math.min(Math.floor(t), LEVELS - 1);
      return lerp(s.area[j], s.area[j + 1], t - j);
    };
    const v0 = strips.reduce((t, s) => t + areaAt(s, 0) * s.dx, 0);
    this.xcg = strips.reduce((t, s) => t + areaAt(s, 0) * s.dx * s.x, 0) / v0;
    // Small correction so that the coarse strips carry exactly the design weight.
    const buoyancy = (RHO * G * (total / RHO - keelVolume)) / v0;

    const added = strips.map((s) => RHO * (Math.PI / 8) * s.beam ** 2 * s.dx);
    const waterplane = strips.reduce((t, s) => t + s.beam * s.dx, 0);
    const massZ = total + added.reduce((t, a) => t + a, 0);
    const inertiaY = total * (0.25 * form.loa) ** 2 + added.reduce((t, a, i) => t + a * (this.xcg - strips[i].x) ** 2, 0);
    const dampZ = (2 * 0.35 * Math.sqrt(RHO * G * waterplane * massZ)) / waterplane;
    const inertiaX = total * (0.4 * form.beam) ** 2;
    const stiffness = total * G * Math.max(stability.gm, 0.05);
    this.rollPeriod = 2 * Math.PI * Math.sqrt(inertiaX / stiffness);
    this.poses = heeledPoses(form, v0, this.xcg);

    // Rudder: lift slope from the blade's proportions, helped by the keel or skeg ahead of it.
    const zs = app.rudder.map((p) => p.z);
    const top = Math.min(Math.max(...zs), 0);
    const tip = Math.min(...zs);
    const blade = app.rudderArea / app.rudderY.length;
    const aspect = (2 * (top - tip) ** 2) / blade;
    const guided = hull.rudder === 'keelHung' ? 1.5 : hull.rudder === 'skeg' ? 1.2 : 1;
    const mast = tallest(rig.masts);
    // Strength of a slender column goes with the square of its wall weight and of 1 / panel length.
    const panels = (mast.spreaders + 1) / (rig.usualSpreaders + 1);
    const mastArea = rig.masts.reduce((t, q) => t + 0.015 * (q.zTop - q.zDeck) ** 2, 0);
    const hullSpeed = d.ratios.hullSpeed * KN;
    this.m = {
      strips,
      areaAt,
      buoyancy,
      keelLift: RHO * G * keelVolume,
      total,
      massZ,
      inertiaY,
      dampZ,
      inertiaX,
      dampX: 2 * 0.05 * Math.sqrt(stiffness * inertiaX),
      lateral: lateralPlane(form, hydro, app).area,
      keelArm: Math.abs(clr.z - mass.vcg) + 0.25,
      mastArea,
      mastArm: (d.rig.airDraft + form.freeboard) / 2 - clr.z,
      hullArm: form.freeboard / 2 - clr.z,
      boom: Math.min(...rig.masts.map((q) => q.zBoom)),
      cruise: 0.8 * hullSpeed,
      inertiaZ: 1.7 * total * (0.25 * form.loa) ** 2,
      rudder: {
        blades: app.rudderY,
        depths: [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => lerp(top, tip, t)),
        area: blade,
        fwd: this.xcg - app.rudder.reduce((t, p) => t + p.x, 0) / app.rudder.length,
        slope: (0.85 * guided * 2 * Math.PI) / (1 + 2 / aspect),
      },
      clrFwd: this.xcg - clr.x,
      ceFwd: this.xcg - rig.ce.x,
      mast: {
        limit: MAST_RESERVE * stability.rm30 * (mast.weightK * panels) ** 2,
        height: mast.zTop,
        arm: Math.max(rig.ce.z - mass.vcg, 1),
        kg: mass.rig,
      },
      // Forward end of the cockpit, just above the deck edge.
      hatch: { fwd: this.xcg - deck.well.x0, y: 0.3, z: sheerZ(form, deck.well.x0) + 0.15 },
      // Water the hull can carry before its deck goes under.
      reserve: (buoyancy / G) * strips.reduce((t, s) => t + s.area[LEVELS] * s.dx, 0) + RHO * keelVolume - total,
    };
    this.course = rad(c.course);
    // Start with the sails already reefed for the wind.
    this.meanAws = c.wind * KN;
    this.reef = (c.propulsion === 'auto' && (d.reefs.find((r) => r.awsLimit * 1.08 >= c.wind) ?? d.reefs[d.reefs.length - 1])) || d.reefs[0];
    this.u = c.propulsion === 'engine' || c.wind > 0 ? 0.35 * hullSpeed : 0;
    const phases = initialPhases();
    this.waves = waveTrain(c).map((w, i) => ({ ...w, amplitude: 0, phase: phases[i] }));
  }

  private resistance(speed: number, drift = 0): number {
    const { hydro, ratios } = this.d;
    const s = Math.abs(speed);
    const friction = 0.5 * RHO * ratios.wetted * 0.0042 * s ** 2;
    const making = this.m.total * G * table(WAVE_MAKING, s / Math.sqrt(G * hydro.lwl));
    // The keel's lift leans back by the leeway angle; it vanishes with the lift when the boat stops.
    const induced = 0.5 * RHO * this.m.lateral * 2.2 * 0.6 * drift ** 2 * (s / Math.hypot(s, drift, 0.01));
    return friction + making + induced;
  }

  /** Extra drag from punching into waves: largest when they are about as long as the boat. */
  private addedResistance(heading: { e: number; n: number }): number {
    const { hydro } = this.d;
    let r = 0;
    for (const w of this.waves) {
      const against = 0.5 * (1 - (w.east * heading.e + w.north * heading.n));
      const fit = Math.exp(-((Math.log((2 * Math.PI) / w.k / hydro.lwl) / 0.9) ** 2));
      r += ((1.1 * RHO * G * w.amplitude ** 2 * hydro.bwl ** 2) / hydro.lwl) * fit * against ** 2;
    }
    return r;
  }

  step(dt: number, c: Conditions): void {
    const { d, m } = this;
    const { form, stability: s, rig, clr, hull } = d;
    if (this.sunk) return;
    this.time += dt;
    this.since += dt;

    // The sea builds or dies over a few seconds.
    const e = Math.sin(this.course);
    const n = Math.cos(this.course);
    const target = waveTrain(c);
    const ve = this.u * e + this.v * n;
    const vn = this.u * n - this.v * e;
    this.sailed += this.u * dt;
    this.east += ve * dt;
    this.north += vn * dt;
    this.waves.forEach((w, i) => {
      const amplitude = w.amplitude + (target[i].amplitude - w.amplitude) * Math.min(1, dt / 2.5);
      Object.assign(w, target[i], { amplitude });
      // Advancing the phase at the boat keeps the surface continuous when period or direction changes.
      w.phase = (w.phase + (w.k * (w.east * ve + w.north * vn) - w.omega) * dt) % (2 * Math.PI);
    });

    // Heave and pitch: buoyancy of each strip in the local wave.
    let fz = m.keelLift - (m.total + this.water) * G;
    let my = 0;
    let slopeAhead = 0;
    let slopeSide = 0;
    let weight = 0;
    let bow = 0;
    let slamZ = 0;
    let slamPitch = 0;
    let slamBack = 0;
    let waveYaw = 0;
    for (const strip of m.strips) {
      const fwd = this.xcg - strip.x;
      let z = 0;
      let rate = 0;
      let ahead = 0;
      let side = 0;
      for (const w of this.waves) {
        if (w.amplitude < 1e-4) continue;
        const along = w.east * e + w.north * n;
        const across = w.east * n - w.north * e;
        const t = w.phase + w.k * along * fwd;
        // Pressure fades with depth, and waves shorter than the beam average out.
        const a = w.amplitude * Math.exp(-w.k * (0.5 * form.tc + 0.12 * form.beam));
        const steep = 0.5 * w.amplitude * w.k;
        z += a * (Math.cos(t) + steep * Math.cos(2 * t));
        const slope = -a * (Math.sin(t) + 2 * steep * Math.sin(2 * t));
        rate += slope * (w.k * along * this.u + w.k * across * this.v - w.omega);
        ahead += slope * w.k * along;
        side += slope * w.k * across;
      }
      const hullZ = this.heave + fwd * Math.sin(this.pitch);
      const hullRate = this.vHeave + fwd * this.vPitch;
      const wet = m.areaAt(strip, z - hullZ);
      // Wave-making damping plus the drag of a section slamming down or being thrown up.
      const slip = rate - hullRate;
      const damping = wet > 0 ? (m.dampZ + 0.5 * RHO * Math.abs(slip)) * strip.beam * slip : 0;
      const f = (m.buoyancy * wet + damping) * strip.dx;
      // A section dropping into the water must push aside the water it meets: flat floors meet it all at once.
      const depth = z - hullZ - strip.zk;
      if (slip > 0 && depth > 0) {
        const j = Math.min(Math.floor(depth / strip.step), strip.half.length - 2);
        const half = strip.half[j + 1];
        const flat = Math.min((half - strip.half[j]) / strip.step, 12);
        const fresh = Math.max(0, 1 - depth / (0.6 * Math.max(-strip.zk, 0) + 0.05));
        const blow = RHO * Math.PI * half * flat * slip ** 2 * fresh * Math.max(Math.cos(this.roll), 0) * strip.dx;
        slamZ += blow;
        slamPitch += blow * fwd;
        slamBack += blow * strip.rise;
      }
      // Side slope of the wave pushes bow and stern different ways in a quartering sea; deflecting the water nearly doubles the push.
      waveYaw -= 1.9 * RHO * G * Math.min(wet, 2 * m.areaAt(strip, 0)) * side * fwd * strip.dx;
      fz += f;
      my += f * fwd;
      const share = strip.beam * strip.dx;
      slopeAhead += ahead * share;
      slopeSide += side * share;
      weight += share;
      if (strip === m.strips[1]) bow = z - hullZ - sheerZ(form, strip.x);
    }
    slopeAhead /= weight;
    slopeSide /= weight;
    fz += slamZ;
    my += slamPitch;
    const accel = my / m.inertiaY;
    this.feel(dt, slamZ / m.massZ + (slamPitch / m.inertiaY) * 0.35 * form.loa);
    this.vHeave += (fz / (m.massZ + this.water)) * dt;
    this.heave += this.vHeave * dt;
    this.vPitch += accel * dt;
    this.pitch = clamp(this.pitch + this.vPitch * dt, -1.2, 1.2);
    if (bow > 0 && !this.bowUnder) this.dips++;
    this.bowUnder = bow > (this.bowUnder ? -0.3 : 0);

    // Apparent wind, with slow gusts of about ±8 %.
    const gust = 1 + 0.05 * Math.sin(0.37 * this.time) + 0.03 * Math.sin(1.13 * this.time + 2);
    // A new wind takes a few seconds to arrive, so the boat can lean with it.
    const fill = Math.min(1, dt / 2.5);
    this.windEast += (-Math.sin(rad(c.windFrom)) * c.wind * KN - this.windEast) * fill;
    this.windNorth += (-Math.cos(rad(c.windFrom)) * c.wind * KN - this.windNorth) * fill;
    const we = this.windEast * gust - ve;
    const wn = this.windNorth * gust - vn;
    const ax = we * e + wn * n;
    const ay = we * n - wn * e;
    this.aws = Math.hypot(ax, ay);
    this.awa = this.aws > 0.05 ? deg(Math.atan2(Math.abs(ay), -ax)) : 0;
    if (Math.abs(ay) > 0.2) this.leeward = Math.sign(ay);

    const heel = wrap(this.roll);
    const up = Math.max(Math.cos(heel), 0);
    this.meanAws += (this.aws - this.meanAws) * Math.min(1, dt / 4);
    this.meanHeel += (Math.abs(deg(heel)) - this.meanHeel) * Math.min(1, dt / 3);
    const sailing = c.propulsion !== 'engine' && !this.capsized && !this.dismasted;
    if (c.propulsion === 'auto') {
      const kn = this.meanAws / KN;
      const wanted = d.reefs.findIndex((r) => r.awsLimit * 1.08 >= kn);
      const now = d.reefs.indexOf(this.reef);
      const next = wanted < 0 ? d.reefs.length - 1 : wanted;
      // Shake a reef out only once the wind is clearly below the limit.
      if (next > now || (next < now && d.reefs[next].awsLimit > kn * 1.05)) this.reef = d.reefs[next];
      this.trim = clamp(this.trim + (hull.sailingHeel + 4 - this.meanHeel) * 0.03 * dt, 0.3, 1);
    } else {
      this.reef = d.reefs[0];
      this.trim = 1;
    }

    let fx = 0;
    let fy = 0;
    let mx = 0;
    let sailDamping = 0;
    let drive = 0;
    let press = 0;
    let rigMoment = 0;
    const spars = this.dismasted ? 0.1 * m.mastArea : m.mastArea;
    const q = 0.5 * AIR * this.aws ** 2;
    if (sailing) {
      const b = rad(this.awa);
      const cl = table(LIFT, this.awa) * this.trim;
      const cd = table(DRAG, this.awa) * (0.3 + 0.7 * this.trim);
      const force = q * this.reef.area * up;
      const side = force * (cl * Math.cos(b) + cd * Math.sin(b)) * Math.sign(ay);
      drive = force * (cl * Math.sin(b) - cd * Math.cos(b));
      press = side;
      fx += drive;
      fy += side;
      const arm = m.boom + Math.max(rig.ce.z - m.boom, 0) * Math.sqrt(this.reef.area / rig.area) - clr.z;
      rigMoment = side * arm * up;
      mx += rigMoment;
      // Heeled over, the sails pull from out to leeward and turn the boat towards the wind.
      drive *= arm * Math.sin(heel);
      sailDamping = AIR * this.aws * this.reef.area * arm ** 2;
    }
    // Windage of topsides and spars.
    const topsides = form.loa * form.freeboard;
    const drag = 0.5 * AIR * this.aws * up;
    fx += drag * ax * 0.9 * (form.beam * form.freeboard + spars);
    fy += drag * ay * 1.1 * (topsides + spars);
    mx += drag * ay * 1.1 * (topsides * m.hullArm + spars * m.mastArm) * up;

    if (c.propulsion === 'engine' && !this.capsized) fx += this.resistance(m.cruise) * clamp(1.6 - (0.6 * this.u) / m.cruise, 0, 2);

    // Breaking crest: a jet moving at wave speed strikes the topsides.
    const main = this.waves[0];
    const strike = breaking(this.waves);
    this.breaker = strike;
    if (strike > 0) {
      const celerity = G / main.omega;
      const jet = SLAM * RHO * strike;
      const relX = celerity * (main.east * e + main.north * n) - this.u;
      const relY = celerity * (main.east * n - main.north * e) - this.v;
      const depth = form.freeboard + form.tc;
      // A swamped boat lies low and lets the crest wash over it.
      const afloat = 1 - clamp(this.water / m.reserve, 0, 1);
      const slam = afloat * jet * relY * Math.abs(relY) * form.loa * depth;
      fx += 0.5 * jet * relX * Math.abs(relX) * form.beam * depth;
      fy += slam;
      mx += slam * m.hullArm;
    }

    // Surge and drift.
    const heading = { e, n };
    // The drag of punching into waves grows with speed; a boat that has slowed down can gather way again.
    const hold = this.resistance(this.u, this.v) + this.addedResistance(heading) * clamp((1.6 * this.u) / m.cruise, 0, 1);
    const surge = fx - slamBack - Math.sign(this.u) * hold - m.total * G * slopeAhead;
    this.u = clamp(this.u + (surge / (1.05 * m.total)) * dt, -4, 25);
    const grip = 0.5 * RHO * m.lateral * (2.2 * Math.abs(this.u) + 1.1 * Math.abs(this.v)) * Math.max(Math.abs(Math.cos(heel)), 0.3);
    this.v = (this.v + (fy / (1.9 * m.total)) * dt) / (1 + (grip / (1.9 * m.total)) * dt);
    // Sails push at their centre, the keel holds at its own: together they turn the boat, as do the leaning drive and the wave.
    const crew = sailing && this.u < 1.2 ? 0.1 * q * this.reef.area * form.loa * (1 - Math.max(this.u, 0) / 1.2) : 0;
    this.steer(dt, c, heel, press * m.ceFwd - grip * this.v * m.clrFwd - drive + waveYaw, crew);

    // Roll about the wave surface, using the full righting-arm curve.
    const tilt = this.roll + Math.atan(slopeSide);
    let righting = -m.total * G * armAt(s.curve, tilt);
    // Water inside runs to the low side; losing the rig lowers the centre of gravity.
    righting += RHO * G * 0.35 * d.hydro.inertiaT * Math.min(1, this.water / (0.06 * m.total)) * Math.sin(tilt) * Math.cos(tilt);
    if (this.dismasted) righting -= m.mast.kg * G * m.mast.arm * Math.sin(tilt);
    const inertia = this.dismasted ? Math.max(m.inertiaX - m.mast.kg * m.mast.arm ** 2, 0.6 * m.inertiaX) : m.inertiaX;
    const keelDamping = 0.5 * RHO * m.lateral * m.keelArm ** 2 * (2.2 * Math.abs(this.u) + 1.2 * m.keelArm * Math.abs(this.vRoll));
    const damping = m.dampX + keelDamping + sailDamping * up;
    const before = this.vRoll;
    this.vRoll = (this.vRoll + ((mx + righting) / inertia) * dt) / (1 + (damping / inertia) * dt);
    this.roll = wrap(this.roll + this.vRoll * dt);
    this.strain(dt, rigMoment, (this.vRoll - before) / dt, accel);
    this.flood(dt, c, strike);

    const lean = Math.abs(deg(this.roll));
    this.maxHeel = Math.max(this.maxHeel, lean);
    if (!this.capsized && lean > 110) {
      this.capsized = true;
      this.capsizes++;
    } else if (this.capsized && lean < 45) this.capsized = false;
    const p = deg(this.pitch);
    const relax = Math.min(1, dt / 8);
    this.pitchHi = Math.max(p, this.pitchHi + (p - this.pitchHi) * relax);
    this.pitchLo = Math.min(p, this.pitchLo + (p - this.pitchLo) * relax);
  }

  /** Counts slams and keeps the hardest jolt, m/s² at the bow. */
  private feel(dt: number, accel: number): void {
    this.hullAccel += (accel / G - this.hullAccel) * Math.min(1, dt / 0.03);
    this.jolt = this.hullAccel;
    this.maxJolt = Math.max(this.maxJolt, this.jolt);
    if (this.jolt > 0.15 && !this.struck) this.slams++;
    this.struck = this.jolt > (this.struck ? 0.04 : 0.15);
  }

  /** Helmsman, rudder and turning. `yaw` is the turning moment from sails, keel and waves; `crew` what backing a sail can add at low speed. */
  private steer(dt: number, c: Conditions, heel: number, yaw: number, crew: number): void {
    const { m } = this;
    const k = m.rudder;
    const pose = poseAt(this.poses, heel);
    const off = wrap(this.course - rad(c.course));

    // How much of each blade is in the water, and how fast the water passes it: a wave crest carries water along with the boat.
    const e = Math.sin(this.course);
    const n = Math.cos(this.course);
    let eta = 0;
    let flow = this.u;
    for (const w of this.waves) {
      if (w.amplitude < 1e-4) continue;
      const along = w.east * e + w.north * n;
      const t = w.phase + w.k * along * k.fwd;
      eta += w.amplitude * Math.cos(t);
      flow -= w.amplitude * w.omega * Math.exp(-w.k * 0.5 * this.d.app.draft) * Math.cos(t) * along;
    }
    const water = eta + pose.level + pose.trim * k.fwd - this.heave - k.fwd * Math.sin(this.pitch);
    let grip = 0;
    let wet = 0;
    for (const y of k.blades) {
      const share = k.depths.filter((z) => z * Math.cos(heel) - y * Math.sin(heel) < water).length / k.depths.length;
      wet += share / k.blades.length;
      // A blade that breaks the surface sucks air and loses more than its dry part.
      grip += share ** 2;
    }
    this.rudderWet = wet;
    const wash = c.propulsion === 'engine' && !this.capsized ? 1.5 : 0;
    const speed2 = Math.max(flow, 0) ** 2 + wash ** 2;

    // The helmsman corrects for heading, turning rate and steady weather helm.
    const steering = !this.capsized;
    this.helmBias = steering ? clamp(this.helmBias - 0.25 * off * dt, -0.35, 0.35) : 0;
    const wanted = steering ? clamp(-1.6 * off - 2.2 * this.yawRate + this.helmBias, -HARD_OVER, HARD_OVER) : 0;
    this.rudder += clamp(wanted - this.rudder, -0.6 * dt, 0.6 * dt);
    const inflow = this.rudder + clamp((this.yawRate * k.fwd) / Math.max(Math.sqrt(speed2), 0.5), -0.5, 0.5);
    const blade = 0.5 * RHO * k.area * grip * speed2 * bladeLift(k.slope, inflow) * Math.max(Math.cos(heel), 0) * -k.fwd;

    // The heeled hull is skewed and wants to follow its own axis.
    const skewed = 0.5 * m.total * this.u * Math.abs(this.u) * pose.skew * Math.max(Math.cos(heel), 0);
    const backed = crew * clamp(-2 * off, -1, 1);
    const drag = 0.5 * RHO * m.lateral * 2.2 * (0.22 * this.d.hydro.lwl) ** 2 * (Math.abs(this.u) + 0.5 + 2 * Math.abs(this.yawRate));
    this.yawRate = (this.yawRate + ((yaw + skewed + blade + backed) / m.inertiaZ) * dt) / (1 + (drag / m.inertiaZ) * dt);
    this.course = wrap(this.course + this.yawRate * dt);

    // A broach: swung far off a course it had been holding, with the rudder already hard over or out of the water.
    const swing = Math.abs(wrap(this.course - rad(c.course)));
    if (swing < rad(12)) this.settled = true;
    else if (this.settled && swing > rad(35) && !this.capsized && !(this.dismasted && c.propulsion !== 'engine') && (Math.abs(this.rudder) > 0.8 * HARD_OVER || wet < 0.5)) {
      this.settled = false;
      this.broaches++;
    }
  }

  /** Load on the mast from the sails, the boat's jerks and the water if it goes under. */
  private strain(dt: number, press: number, rollAccel: number, pitchAccel: number): void {
    if (this.dismasted) return;
    const { mast } = this.m;
    const heel = wrap(this.roll);
    const shake = 0.35 * mast.kg * mast.height ** 2 * Math.hypot(rollAccel, pitchAccel);
    const under = clamp(-Math.cos(heel), 0, 1);
    // Rolled upside down, the mast has to be dragged through the water; it mostly follows the flow.
    const drag = 0.5 * RHO * 0.0018 * mast.height ** 5 * 0.25 * under * this.vRoll ** 2;
    const load = (Math.abs(press) + shake + drag) / mast.limit;
    this.mastLoad += (load - this.mastLoad) * Math.min(1, dt / 0.15);
    this.mastPeak = Math.max(this.mastLoad, this.mastPeak - (this.mastPeak * dt) / 8);
    if (this.mastLoad > 1) this.dismasted = true;
  }

  /** Water through the companionway, the bilge pump, and sinking. */
  private flood(dt: number, c: Conditions, strike: number): void {
    const { hatch, reserve } = this.m;
    const heel = wrap(this.roll);
    const pose = poseAt(this.poses, heel);
    const e = Math.sin(this.course);
    const n = Math.cos(this.course);
    const level = elevation(this.waves, e * hatch.fwd, n * hatch.fwd) + pose.level + pose.trim * hatch.fwd - this.heave - hatch.fwd * Math.sin(this.pitch);
    const sill = hatch.z * Math.cos(heel) - hatch.y * Math.abs(Math.sin(heel));
    // A breaking crest sweeps the deck about a metre deep; upside down, trapped air slows the water.
    const head = Math.max(level - sill, 0.6 * strike);
    const flow = head > 0 ? 0.6 * RHO * HATCH[c.hatch] * Math.sqrt(2 * G * head) * (Math.cos(heel) < 0 ? 0.35 : 1) : 0;
    // About half full, one end of the deck goes under and nothing keeps the water out.
    const lost = this.water > 0.5 * reserve;
    this.water = clamp(this.water + (lost ? 0.15 * reserve : flow - PUMP) * dt, 0, 1.3 * reserve);
    // Sunk once the water closes over the deck for good.
    if (this.heave < -(this.d.form.freeboard + 3 + 0.2 * this.d.form.loa) && lost) {
      this.sunk = true;
      this.u = this.v = this.vHeave = this.vPitch = this.vRoll = 0;
    }
  }

  /** Starts the maximum heel and event counts afresh, for new conditions. */
  resetRecord(): void {
    this.maxHeel = Math.abs(deg(this.roll));
    this.dips = 0;
    this.slams = 0;
    this.maxJolt = 0;
    this.broaches = 0;
    this.since = 0;
    this.settled = false;
    this.capsizes = this.capsized ? 1 : 0;
  }

  /** How the heeled hull rises and trims from its upright float, for drawing: m up, radians bow up. */
  get lift() {
    const p = poseAt(this.poses, wrap(this.roll));
    return { up: -p.level, bow: -Math.atan(p.trim) };
  }

  /** The smallest sail plan is already set. */
  get leastSail() {
    return this.reef === this.d.reefs[this.d.reefs.length - 1];
  }

  get weight() {
    return this.d.mass.total;
  }

  get fewSpreaders() {
    return tallest(this.d.rig.masts).spreaders < this.d.rig.usualSpreaders;
  }

  get boxy() {
    return fullness(this.d.form.mid) > 0.87;
  }

  read(c: Conditions): Readout {
    const w = this.waves[0];
    const e = Math.sin(this.course);
    const n = Math.cos(this.course);
    const omega = w.omega - w.k * this.u * (w.east * e + w.north * n);
    return {
      sailed: this.sailed,
      speed: this.u / KN,
      heel: deg(this.roll),
      maxHeel: this.maxHeel,
      pitch: deg(this.pitch),
      pitchSwing: (this.pitchHi - this.pitchLo) / 2,
      apparentWind: this.aws / KN,
      apparentAngle: this.awa,
      sails: c.propulsion === 'engine' ? 'Lowered' : this.dismasted ? 'Mast broken' : this.capsized ? 'In the water' : this.reef.name,
      encounter: omega > 0.08 ? (2 * Math.PI) / omega : null,
      dips: this.dips,
      capsized: this.capsized,
      slams: (60 * this.slams) / Math.max(this.since, 20),
      jolt: this.maxJolt,
      rudder: deg(this.rudder),
      rudderWet: this.rudderWet,
      offCourse: deg(wrap(this.course - rad(c.course))),
      broaches: this.broaches,
      water: this.water,
      mastLoad: this.mastPeak,
      dismasted: this.dismasted,
      sunk: this.sunk,
    };
  }
}

/** Difference between two compass directions, 0 to 180 degrees. */
export const between = (a: number, b: number) => Math.abs(deg(wrap(rad(a - b))));

/** One sentence on what is happening, most serious first. */
export function verdict(sim: SeaTrial, c: Conditions, r: Readout): { level: 'ok' | 'warn' | 'fail'; text: string } {
  const waves = between(c.course, c.wavesFrom);
  const beamOn = waves > 45 && waves < 135;
  const real = sim.waves[0].amplitude > 0.15;
  const share = r.water / sim.weight;
  if (r.sunk) return { level: 'fail', text: `Sunk. Water came in through the ${c.hatch === 'open' ? 'open hatch: keep it closed in this sea' : 'companionway while the boat was over'}. Press Restart.` };
  if (r.capsized) return { level: 'fail', text: `Capsized${r.dismasted ? ' and lost the mast' : ''}. The boat stays over until a wave or its own keel rolls it back.` };
  if (share > 0.08) return { level: 'fail', text: `Flooding: water aboard is ${(share * 100).toFixed(0)} % of the boat's weight. ${c.hatch === 'open' ? 'Close the hatch' : 'The pump is working, but turn away from the breaking waves'}.` };
  if (r.dismasted) return { level: 'fail', text: `The mast broke${sim.capsizes > 0 ? ' in the capsize' : sim.fewSpreaders ? ': too few spreaders for this load' : ' under the load. Reef earlier'}. ${c.propulsion === 'engine' ? 'Press Restart to step a new one.' : 'Switch to the engine, or press Restart.'}` };
  const least = c.propulsion === 'engine' || sim.leastSail;
  const ease = least ? 'No sail left to take in: turn away from the wind and waves.' : 'Reduce sail.';
  if (sim.capsizes > 0) return { level: 'fail', text: `Rolled over and came back up. ${beamOn ? 'Turn the bow or stern towards the breaking waves.' : ease}` };
  if (r.maxHeel > 65) return { level: 'fail', text: `Knocked down to ${r.maxHeel.toFixed(0)}°, mast near the water. ${beamOn ? 'Do not lie beam-on in this sea.' : ease}` };
  if (r.broaches > 0 && Math.abs(r.offCourse) > 12) return { level: 'fail', text: `Broached: swung ${Math.abs(r.offCourse).toFixed(0)}° off course, and the rudder${r.rudderWet < 0.6 ? ', partly out of the water,' : ''} cannot bring it back. ${ease}` };
  if (c.propulsion !== 'engine' && c.wind > 2 && between(c.course, c.windFrom) < 36) return { level: 'warn', text: 'Too close to the wind: the sails flap and give no drive. Turn at least 40° away, or use the engine.' };
  if (real && beamOn && r.encounter && Math.abs(r.encounter / sim.rollPeriod - 1) < 0.2) return { level: 'warn', text: `Waves arrive in step with the boat's own ${sim.rollPeriod.toFixed(1)} s roll, so it builds up. Change course or speed.` };
  if (r.broaches > 0) return { level: 'warn', text: `Broached ${r.broaches === 1 ? 'once' : `${r.broaches} times`} and recovered. ${ease}` };
  if (r.jolt > 1) return { level: 'warn', text: `Slams hard: jolts of ${r.jolt.toFixed(1)} g at the bow. Slow down or steer further off the waves${sim.boxy ? '; this boxy hull lands flat' : ''}.` };
  if (r.maxHeel > 45) return { level: 'warn', text: `Thrown over to ${r.maxHeel.toFixed(0)}° but recovers. ${beamOn && real ? 'Bigger breakers from the side could capsize it.' : ease}` };
  if (Math.abs(r.rudder) > 28 && Math.abs(r.offCourse) > 8) return { level: 'warn', text: `Rudder hard over and still ${Math.abs(r.offCourse).toFixed(0)}° off course. ${ease}` };
  if (Math.abs(r.heel) > 32) return { level: 'warn', text: `Overpowered: the rail is in the water. ${ease}` };
  if (r.dips > 2) return { level: 'warn', text: 'The bow goes under the waves. Slow down or take them at an angle.' };
  if (r.water > 60) return { level: 'warn', text: `Water is coming in faster than it can be pumped out. ${c.hatch === 'open' ? 'Close the hatch.' : ''}` };
  if (r.pitchSwing > 8) return { level: 'warn', text: 'Hard pitching: progress is slow and wet.' };
  return { level: 'ok', text: 'The boat copes well with these conditions.' };
}
