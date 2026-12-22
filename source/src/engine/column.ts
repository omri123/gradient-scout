export interface Column {
  /** mm */
  length: number;
  /** mm */
  diameter: number;
  /** µm */
  particle: number;
}

/** Dead volume estimate Vm = 0.5 L dc^2 (mL, with L and dc in cm). */
export const deadVolume = (c: Column): number => 0.5 * (c.length / 10) * (c.diameter / 10) ** 2;

/** Reduced plate height assumed when no measured widths are available. See docs/METHODS.md. */
export const ASSUMED_REDUCED_PLATE_HEIGHT = 3;

/** Plate number estimate N = L / (h dp). */
export const estimatePlates = (c: Column): number =>
  (c.length * 1000) / (ASSUMED_REDUCED_PLATE_HEIGHT * c.particle);
