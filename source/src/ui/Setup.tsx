import { deadVolume } from '../engine/column';
import type { Project } from '../app/project';
import { NumberField, SelectField } from './fields';

type Update = (change: Partial<Project>) => void;

export function Setup({ project: p, update }: { project: Project; update: Update }) {
  const estimate = deadVolume(p.column) / p.flow;
  const column = (change: Partial<Project['column']>) =>
    update({ column: { ...p.column, ...change } });
  return (
    <section aria-labelledby="setup-h">
      <h2 id="setup-h">1. Instrument and column</h2>
      <div class="grid">
        <NumberField
          label="Column length"
          unit="mm"
          value={p.column.length}
          onChange={(length) => column({ length })}
        />
        <NumberField
          label="Inner diameter"
          unit="mm"
          value={p.column.diameter}
          onChange={(diameter) => column({ diameter })}
        />
        <NumberField
          label="Particle size"
          unit="µm"
          value={p.column.particle}
          onChange={(particle) => column({ particle })}
        />
        <NumberField
          label="Flow rate"
          unit="mL/min"
          value={p.flow}
          onChange={(flow) => update({ flow })}
          hint="The same for every run."
        />
        <NumberField
          label="Dwell volume"
          unit="mL"
          value={p.dwellVolume}
          onChange={(dwellVolume) => update({ dwellVolume })}
          hint="From the mixer to the column inlet. Use your instrument's measured value: a wrong one shifts every prediction."
        />
        <NumberField
          label="Dead time t0"
          unit="min"
          value={p.t0}
          onChange={(t0) => update({ t0 })}
          onEmpty={() => update({ t0: null })}
          placeholder={Number.isFinite(estimate) ? `${estimate.toFixed(2)} (estimated)` : ''}
          hint="Time of an unretained peak, such as uracil. Leave empty to estimate it from the column size."
        />
        <SelectField
          label="Peak widths are measured at"
          value={p.widthKind}
          onChange={(widthKind) => update({ widthKind })}
          options={[
            ['half-height', 'Half height'],
            ['baseline', 'Baseline (tangent)'],
          ]}
        />
      </div>
    </section>
  );
}
