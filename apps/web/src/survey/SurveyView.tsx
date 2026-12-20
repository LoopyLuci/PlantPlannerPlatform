import { useEffect, useState } from 'react';
import type { DesignView, SpeciesSummary } from '../api';
import './survey.css';
import { assetById, type Asset } from './assets';
import { areaM2, measureFromLast, moveTo, nextPoint, perimeterM } from './geometry';
import { EditHistory } from './history';
import { descendantIds, moveObject, removeObject, snapTarget, turnObject } from './placed';
import { emptySite, newId, SurveyError, type PlacedObject, type PlantPlacement, type Site, type SurveyPoint } from './model';
import { buildSitescan, sitescanFileName } from './sitescan';
import { importSitescan, MAX_SITESCAN_BYTES } from './sitescan-import';
import { loadSettings, saveSettings, type SurveySettings } from './settings';
import { openSiteStore, type SiteStore } from './storage';
import { ExportPanel, FeedbackPanel, AssetsPanel, ElevationPanel, PointsPanel, PlantsPanel, ScenePanel, SettingsPanel, SitesList } from './SurveyPanels';
import { SurveyPlan, type Selection, type Tool } from './SurveyPlan';

/** Kept in step with apps/web/package.json. */
export const WEB_APP_VERSION = '0.1.0';

export interface SurveyViewProps {
  design: DesignView | null;
  speciesByUrn: ReadonlyMap<string, SpeciesSummary>;
}

interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}

/**
 * The Survey window: the browser version of the Android Plant Survey. It measures a site from
 * distances and bearings, draws the plan and side view, places beds, pots and plants on the plan,
 * shows a 3D view, imports or takes the plants of a design, and exports a .sitescan. Every change
 * can be undone. Sites are kept in this browser and change no design.
 */
export function SurveyView({ design, speciesByUrn }: SurveyViewProps) {
  const [store, setStore] = useState<SiteStore | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [armed, setArmed] = useState<Asset | null>(null);
  const [settings, setSettings] = useState<SurveySettings>(() => loadSettings());
  const [notice, setNotice] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [history] = useState(() => new EditHistory<Site>());
  const [historyState, setHistoryState] = useState<HistoryState>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

  useEffect(() => {
    let cancelled = false;
    openSiteStore()
      .then(async (opened) => {
        const list = await opened.list();
        if (cancelled) return;
        setStore(opened);
        setSites(list);
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setNotice(`Could not open the survey sites: ${message(e)}`);
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const site = sites.find((s) => s.id === selectedId) ?? null;

  function syncHistory(): void {
    setHistoryState({
      canUndo: history.canUndo,
      canRedo: history.canRedo,
      undoLabel: history.undoLabel,
      redoLabel: history.redoLabel,
    });
  }

  /** Replaces the site in the list and in storage. With a label, the change is also recorded for undo. */
  function apply(next: Site, label?: string): void {
    if (label && site) history.record(label, site);
    setSites((prev) => prev.map((s) => (s.id === next.id ? next : s)));
    syncHistory();
    if (store) {
      store.save(next).catch((e: unknown) => setNotice(`Could not save this site: ${message(e)}`));
    }
  }

  function selectSite(id: string | null): void {
    setSelectedId(id);
    history.clear();
    syncHistory();
    setSelection(null);
    setArmed(null);
    setTool('select');
    setNotice(null);
    setExportMessage(null);
    setConfirmDelete(false);
  }

  function createSite(name: string): void {
    const next = emptySite(name);
    setSites((prev) => [...prev, next]);
    selectSite(next.id);
    store?.save(next).catch((e: unknown) => setNotice(`Could not save this site: ${message(e)}`));
  }

  /** Reads a .sitescan from the phone as a new site in this browser. The file is only read. */
  async function importFile(file: File): Promise<void> {
    if (file.size > MAX_SITESCAN_BYTES) {
      setNotice(`Could not import ${file.name}: the file is too large to be a survey export.`);
      return;
    }
    try {
      const { site: imported } = await importSitescan(new Uint8Array(await file.arrayBuffer()), file.name);
      setSites((prev) => [...prev, imported]);
      selectSite(imported.id);
      store?.save(imported).catch((e: unknown) => setNotice(`Could not save the imported site: ${message(e)}`));
      setNotice(`Imported ${imported.name} from ${file.name}: ${imported.points.length} points. The file was not changed.`);
    } catch (e) {
      setNotice(`Could not import ${file.name}: ${message(e)}`);
    }
  }

  function deleteSite(): void {
    if (!site) return;
    const id = site.id;
    setSites((prev) => prev.filter((s) => s.id !== id));
    selectSite(null);
    store?.remove(id).catch((e: unknown) => setNotice(`Could not delete the site: ${message(e)}`));
    setNotice(`Deleted ${site.name} from this browser.`);
  }

  function undo(): void {
    if (!site) return;
    const step = history.undo(site);
    if (!step) return;
    setSelection(null);
    apply(step.state);
    setNotice(`Undid: ${step.label}.`);
  }

  function redo(): void {
    if (!site) return;
    const step = history.redo(site);
    if (!step) return;
    setSelection(null);
    apply(step.state);
    setNotice(`Redid: ${step.label}.`);
  }

  // ---- Points ----

  function addPoint(point: SurveyPoint): void {
    if (!site) return;
    apply({ ...site, points: [...site.points, point] }, 'Add point');
    setNotice(`Added ${point.label}.`);
  }

  function addPointAt(x: number, y: number): void {
    if (!site) return;
    try {
      const m = measureFromLast(site.points, x, y);
      const point = nextPoint(site.points, {
        id: newId('p'),
        label: '',
        distanceM: m.distanceM,
        bearingDeg: m.bearingDeg,
        heightM: null,
        note: '',
      });
      apply({ ...site, points: [...site.points, point] }, 'Add point');
      setNotice(`Added ${point.label}: ${m.distanceM.toFixed(2)} m at ${m.bearingDeg.toFixed(0)}°.`);
    } catch (e) {
      setNotice(problem(e));
    }
  }

  function movePoint(index: number, x: number, y: number): void {
    if (!site) return;
    const moved = moveTo(site.points, index, x, y);
    if (!moved) {
      setNotice('That move would put this point on top of its neighbour, or it is the origin.');
      return;
    }
    apply({ ...site, points: moved }, 'Move point');
    setNotice(null);
  }

  function removeLastPoint(): void {
    if (!site || site.points.length === 0) return;
    apply({ ...site, points: site.points.slice(0, -1) }, 'Remove last point');
    setSelection(null);
    setNotice(null);
  }

  // ---- Plants ----

  function importPlants(plants: PlantPlacement[], text: string): void {
    if (!site) return;
    apply({ ...site, plants }, 'Import plants');
    setNotice(text);
  }

  function removePlants(): void {
    if (!site) return;
    apply({ ...site, plants: [] }, 'Remove imported plants');
    setNotice('Removed the imported plants. Points are kept.');
  }

  // ---- Assets ----

  function arm(asset: Asset | null): void {
    setArmed(asset);
    setTool(asset ? 'place' : 'select');
    setSelection(null);
    setNotice(null);
  }

  function placeAt(east: number, north: number): void {
    if (!site || !armed) return;
    const snap = armed.category === 'plant' && settings.snapPlants ? snapTarget(site.placed, east, north) : null;
    const obj: PlacedObject = snap
      ? { id: newId('o'), assetId: armed.id, eastM: snap.eastM, northM: snap.northM, upM: snap.upM, yawDeg: 0, parentId: snap.parentId }
      : { id: newId('o'), assetId: armed.id, eastM: east, northM: north, upM: 0, yawDeg: 0, parentId: null };
    apply({ ...site, placed: [...site.placed, obj] }, `Place ${armed.name}`);
    setSelection({ kind: 'object', id: obj.id });
    if (snap) {
      const parent = site.placed.find((o) => o.id === snap.parentId);
      const parentName = parent ? assetById(parent.assetId)?.name ?? 'the pot or bed' : 'the pot or bed';
      setNotice(`${armed.name} put into ${parentName}.`);
    } else {
      setNotice(`Placed ${armed.name}.`);
    }
  }

  function moveObjectTo(id: string, east: number, north: number): void {
    if (!site) return;
    const obj = site.placed.find((o) => o.id === id);
    if (!obj) return;
    const asset = assetById(obj.assetId);
    const snap =
      asset?.category === 'plant' && settings.snapPlants
        ? snapTarget(
            site.placed.filter((o) => o.id !== id),
            east,
            north,
          )
        : null;
    apply({ ...site, placed: moveObject(site.placed, id, east, north, 0, snap) }, `Move ${asset?.name ?? 'item'}`);
    setNotice(null);
  }

  function turnSelected(sign: 1 | -1): void {
    if (!site || selection?.kind !== 'object') return;
    const obj = site.placed.find((o) => o.id === selection.id);
    if (!obj) return;
    const name = assetById(obj.assetId)?.name ?? 'item';
    apply(
      { ...site, placed: turnObject(site.placed, obj.id, sign * settings.turnStepDeg) },
      sign > 0 ? `Turn ${name} right` : `Turn ${name} left`,
    );
  }

  function removeSelectedObject(): void {
    if (!site || selection?.kind !== 'object') return;
    const obj = site.placed.find((o) => o.id === selection.id);
    if (!obj) return;
    const name = assetById(obj.assetId)?.name ?? 'item';
    const inside = descendantIds(site.placed, obj.id).size;
    apply({ ...site, placed: removeObject(site.placed, obj.id) }, `Remove ${name}`);
    setSelection(null);
    setNotice(`Removed ${name}${inside > 0 ? ` and the ${inside} inside it` : ''}.`);
  }

  // ---- Settings and export ----

  function changeSettings(patch: Partial<SurveySettings>): void {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  }

  async function exportBytes(current: Site): Promise<{ bytes: Uint8Array<ArrayBuffer>; name: string }> {
    const exportedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    return { bytes: await buildSitescan(current, WEB_APP_VERSION, exportedAt), name: sitescanFileName(current) };
  }

  async function saveSitescan(): Promise<void> {
    if (!site) return;
    try {
      const { bytes, name } = await exportBytes(site);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportMessage(`Saved ${name}.`);
    } catch (e) {
      setExportMessage(`Could not save: ${message(e)}`);
    }
  }

  async function shareSitescan(): Promise<void> {
    if (!site) return;
    try {
      const { bytes, name } = await exportBytes(site);
      const file = new File([bytes], name, { type: 'application/octet-stream' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        setExportMessage(`Shared ${name}.`);
      } else {
        setExportMessage('This browser cannot share files. Use Save instead.');
      }
    } catch (e) {
      // Cancelling the share sheet is not an error.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setExportMessage(`Could not share: ${message(e)}`);
    }
  }

  // Keys: Ctrl+Z undo, Ctrl+Y or Ctrl+Shift+Z redo, Delete removes the selected item, Escape clears the tool.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection?.kind === 'object') {
        e.preventDefault();
        removeSelectedObject();
      } else if (e.key === 'Escape') {
        setArmed(null);
        setTool('select');
        setSelection(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const selectedPointIndex = selection?.kind === 'point' ? selection.index : null;
  const selectedObj = site && selection?.kind === 'object' ? site.placed.find((o) => o.id === selection.id) ?? null : null;
  const selectedAsset = selectedObj ? assetById(selectedObj.assetId) ?? null : null;
  const hint =
    tool === 'add'
      ? 'Click the plan to add a point. Its distance and bearing are measured from the last point.'
      : tool === 'place' && armed
        ? `Click the plan to put down the ${armed.name.toLowerCase()}. Press Escape to stop.`
        : 'Click a point or an item to select it. Drag a point or an item to move it. Drag the background to pan; scroll to zoom. Ctrl+Z undoes.';

  return (
    <div className="survey">
      {notice && (
        <p className="survey-notice" role="status">
          {notice}
        </p>
      )}
      {!ready ? (
        <p className="muted">Opening your survey sites…</p>
      ) : (
        <SitesList
          sites={sites}
          selectedId={selectedId}
          persistent={store?.persistent ?? true}
          onSelect={(id) => selectSite(id)}
          onCreate={createSite}
          onImport={(file) => void importFile(file)}
        />
      )}

      {site ? (
        <>
          <section className="survey-section" aria-label={`Survey: ${site.name}`}>
            <div className="survey-row between">
              <div>
                <h2 className="survey-h">{site.name}</h2>
                <p className="muted small">
                  {site.points.length} points · area {areaM2(site.points).toFixed(2)} m² · perimeter {perimeterM(site.points).toFixed(2)} m ·{' '}
                  {site.placed.length} placed · {site.plants.length} plants
                </p>
              </div>
              <div className="survey-row">
                <button type="button" className="ghost" onClick={undo} disabled={!historyState.canUndo} title={historyState.undoLabel ? `Undo: ${historyState.undoLabel}` : 'Nothing to undo'}>
                  Undo
                </button>
                <button type="button" className="ghost" onClick={redo} disabled={!historyState.canRedo} title={historyState.redoLabel ? `Redo: ${historyState.redoLabel}` : 'Nothing to redo'}>
                  Redo
                </button>
              </div>
            </div>
            <div className="segmented" role="group" aria-label="Tool">
              <button type="button" className="ghost" aria-pressed={tool === 'select' && !armed} onClick={() => arm(null)}>
                Select
              </button>
              <button
                type="button"
                className="ghost"
                aria-pressed={tool === 'add'}
                onClick={() => {
                  setTool('add');
                  setArmed(null);
                  setSelection(null);
                }}
              >
                Add point on plan
              </button>
              {armed && (
                <button type="button" className="ghost" aria-pressed={tool === 'place'} onClick={() => setTool('place')}>
                  Place: {armed.name}
                </button>
              )}
            </div>
            <p className="muted small">{hint}</p>
          </section>

          <SurveyPlan
            site={site}
            selection={selection}
            tool={tool}
            armedAsset={armed}
            onSelect={setSelection}
            onMovePoint={movePoint}
            onMoveObject={moveObjectTo}
            onAddPoint={addPointAt}
            onPlace={placeAt}
          />
          <ElevationPanel site={site} />

          <div className="survey-columns">
            <PointsPanel
              site={site}
              selectedIndex={selectedPointIndex}
              onSelect={(index) => setSelection({ kind: 'point', index })}
              onAdd={addPoint}
              onRemoveLast={removeLastPoint}
            />
            <AssetsPanel
              armedAsset={armed}
              onArm={arm}
              selected={selectedObj}
              selectedName={selectedAsset?.name ?? null}
              inPot={selectedObj?.parentId != null}
              removeCount={selectedObj ? descendantIds(site.placed, selectedObj.id).size : 0}
              turnStepDeg={settings.turnStepDeg}
              onTurn={turnSelected}
              onRemoveSelected={removeSelectedObject}
            />
            <PlantsPanel
              site={site}
              design={design}
              speciesByUrn={speciesByUrn}
              onImport={(plants, text) => importPlants(plants, text)}
              onUseDesign={(plants, text) => importPlants(plants, text)}
              onRemove={removePlants}
              onError={(text) => setNotice(text)}
            />
            <ScenePanel site={site} />
            <SettingsPanel settings={settings} onChange={changeSettings} />
            <ExportPanel site={site} canShare={canShare} onSave={() => void saveSitescan()} onShare={() => void shareSitescan()} message={exportMessage} />
            <FeedbackPanel appVersion={WEB_APP_VERSION} />
          </div>

          <section className="survey-section survey-danger" aria-label="Delete this site">
            {confirmDelete ? (
              <div className="survey-row">
                <p>Delete {site.name} from this browser? Export it first if you want to keep it.</p>
                <button type="button" className="danger" onClick={deleteSite}>
                  Delete {site.name}
                </button>
                <button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" className="danger-outline" onClick={() => setConfirmDelete(true)}>
                Delete this site
              </button>
            )}
          </section>
        </>
      ) : (
        ready && <p className="muted small">Choose a site above, or create one, to start measuring.</p>
      )}
    </div>
  );
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : 'unknown error';
}

function problem(e: unknown): string {
  return e instanceof SurveyError ? e.message : message(e);
}
