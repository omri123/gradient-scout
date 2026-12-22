/** Units everywhere in the engine: minutes, mL, °C, and organic fraction phi = %B / 100. */

/** One corner of a gradient program as set on the pump. Composition is linear between corners. */
export interface GradientPoint {
  t: number;
  phi: number;
}

/** Corners in time order, starting at t = 0. The last composition is held indefinitely. */
export type GradientProgram = readonly GradientPoint[];

/** What the engine needs to know about one run besides its gradient program. */
export interface RunConditions {
  program: GradientProgram;
  /** Column dead time. */
  t0: number;
  /** Dwell time: how long the gradient takes to travel from the mixer to the column inlet. */
  tD: number;
  /** Column temperature, °C. Only used by models fitted with a temperature term. */
  temperature: number;
}

/**
 * LSS retention model: log10 k = logKw(T) - S(T) * phi, both linear in temperature:
 * logKw(T) = logKw + dLogKw * (T - tRef), S(T) = S + dS * (T - tRef).
 */
export interface RetentionModel {
  logKw: number;
  S: number;
  dLogKw: number;
  dS: number;
  tRef: number;
}
