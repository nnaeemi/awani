// Prototype-only panel for trying the settings by hand. In the real build
// these become a config file.

import { Link } from 'react-router-dom';
import type { BookSettings, Direction } from './directions';

interface Props {
  direction: Direction;
  directions: Direction[];
  settings: BookSettings;
  onChange: (s: BookSettings) => void;
  onReset: () => void;
  onClose: () => void;
}

function Choice<K extends keyof BookSettings>({
  label,
  field,
  options,
  settings,
  onChange,
}: {
  label: string;
  field: K;
  options: [BookSettings[K], string][];
  settings: BookSettings;
  onChange: (s: BookSettings) => void;
}) {
  return (
    <label className="wb-tune-row">
      <span>{label}</span>
      <select
        value={String(settings[field])}
        onChange={(e) => {
          const picked = options.find(([v]) => String(v) === e.target.value);
          if (picked) onChange({ ...settings, [field]: picked[0] });
        }}
      >
        {options.map(([v, text]) => (
          <option key={String(v)} value={String(v)}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TuningPanel({ direction, directions, settings, onChange, onReset, onClose }: Props) {
  const paper = (key: keyof BookSettings['paper'], label: string) => (
    <label className="wb-tune-row">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={settings.paper[key]}
        onChange={(e) => onChange({ ...settings, paper: { ...settings.paper, [key]: Number(e.target.value) } })}
      />
    </label>
  );
  const common = { settings, onChange };
  return (
    <div className="wb-drawer-backdrop" onClick={onClose}>
      <div className="wb-tuning" role="dialog" aria-modal="true" aria-label="Tune the prototype" onClick={(e) => e.stopPropagation()}>
        <div className="wb-drawer-head">
          <h2>Tune</h2>
          <button type="button" className="wb-link" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        <p className="wb-small">
          {direction.id.toUpperCase()}, {direction.name}. {direction.summary}
        </p>
        <p className="wb-tune-dirs">
          {directions.map((d) => (
            <Link key={d.id} to={`/book/${d.id}`} aria-current={d.id === direction.id ? 'page' : undefined} onClick={onClose}>
              {d.id.toUpperCase()} {d.name}
            </Link>
          ))}
        </p>
        <Choice label="Page turn" field="turn" options={[['curl', 'Curl'], ['slide', 'Slide'], ['fold', 'Fold']]} {...common} />
        <label className="wb-tune-row">
          <span>Turn speed</span>
          <input
            type="range"
            min={300}
            max={1400}
            step={20}
            value={settings.speed}
            onChange={(e) => onChange({ ...settings, speed: Number(e.target.value) })}
          />
          <output>{settings.speed} ms</output>
        </label>
        <Choice label="Turn hint" field="hint" options={[['peek', 'Page edges'], ['ribbon', 'Ribbon'], ['tab', 'Pull tab'], ['none', 'None']]} {...common} />
        <Choice label="Demo turn on the cover" field="nudge" options={[[true, 'On'], [false, 'Off']]} {...common} />
        <Choice
          label="Details flap"
          field="flap"
          options={[['gatefold', 'Gatefold'], ['fold-down', 'Fold-down strips'], ['tri-fold', 'Tri-fold photo'], ['sheet', 'Plain sheet (fallback)']]}
          {...common}
        />
        <Choice label="Photos" field="photo" options={[['plate', 'Plate with mat'], ['bleed', 'Full bleed'], ['tucked', 'Tucked in corners']]} {...common} />
        <Choice label="Type" field="fonts" options={[['garamond-lora', 'Cormorant and Lora'], ['garamond-inter', 'Cormorant and Inter']]} {...common} />
        <Choice label="Desktop" field="desktop" options={[['spread', 'Two-page spread'], ['single', 'One large page']]} {...common} />
        {paper('grain', 'Paper grain')}
        {paper('creases', 'Fold creases')}
        {paper('edges', 'Worn edges')}
        {paper('gutter', 'Spine shadow')}
        <button type="button" className="wb-button wb-button--quiet" onClick={onReset}>
          Reset to direction {direction.id.toUpperCase()}
        </button>
      </div>
    </div>
  );
}
