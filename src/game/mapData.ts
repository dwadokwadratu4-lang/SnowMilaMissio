import { BaseDef, CottageDef, RoadNode, RoadSegment } from './types';

/**
 * Compact 3D map excerpt matching SZCZEG___1_97cb4178.png:
 * - Upper frozen pond + marshy western edge
 * - Eastern valley loop past "LEŚNY DOM" (Point 1)
 * - Central-west road along pond & open snowy valley
 * - Western forest clearing & diagonal loop with side finger roads
 * - All drivable routes correspond strictly to the blue lines on the reference map
 */
export const WORLD_BOUNDS = {
  minX: -115,
  maxX: 95,
  minZ: -115,
  maxZ: 120,
};

export const ROAD_NODES: RoadNode[] = [
  // East Valley Arc (Top -> Leśny Dom -> South Valley Bottom)
  { id: 'e_top', x: -1, z: -98 },
  { id: 'e_upper', x: 3, z: -72 },
  { id: 'e_spur1_end', x: 2, z: -44 },
  { id: 'e_mid1', x: 8, z: -48 },
  { id: 'e_mid2', x: 18, z: -26 },
  { id: 'e_base_jct', x: 28, z: -14 },
  { id: 'e_base_door', x: 29, z: 0 },
  { id: 'e_curve', x: 40, z: 2 },
  { id: 'e_bend', x: 44, z: 15 },
  { id: 'e_south1', x: 30, z: 34 },
  { id: 'e_spur3_top', x: 26, z: 44 },
  { id: 'e_spur3_mid', x: 25, z: 60 },
  { id: 'e_south2', x: 23, z: 60 },
  { id: 'e_south3', x: 22, z: 82 },
  { id: 'e_bottom', x: 26, z: 102 },

  // North-West Road
  { id: 'nw_top', x: -11, z: -98 },
  { id: 'nw_upper', x: -18, z: -80 },
  { id: 'nw_stub_ne', x: -16, z: -70 },
  { id: 'nw_mid', x: -25, z: -66 },
  { id: 'nw_stub_sw', x: -37, z: -59 },
  { id: 'nw_pre_jct', x: -27, z: -60 },
  { id: 'nw_stub_pond1', x: -16, z: -54 },
  { id: 'w_jct', x: -29, z: -56 },
  { id: 'nw_stub_pond2', x: -16, z: -50 },

  // Central-West Spine (along pond & southern snowy meadow)
  { id: 'cw_1', x: -28, z: -40 },
  { id: 'cw_2', x: -21, z: -22 },
  { id: 'cw_stub_e', x: -15, z: -15 },
  { id: 'cw_3', x: -19, z: 0 },
  { id: 'cw_jct', x: -17, z: 20 },
  { id: 'cs_1', x: -7, z: 44 },
  { id: 'cs_2', x: 5, z: 70 },
  { id: 'cs_3', x: 12, z: 84 },
  { id: 'cs_4', x: 17, z: 84 },
  { id: 'cs_south_end', x: 20, z: 105 },

  // Western Forest Clearing & Diagonal Loop with Finger Spurs
  { id: 'w_crest', x: -48, z: -52 },
  { id: 'w_bend', x: -60, z: -42 },
  { id: 'w_bend_stub', x: -55, z: -38 },
  { id: 'w_fork', x: -62, z: -27 },
  { id: 'w_far_mid', x: -68, z: -14 },
  { id: 'w_far_end', x: -92, z: -12 },
  { id: 'sw_1', x: -44, z: -9 },
  { id: 'sw_finger_ne', x: -30, z: -13 },
  { id: 'sw_finger_1', x: -52, z: 4 },
  { id: 'sw_2', x: -31, z: 4 },
  { id: 'sw_finger_2', x: -53, z: 18 },
];

const nodeMap = new Map<string, RoadNode>(ROAD_NODES.map((n) => [n.id, n]));

function pts(ids: Array<string | { x: number; z: number }>): Array<{ x: number; z: number }> {
  return ids.map((item) => {
    if (typeof item === 'string') {
      const n = nodeMap.get(item);
      if (!n) throw new Error(`Unknown node ${item}`);
      return { x: n.x, z: n.z };
    }
    return item;
  });
}

export const ROAD_SEGMENTS: RoadSegment[] = [
  // 1. East Arc (top -> Leśny Dom -> bottom)
  {
    id: 'seg_e_top_upper',
    from: 'e_top',
    to: 'e_upper',
    points: pts(['e_top', { x: 1, z: -84 }, 'e_upper']),
    halfWidth: 3.1,
    isMainRoute: true,
  },
  {
    id: 'seg_e_spur1',
    from: 'e_upper',
    to: 'e_spur1_end',
    points: pts(['e_upper', { x: 2, z: -58 }, 'e_spur1_end']),
    halfWidth: 2.6,
    isMainRoute: false,
  },
  {
    id: 'seg_e_upper_mid',
    from: 'e_upper',
    to: 'e_mid2',
    points: pts(['e_upper', 'e_mid1', { x: 13, z: -36 }, 'e_mid2']),
    halfWidth: 3.2,
    isMainRoute: true,
  },
  {
    id: 'seg_e_mid_base',
    from: 'e_mid2',
    to: 'e_base_jct',
    points: pts(['e_mid2', { x: 24, z: -19 }, 'e_base_jct']),
    halfWidth: 3.2,
    isMainRoute: true,
  },
  {
    id: 'seg_base_driveway',
    from: 'e_base_jct',
    to: 'e_base_door',
    points: pts(['e_base_jct', { x: 27, z: -6 }, 'e_base_door']),
    halfWidth: 2.9,
    isMainRoute: false,
  },
  {
    id: 'seg_e_base_bend',
    from: 'e_base_jct',
    to: 'e_bend',
    points: pts(['e_base_jct', 'e_curve', 'e_bend']),
    halfWidth: 3.2,
    isMainRoute: true,
  },
  {
    id: 'seg_e_bend_south1',
    from: 'e_bend',
    to: 'e_south1',
    points: pts(['e_bend', { x: 38, z: 24 }, 'e_south1']),
    halfWidth: 3.2,
    isMainRoute: true,
  },
  {
    id: 'seg_e_south_main',
    from: 'e_south1',
    to: 'e_south3',
    points: pts(['e_south1', 'e_spur3_top', 'e_south2', 'e_south3']),
    halfWidth: 3.1,
    isMainRoute: true,
  },
  {
    id: 'seg_e_spur3',
    from: 'e_spur3_top',
    to: 'e_south3',
    points: pts(['e_spur3_top', { x: 26, z: 54 }, 'e_spur3_mid', 'e_south3']),
    halfWidth: 2.6,
    isMainRoute: false,
  },
  {
    id: 'seg_e_south3_bottom',
    from: 'e_south3',
    to: 'e_bottom',
    points: pts(['e_south3', { x: 24, z: 93 }, 'e_bottom']),
    halfWidth: 3.1,
    isMainRoute: true,
  },

  // 1b. Northern Causeway / Bridge closing the loop north of the pond (Point 1 on minimap)
  {
    id: 'seg_north_bridge',
    from: 'nw_top',
    to: 'e_top',
    points: pts(['nw_top', { x: -6, z: -98.8 }, 'e_top']),
    halfWidth: 3.1,
    isMainRoute: true,
  },

  // 2. North-West Road & Cottage Spurs
  {
    id: 'seg_nw_top_upper',
    from: 'nw_top',
    to: 'nw_upper',
    points: pts(['nw_top', { x: -14, z: -89 }, 'nw_upper']),
    halfWidth: 3.1,
    isMainRoute: true,
  },
  {
    id: 'seg_nw_stub_ne',
    from: 'nw_upper',
    to: 'nw_stub_ne',
    points: pts(['nw_upper', 'nw_stub_ne']),
    halfWidth: 2.5,
    isMainRoute: false,
  },
  {
    id: 'seg_nw_upper_mid',
    from: 'nw_upper',
    to: 'nw_mid',
    points: pts(['nw_upper', 'nw_mid']),
    halfWidth: 3.1,
    isMainRoute: true,
  },
  {
    id: 'seg_nw_stub_sw',
    from: 'nw_mid',
    to: 'nw_stub_sw',
    points: pts(['nw_mid', 'nw_stub_sw']),
    halfWidth: 2.6,
    isMainRoute: false,
  },
  {
    id: 'seg_nw_mid_jct',
    from: 'nw_mid',
    to: 'w_jct',
    points: pts(['nw_mid', 'nw_pre_jct', 'w_jct']),
    halfWidth: 3.1,
    isMainRoute: true,
  },
  {
    id: 'seg_nw_stub_pond1',
    from: 'nw_pre_jct',
    to: 'nw_stub_pond1',
    points: pts(['nw_pre_jct', 'nw_stub_pond1']),
    halfWidth: 2.5,
    isMainRoute: false,
  },
  {
    id: 'seg_nw_stub_pond2',
    from: 'w_jct',
    to: 'nw_stub_pond2',
    points: pts(['w_jct', 'nw_stub_pond2']),
    halfWidth: 2.5,
    isMainRoute: false,
  },

  // 3. Central-West Spine (west of pond -> across snowy meadow -> south bottom)
  {
    id: 'seg_cw_spine',
    from: 'w_jct',
    to: 'cw_jct',
    points: pts(['w_jct', 'cw_1', 'cw_2', 'cw_3', 'cw_jct']),
    halfWidth: 3.2,
    isMainRoute: true,
  },
  {
    id: 'seg_cw_stub_e',
    from: 'cw_2',
    to: 'cw_stub_e',
    points: pts(['cw_2', 'cw_stub_e']),
    halfWidth: 2.5,
    isMainRoute: false,
  },
  {
    id: 'seg_cs_meadow',
    from: 'cw_jct',
    to: 'cs_4',
    points: pts(['cw_jct', 'cs_1', 'cs_2', 'cs_3', 'cs_4']),
    halfWidth: 3.1,
    isMainRoute: true,
  },
  {
    id: 'seg_cs_to_bottom',
    from: 'cs_4',
    to: 'e_bottom',
    points: pts(['cs_4', { x: 22, z: 93 }, 'e_bottom']),
    halfWidth: 2.9,
    isMainRoute: true,
  },
  {
    id: 'seg_cs_south_end',
    from: 'cs_4',
    to: 'cs_south_end',
    points: pts(['cs_4', { x: 18, z: 95 }, 'cs_south_end']),
    halfWidth: 2.6,
    isMainRoute: false,
  },

  // 4. Western Forest Clearing & SW Diagonal Loop + Finger Spurs
  {
    id: 'seg_w_loop_top',
    from: 'w_jct',
    to: 'w_fork',
    points: pts(['w_jct', 'w_crest', 'w_bend', 'w_fork']),
    halfWidth: 3.0,
    isMainRoute: false,
  },
  {
    id: 'seg_w_bend_stub',
    from: 'w_bend',
    to: 'w_bend_stub',
    points: pts(['w_bend', 'w_bend_stub']),
    halfWidth: 2.5,
    isMainRoute: false,
  },
  {
    id: 'seg_w_far_branch',
    from: 'w_fork',
    to: 'w_far_end',
    points: pts(['w_fork', 'w_far_mid', { x: -78, z: -13 }, 'w_far_end']),
    halfWidth: 2.8,
    isMainRoute: false,
  },
  {
    id: 'seg_sw_diag',
    from: 'w_fork',
    to: 'cw_jct',
    points: pts(['w_fork', 'sw_1', 'sw_2', 'cw_jct']),
    halfWidth: 3.0,
    isMainRoute: false,
  },
  {
    id: 'seg_sw_finger_ne',
    from: 'sw_1',
    to: 'sw_finger_ne',
    points: pts(['sw_1', 'sw_finger_ne']),
    halfWidth: 2.5,
    isMainRoute: false,
  },
  {
    id: 'seg_sw_finger_1',
    from: 'sw_1',
    to: 'sw_finger_1',
    points: pts(['sw_1', 'sw_finger_1']),
    halfWidth: 2.6,
    isMainRoute: false,
  },
  {
    id: 'seg_sw_finger_2',
    from: 'sw_2',
    to: 'sw_finger_2',
    points: pts(['sw_2', 'sw_finger_2']),
    halfWidth: 2.6,
    isMainRoute: false,
  },
];

/**
 * Mila's starting base: "LEŚNY DOM" (Point 1 on the reference map)
 * Sitting right by the eastern bend driveway spur, facing the blue road.
 */
export const LESNY_DOM_BASE: BaseDef = {
  name: 'LEŚNY DOM',
  x: 31.0,
  z: 10.5,
  rotY: -2.95,
  spawnX: 28.5,
  spawnZ: -3.0,
  spawnHeading: -0.2,
};

/**
 * Frozen ponds & reed marsh matching the upper valley pond in SZCZEG___1_97cb4178.png
 */
export const POND_DEFS = {
  mainStaw: {
    cx: -6,
    cz: -36,
    rx: 8.2,
    rz: 23.5,
  },
  upperBay: {
    cx: -7,
    cz: -70,
    rx: 5.2,
    rz: 13.5,
  },
  marshWest: {
    cx: -13,
    cz: -23,
    rx: 4.5,
    rz: 7.5,
  },
  westPond: {
    cx: -16,
    cz: -37,
    rx: 2.8,
    rz: 2.4,
  },
};

/**
 * Mountain cottages & guesthouses positioned accurately along the village pockets
 * from SZCZEG___1_97cb4178.png, kept strictly clear of blue roads, U-1a guide posts,
 * and ponds, facing the nearest street.
 */
export const COTTAGES: CottageDef[] = [
  // North-West strip along road (west of upper pond)
  { x: -24, z: -91, rotY: 1.24, scale: 1.0, variant: 0 },
  { x: -31, z: -79, rotY: 1.11, scale: 1.0, variant: 1 },
  { x: -41, z: -69, rotY: 1.98, scale: 0.95, variant: 2 },

  // Central-west strip near pond & junction
  { x: -38, z: -36, rotY: 1.94, scale: 1.0, variant: 1 },
  { x: -32, z: -22, rotY: 1.38, scale: 1.0, variant: 2 },
  { x: -76, z: -2, rotY: -3.04, scale: 0.95, variant: 0 },

  // Western meadow & forest clearing cottages (left side of map)
  { x: -62, z: -55, rotY: 2.45, scale: 1.0, variant: 3 },
  { x: -72, z: -28, rotY: 1.25, scale: 0.95, variant: 1 },
  { x: -80, z: -22, rotY: 2.95, scale: 1.05, variant: 0 },
  { x: -91, z: -22, rotY: 3.05, scale: 1.0, variant: 2 },
  { x: -64, z: 2, rotY: 0.95, scale: 1.0, variant: 1 },
  { x: -63, z: 16, rotY: 1.35, scale: 0.95, variant: 0 },

  // Cottages between central-west & SW diagonal
  { x: -38, z: 22, rotY: -2.57, scale: 1.0, variant: 2 },
  { x: -27, z: 32, rotY: 1.18, scale: 1.0, variant: 1 },

  // Inner valley cottages (west of eastern road; eastern zone "1" has ONLY Leśny Dom!)
  { x: 15, z: -7, rotY: 1.49, scale: 1.0, variant: 2 },
  { x: 19, z: 5, rotY: 2.03, scale: 0.95, variant: 0 },
  { x: 14, z: 46, rotY: 1.48, scale: 0.95, variant: 2 },

  // Lower-West & Southern Valley cottages
  { x: -16, z: 56, rotY: 1.15, scale: 1.05, variant: 3 },
  { x: -9, z: 72, rotY: 1.12, scale: 1.0, variant: 0 },
  { x: -2, z: 86, rotY: 1.15, scale: 0.95, variant: 2 },
];

/**
 * Closed valley patrol loop for the Forestry Guard ("Straż Leśna") 4x4 vehicle
 */
export const FOREST_GUARD_LOOP: Array<{ x: number; z: number }> = pts([
  'e_base_jct',
  'e_curve',
  'e_bend',
  { x: 38, z: 24 },
  'e_south1',
  'e_spur3_top',
  'e_south2',
  'e_south3',
  { x: 24, z: 93 },
  'e_bottom',
  { x: 22, z: 93 },
  'cs_4',
  'cs_3',
  'cs_2',
  'cs_1',
  'cw_jct',
  'cw_3',
  'cw_2',
  'cw_1',
  'w_jct',
  'nw_pre_jct',
  'nw_mid',
  'nw_upper',
  { x: -14, z: -89 },
  'nw_top',
  { x: -6, z: -98.8 },
  'e_top',
  { x: 1, z: -84 },
  'e_upper',
  'e_mid1',
  { x: 13, z: -36 },
  'e_mid2',
  { x: 24, z: -19 },
]);

/**
 * Scheduled PKS Bus route passing right past Mila's "LEŚNY DOM" base on the eastern valley road
 */
export const PKS_BUS_ROUTE: Array<{ x: number; z: number }> = pts([
  'e_top',
  { x: 1, z: -84 },
  'e_upper',
  'e_mid1',
  { x: 13, z: -36 },
  'e_mid2',
  { x: 24, z: -19 },
  'e_base_jct',
  'e_curve',
  'e_bend',
  { x: 38, z: 24 },
  'e_south1',
  'e_spur3_top',
  'e_south2',
  'e_south3',
  { x: 24, z: 93 },
  'e_bottom',
]);

export interface SampledSegment {
  segment: RoadSegment;
  samples: Array<{ x: number; z: number; distAlong: number }>;
  totalLength: number;
}

export function buildSampledSegments(): SampledSegment[] {
  return ROAD_SEGMENTS.map((segment) => {
    const raw = segment.points;
    const dense: Array<{ x: number; z: number; distAlong: number }> = [];
    let total = 0;

    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i];
      const b = raw[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const steps = Math.max(2, Math.ceil(len / 2.0));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const x = a.x + dx * t;
        const z = a.z + dz * t;
        if (dense.length > 0) {
          total += Math.hypot(x - dense[dense.length - 1].x, z - dense[dense.length - 1].z);
        }
        dense.push({ x, z, distAlong: total });
      }
    }
    const last = raw[raw.length - 1];
    if (dense.length > 0) {
      total += Math.hypot(last.x - dense[dense.length - 1].x, last.z - dense[dense.length - 1].z);
    }
    dense.push({ x: last.x, z: last.z, distAlong: total });

    return {
      segment,
      samples: dense,
      totalLength: total,
    };
  });
}

export const SAMPLED_SEGMENTS = buildSampledSegments();

export function nearestPointOnRoadNetwork(
  x: number,
  z: number
): { dist: number; halfWidth: number; px: number; pz: number } {
  let minDist = Infinity;
  let bestHalf = 3.0;
  let bestPx = x;
  let bestPz = z;

  for (let i = 0; i < SAMPLED_SEGMENTS.length; i++) {
    const seg = SAMPLED_SEGMENTS[i];
    const ptsArr = seg.samples;
    for (let j = 0; j < ptsArr.length - 1; j++) {
      const a = ptsArr[j];
      const b = ptsArr[j + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const wx = x - a.x;
      const wz = z - a.z;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
      const px = a.x + vx * t;
      const pz = a.z + vz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < minDist) {
        minDist = d;
        bestHalf = seg.segment.halfWidth;
        bestPx = px;
        bestPz = pz;
      }
    }
  }
  return { dist: minDist, halfWidth: bestHalf, px: bestPx, pz: bestPz };
}
