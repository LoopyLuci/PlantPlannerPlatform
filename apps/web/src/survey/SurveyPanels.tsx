import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { DesignView, SpeciesSummary } from '../api';
import { ASSETS, assetById, CATEGORY_LABEL, sizeLabel, type Asset, type AssetCategory } from './assets';
import { MAX_PLAN_BYTES, parsePlacementsCsv } from './csv';
import { descendantIds } from './placed';
import {
  areaM2,
  elevationProfile,
  elevationX,
  elevationY,
  heightRangeM,
  nextPoint,
  perimeterM,
  profileLengthM,
  profileMaxHeightM,
} from './geometry';
import { FEEDBACK_KINDS, feedbackUrl, validateFeedback, type FeedbackKind } from './feedback';
import { newId, SurveyError, type PlacedObject, type PlantPlacement, type Site, type SurveyPoint } from './model';
import { TURN_STEPS_DEG, type SurveySettings } from './settings';

// ---- Sites ----

export function SitesList(props: {
  sites: Site[];
  selectedId: string | null;
  persistent: boolean;
  onSelect: (id: string) => void;
  onCreate: (name: string) => void;
  /** Called with the .sitescan the person chose. The file is only read. */
  onImport: (file: File) => void;
}) {
  const [name, setName] = useState('');
  const importInput = useRef<HTMLInputElement>(null);
  return (
    <section className="survey-section" aria-labelledby="survey-sites-title">
      <h2 id="survey-sites-title" className="survey-h">Sites</h2>
      <form
        className="survey-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() === '') return;
          props.onCreate(name.trim());
          setName('');
        }}
      >
        <label className="survey-field grow">
          <span>New site name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Front garden" maxLength={80} />
        </label>
        <button type="submit" disabled={name.trim() === ''}>Create site</button>
      </form>
      <div className="survey-row">
        <button type="button" className="ghost" onClick={() => importInput.current?.click()}>
          Import a .sitescan from a phone
        </button>
        <input
          ref={importInput}
          type="file"
          accept=".sitescan,application/zip"
          className="sr-only"
          aria-label="Survey file to import"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) props.onImport(file);
          }}
        />
      </div>
      <p className="muted small">An imported copy is a new site in this browser. The file itself is not changed, and nothing is sent back to the phone.</p>
      {props.sites.length === 0 ? (
        <p className="muted small">
          No sites yet. Create one, then measure its points as you walk the plot. Sites are saved in this browser and work without a connection.
        </p>
      ) : (
        <ul className="survey-site-list">
          {props.sites.map((site) => (
            <li key={site.id}>
              <button
                type="button"
                className="survey-site-card"
                aria-current={site.id === props.selectedId ? 'true' : undefined}
                onClick={() => props.onSelect(site.id)}
              >
                <strong>{site.name}</strong>
                <span className="muted small">
                  {site.points.length} points · {areaM2(site.points).toFixed(1)} m²
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!props.persistent && (
        <p className="survey-warn small" role="status">
          This browser cannot keep sites between visits. Export a .sitescan before you close this tab.
        </p>
      )}
    </section>
  );
}

// ---- Points ----

interface PointForm {
  label: string;
  distance: string;
  bearing: string;
  height: string;
  note: string;
}
const EMPTY_FORM: PointForm = { label: '', distance: '', bearing: '', height: '', note: '' };

export function PointsPanel(props: {
  site: Site;
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  onAdd: (point: SurveyPoint) => void;
  onRemoveLast: () => void;
}) {
  const { site } = props;
  const [form, setForm] = useState<PointForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const isOrigin = site.points.length === 0;

  function add() {
    const height = form.height.trim() === '' ? null : Number(form.height);
    if (height !== null && !Number.isFinite(height)) {
      setError('Height must be a number, in metres.');
      return;
    }
    if (!isOrigin && form.distance.trim() === '') {
      setError('Enter the distance from the last point, in metres.');
      return;
    }
    if (!isOrigin && form.bearing.trim() === '') {
      setError('Enter the bearing from north, in degrees.');
      return;
    }
    try {
      const point = nextPoint(site.points, {
        id: newId('p'),
        label: form.label,
        distanceM: isOrigin ? 0 : Number(form.distance),
        bearingDeg: isOrigin ? 0 : Number(form.bearing),
        heightM: height,
        note: form.note,
      });
      props.onAdd(point);
      setForm(EMPTY_FORM);
      setError(null);
    } catch (e) {
      setError(e instanceof SurveyError ? e.message : 'That point could not be added.');
    }
  }

  return (
    <section className="survey-section" aria-labelledby="survey-points-title">
      <h2 id="survey-points-title" className="survey-h">Points</h2>
      <p className="muted small">
        {isOrigin
          ? 'The first point is the origin. Give it a label and, if you measured it, a height.'
          : 'Measure from the last point: how far, and which way from north. You can also click the plan with the Add point tool.'}
      </p>
      <div className="survey-grid">
        <label className="survey-field">
          <span>Label</span>
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Tree A" maxLength={60} />
        </label>
        {!isOrigin && (
          <>
            <label className="survey-field">
              <span>Distance (m)</span>
              <input inputMode="decimal" value={form.distance} onChange={(e) => setForm({ ...form, distance: e.target.value })} />
            </label>
            <label className="survey-field">
              <span>Bearing (°)</span>
              <input inputMode="decimal" value={form.bearing} onChange={(e) => setForm({ ...form, bearing: e.target.value })} />
            </label>
          </>
        )}
        <label className="survey-field">
          <span>Height above origin (m), optional</span>
          <input inputMode="decimal" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} />
        </label>
        <label className="survey-field grow">
          <span>Note, optional</span>
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={200} />
        </label>
      </div>
      {error && <p className="survey-error small" role="alert">{error}</p>}
      <div className="survey-row">
        <button type="button" onClick={add}>Add point</button>
        <button type="button" className="ghost" disabled={site.points.length === 0} onClick={props.onRemoveLast}>
          Remove last point
        </button>
      </div>
      {site.points.length > 0 && (
        <ol className="survey-point-list">
          {site.points.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                className="survey-point-row"
                aria-pressed={props.selectedIndex === i}
                onClick={() => props.onSelect(i)}
              >
                <span>
                  {i + 1}. {p.label}
                </span>
                <span className="muted small">{pointDetails(p)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function pointDetails(p: SurveyPoint): string {
  const parts: string[] = [];
  if (p.distanceM !== null && p.bearingDeg !== null) {
    parts.push(`${p.distanceM.toFixed(2)} m at ${p.bearingDeg.toFixed(0)}°`);
  } else {
    parts.push('origin');
  }
  if (p.heightM !== null) parts.push(`height ${p.heightM.toFixed(2)} m`);
  parts.push(`x ${p.x.toFixed(2)}, y ${p.y.toFixed(2)} m`);
  if (p.note) parts.push(p.note);
  return parts.join(' · ');
}

// ---- Assets ----

const CATEGORY_ORDER: AssetCategory[] = ['bed', 'pot', 'plant'];

export function AssetsPanel(props: {
  armedAsset: Asset | null;
  onArm: (asset: Asset | null) => void;
  selected: PlacedObject | null;
  selectedName: string | null;
  inPot: boolean;
  removeCount: number;
  turnStepDeg: number;
  onTurn: (sign: 1 | -1) => void;
  onRemoveSelected: () => void;
}) {
  return (
    <section className="survey-section" aria-labelledby="survey-assets-title">
      <h2 id="survey-assets-title" className="survey-h">Beds, pots and plants</h2>
      <p className="muted small">
        Pick an item, then click the plan to put it down. A plant put in a pot or bed goes into it when plant snapping is on (Settings).
        Drag an item on the plan to move it.
      </p>
      {CATEGORY_ORDER.map((category) => (
        <div key={category} className="survey-asset-group">
          <h3 className="survey-h3">{CATEGORY_LABEL[category]}s</h3>
          <div className="survey-asset-grid">
            {ASSETS.filter((a) => a.category === category).map((asset) => (
              <button
                key={asset.id}
                type="button"
                className="survey-asset"
                aria-pressed={props.armedAsset?.id === asset.id}
                onClick={() => props.onArm(props.armedAsset?.id === asset.id ? null : asset)}
              >
                <span className="survey-asset-name">{asset.name}</span>
                <span className="muted small">{sizeLabel(asset)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {props.selected ? (
        <div className="survey-selected" role="group" aria-label="Selected item">
          <p>
            <strong>{props.selectedName}</strong>
            {props.inPot ? ' (in a pot or bed)' : ''}
          </p>
          <div className="survey-row">
            <button type="button" className="ghost" onClick={() => props.onTurn(-1)}>
              Turn left ({props.turnStepDeg}°)
            </button>
            <button type="button" className="ghost" onClick={() => props.onTurn(1)}>
              Turn right ({props.turnStepDeg}°)
            </button>
            <button type="button" className="danger-outline" onClick={props.onRemoveSelected}>
              Remove{props.removeCount > 0 ? ` (and ${props.removeCount} inside)` : ''}
            </button>
          </div>
        </div>
      ) : (
        <p className="muted small">Select an item on the plan to turn, move or remove it.</p>
      )}
    </section>
  );
}

// ---- Plants ----

export function PlantsPanel(props: {
  site: Site;
  design: DesignView | null;
  onImport: (plants: PlantPlacement[], message: string) => void;
  onUseDesign: (plants: PlantPlacement[], message: string) => void;
  onRemove: () => void;
  onError: (message: string) => void;
  speciesByUrn: ReadonlyMap<string, SpeciesSummary>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PLAN_BYTES) {
      props.onError('That file is too large to be a planting plan.');
      return;
    }
    try {
      const plants = parsePlacementsCsv(await file.text());
      props.onImport(plants, `Imported ${plants.length} plants. Their positions are in metres from the plan origin.`);
    } catch (err) {
      props.onError(err instanceof SurveyError ? err.message : 'Could not read that file.');
    }
  }

  const designPlants = props.design?.placements ?? [];
  return (
    <section className="survey-section" aria-labelledby="survey-plants-title">
      <h2 id="survey-plants-title" className="survey-h">Plants</h2>
      <p className="muted small">
        {props.site.plants.length === 0
          ? 'No plants yet. Import the placements.csv that design.export_planting_plan writes, or take the plants from the open design.'
          : `${props.site.plants.length} plants. The 3D view draws each one as a canopy sized from its planned footprint.`}
      </p>
      <div className="survey-row">
        <button type="button" className="ghost" onClick={() => fileInput.current?.click()}>
          Import planting plan (CSV)
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv,text/plain"
          className="sr-only"
          aria-label="Planting plan file"
          onChange={(e) => void onFile(e)}
        />
        <button
          type="button"
          className="ghost"
          disabled={designPlants.length === 0}
          onClick={() => {
            const plants: PlantPlacement[] = designPlants.map((p) => {
              const species = props.speciesByUrn.get(p.speciesUrn);
              return {
                id: p.id,
                speciesUrn: p.speciesUrn,
                commonName: species?.commonName ?? p.speciesUrn,
                scientificName: species?.scientificName ?? '',
                xM: p.x,
                yM: p.y,
                footprintM: p.footprintM,
                pinned: p.pinned,
              };
            });
            props.onUseDesign(
              plants,
              `Took ${plants.length} plants from ${props.design?.name ?? 'the design'}. Their positions are metres from the design's origin, which may not be this survey's first point.`,
            );
          }}
        >
          Use plants from the open design
        </button>
        {props.site.plants.length > 0 && (
          <button type="button" className="danger-outline" onClick={props.onRemove}>
            Remove imported plants
          </button>
        )}
      </div>
    </section>
  );
}

// ---- Side view ----

const SVG_WIDTH = 640;
const SVG_HEIGHT = 180;

export function ElevationPanel({ site }: { site: Site }) {
  if (site.points.length < 2) return null;
  const profile = elevationProfile(site.points);
  const length = profileLengthM(profile);
  const maxH = profileMaxHeightM(profile);
  const groundY = SVG_HEIGHT - 24;
  return (
    <section className="survey-section" aria-labelledby="survey-side-title">
      <h2 id="survey-side-title" className="survey-h">Side view</h2>
      <svg className="survey-elevation" viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`} role="img" aria-label={`Side view of ${site.points.length} points`}>
        <line x1={24} x2={SVG_WIDTH - 24} y1={groundY} y2={groundY} className="survey-elev-ground" />
        <polyline
          fill="none"
          className="survey-elev-line"
          points={profile
            .map((p) => `${elevationX(p.distanceM, length, SVG_WIDTH).toFixed(1)},${elevationY(p.heightM ?? 0, maxH, SVG_HEIGHT).toFixed(1)}`)
            .join(' ')}
        />
        {profile.map((p, i) => {
          const x = elevationX(p.distanceM, length, SVG_WIDTH);
          const y = elevationY(p.heightM ?? 0, maxH, SVG_HEIGHT);
          return (
            <circle key={site.points[i].id} cx={x} cy={y} r={5} className={p.heightM === null ? 'survey-elev-dot hollow' : 'survey-elev-dot'}>
              <title>{`${site.points[i].label}: ${p.heightM === null ? 'no height, on the ground' : `${p.heightM.toFixed(2)} m`}`}</title>
            </circle>
          );
        })}
      </svg>
      <p className="muted small">
        Across the survey from the origin, and height above the origin's ground. Hollow points have no height and sit on the ground.
      </p>
    </section>
  );
}

// ---- 3D view ----

export function ScenePanel({ site }: { site: Site }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || !container.current) return;
    let dispose: (() => void) | null = null;
    let cancelled = false;
    setError(null);
    import('./SurveyScene')
      .then((mod) => {
        if (cancelled || !container.current) return;
        dispose = mod.mountSurveyScene(container.current, site);
      })
      .catch(() => {
        if (!cancelled) setError('The 3D view could not start in this browser. The plan and side view still work.');
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [open, site]);

  return (
    <section className="survey-section" aria-labelledby="survey-3d-title">
      <h2 id="survey-3d-title" className="survey-h">3D view</h2>
      <p className="muted small">Walk around the site in perspective. Drag to orbit, scroll to zoom. Points are blue markers, beds and pots are drawn to size.</p>
      <button type="button" aria-pressed={open} onClick={() => setOpen((v) => !v)} disabled={site.points.length === 0 && site.plants.length === 0 && site.placed.length === 0}>
        {open ? 'Hide 3D view' : 'View in 3D'}
      </button>
      {error && <p className="survey-error small" role="alert">{error}</p>}
      {open && <div ref={container} className="survey-scene" />}
    </section>
  );
}

// ---- Settings ----

export function SettingsPanel(props: { settings: SurveySettings; onChange: (patch: Partial<SurveySettings>) => void }) {
  return (
    <section className="survey-section" aria-labelledby="survey-settings-title">
      <h2 id="survey-settings-title" className="survey-h">Settings</h2>
      <div className="survey-grid">
        <label className="survey-field">
          <span>Turn step</span>
          <select value={props.settings.turnStepDeg} onChange={(e) => props.onChange({ turnStepDeg: Number(e.target.value) })}>
            {TURN_STEPS_DEG.map((deg) => (
              <option key={deg} value={deg}>
                {deg}°
              </option>
            ))}
          </select>
        </label>
        <label className="survey-check">
          <input type="checkbox" checked={props.settings.snapPlants} onChange={(e) => props.onChange({ snapPlants: e.target.checked })} />
          <span>Put a plant into the pot or bed it is dropped on</span>
        </label>
      </div>
      <p className="muted small">These settings are kept in this browser.</p>
    </section>
  );
}

// ---- Export and feedback ----

export function ExportPanel(props: {
  site: Site;
  canShare: boolean;
  onSave: () => void;
  onShare: () => void;
  message: string | null;
}) {
  return (
    <section className="survey-section" aria-labelledby="survey-export-title">
      <h2 id="survey-export-title" className="survey-h">Export</h2>
      <p className="muted small">
        A .sitescan holds the survey, a CSV of the points, the placed items and checksums. It opens without this app, and Plant Survey on a phone can read its site.json.
      </p>
      <div className="survey-row">
        <button type="button" onClick={props.onSave}>Save .sitescan</button>
        {props.canShare && (
          <button type="button" className="ghost" onClick={props.onShare}>
            Share .sitescan
          </button>
        )}
      </div>
      {props.message && <p className="muted small" role="status">{props.message}</p>}
      <p className="muted small">{siteSummary(props.site)}</p>
    </section>
  );
}

function siteSummary(site: Site): string {
  const heights = heightRangeM(site.points);
  const perimeter = perimeterM(site.points).toFixed(2);
  const area = areaM2(site.points).toFixed(2);
  const range = heights ? `heights ${heights.min.toFixed(2)} to ${heights.max.toFixed(2)} m` : 'no heights measured yet';
  return `${site.points.length} points · area ${area} m² · perimeter ${perimeter} m · ${range}`;
}

export function FeedbackPanel(props: { appVersion: string }) {
  const [kind, setKind] = useState<FeedbackKind>('feature');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [sent, setSent] = useState(false);

  function send() {
    const draft = { kind, title, details };
    const found = validateFeedback(draft);
    setProblems(found);
    setSent(false);
    if (found.length > 0) return;
    const url = feedbackUrl(draft, props.appVersion, navigator.userAgent || 'unknown browser');
    window.open(url, '_blank', 'noopener,noreferrer');
    setSent(true);
  }

  return (
    <section className="survey-section" aria-labelledby="survey-feedback-title">
      <h2 id="survey-feedback-title" className="survey-h">Feedback</h2>
      <p className="muted small">
        Opens a new GitHub issue with your text filled in. Check it there before you send it. No account is needed to read this page.
      </p>
      <div className="survey-grid">
        <label className="survey-field">
          <span>Kind</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as FeedbackKind)}>
            {FEEDBACK_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="survey-field grow">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} />
        </label>
      </div>
      <label className="survey-field">
        <span>{kind === 'bug' ? 'What went wrong' : 'The idea'}</span>
        <textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} />
      </label>
      {problems.map((p) => (
        <p key={p} className="survey-error small" role="alert">{p}</p>
      ))}
      {sent && <p className="muted small" role="status">The GitHub page opened in a new tab.</p>}
      <button type="button" onClick={send}>Open GitHub issue</button>
    </section>
  );
}

// ---- Helpers shared with the container ----

export function selectedObjectInfo(objects: PlacedObject[], id: string | null): { obj: PlacedObject | null; asset: Asset | null; removeCount: number } {
  const obj = objects.find((o) => o.id === id) ?? null;
  const asset = obj ? assetById(obj.assetId) ?? null : null;
  const removeCount = obj ? descendantIds(objects, obj.id).size : 0;
  return { obj, asset, removeCount };
}

