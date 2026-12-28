/**
 * Universal Engineering Graphics Data Model
 * Aligned with universal_engineering_graphics_solver_specification.md
 * Scope: KTU GMEST103 / EST110 + N.D. Bhatt, K. Venugopal, P.I. Varghese
 */

export type SyllabusModule =
  | 'M1_POINTS_LINES'
  | 'M2_PLANES_SOLIDS'
  | 'M3_SECTIONS'
  | 'M3_DEVELOPMENT'
  | 'M4_ISOMETRIC'
  | 'M5_PERSPECTIVE'
  | 'M5_ORTHOGRAPHIC';

export type PrimitiveType =
  | 'prism'
  | 'pyramid'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'hemisphere'
  | 'frustum_pyramid'
  | 'frustum_cone'
  | 'cube'
  | 'cuboid';

export interface Vec3D {
  x: number;
  y: number;
  z: number;
}

export interface UniversalSolid {
  id: string;
  primitive: PrimitiveType;
  sides: number;
  base_size: number;
  base_size_2?: number;
  top_size?: number;
  height: number;
  hollow_inner_size?: number;
}

// ---------------------------------------------------------------------------
// MODULE 1: UNIVERSAL LINE & TRACE CONSTRAINT MODEL (5-DOF)
// ---------------------------------------------------------------------------
export interface LineConstraints {
  labels: [string, string];
  x1: number;
  y1: number | null;
  z1: number | null;
  x2: number | null;
  y2: number | null;
  z2: number | null;
  xm: number | null;
  ym: number | null;
  zm: number | null;
  q1_signs: { y: 1 | -1 | 0; z: 1 | -1 | 0 };
  q2_signs: { y: 1 | -1 | 0; z: 1 | -1 | 0 };
  true_length: number | null;
  fv_length: number | null;
  tv_length: number | null;
  projector_dist: number | null;
  theta_hp_deg: number | null;
  phi_vp_deg: number | null;
  alpha_fv_deg: number | null;
  beta_tv_deg: number | null;
  vt_z: number | null;
  ht_y: number | null;
  vt_projector_dist_from_1: number | null;
  ht_projector_dist_from_1: number | null;
  z_trend: 'ascending' | 'descending' | 'any';
  y_trend: 'receding' | 'approaching' | 'any';
}

// ---------------------------------------------------------------------------
// MODULES 2 & 3: UNIVERSAL SOLID, MULTI-STAGE TILT, SECTION & DEVELOPMENT
// ---------------------------------------------------------------------------
export type TiltConstraintType =
  | 'axis_true_angle'
  | 'axis_apparent_angle'
  | 'base_true_angle'
  | 'resting_edge_angle'
  | 'slant_face_on_plane'
  | 'slant_face_vertical'
  | 'generator_on_plane'
  | 'lateral_face_on_plane'
  | 'freely_suspended_corner'
  | 'freely_suspended_edge';

export interface TiltStage {
  enabled: boolean;
  target_plane: 'HP' | 'VP';
  constraint_type: TiltConstraintType;
  angle_deg: number | null;
}

export interface UniversalSectionPlane {
  enabled: boolean;
  definition_mode:
    | 'AIP_perp_VP'
    | 'AVP_perp_HP'
    | 'horizontal_parallel_HP'
    | 'frontal_parallel_VP'
    | 'profile_perp_both'
    | 'implicit_true_shape';
  angle_deg: number;
  anchor_mode:
    | 'axis_from_base'
    | 'axis_from_apex'
    | 'axis_from_midpoint'
    | 'distance_from_axis'
    | 'passes_through_point'
    | 'through_resting_edge';
  offset_mm: number;
  offset_sign: 1 | -1;
  implicit_target?: {
    shape:
      | 'isosceles_triangle'
      | 'equilateral_triangle'
      | 'square'
      | 'rhombus'
      | 'trapezium'
      | 'parabola'
      | 'hyperbola';
    target_altitude_mm?: number;
    target_base_mm?: number;
  };
}

export interface UniversalDevelopment {
  enabled: boolean;
  method: 'parallel_line' | 'radial_line' | 'triangulation';
  keep_portion: 'lower' | 'upper' | 'full';
  seam_location: 'shortest_edge' | 'longest_edge' | 'front_generator' | 'specific_edge';
  geodesic_path?: {
    enabled: boolean;
    loops: number;
    start_height_ratio: number;
    end_height_ratio: number;
  };
}
