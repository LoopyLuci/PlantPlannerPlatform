import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { assetById, assetSize, footprintRadiusM, type Asset } from './assets';
import {
  FIT_VIEW,
  MAX_ZOOM,
  MIN_ZOOM,
  hitIndex,
  planFrame,
  pxPerM,
  scaleBarM,
  toScreen,
  toWorld,
  zoomAbout,
  type PlanFrame,
  type PlanView,
} from './geometry';
import { hitTest } from './placed';
import type { PlacedObject, Site } from './model';

export type Selection = { kind: 'point'; index: number } | { kind: 'object'; id: string } | null;
export type Tool = 'select' | 'add' | 'place';

export interface SurveyPlanProps {
  site: Site;
  selection: Selection;
  tool: Tool;
  armedAsset: Asset | null;
  onSelect: (selection: Selection) => void;
  onMovePoint: (index: number, x: number, y: number) => void;
  onMoveObject: (id: string, east: number, north: number) => void;
  onAddPoint: (x: number, y: number) => void;
  onPlace: (east: number, north: number) => void;
}

const HEIGHT_PX = 420;
const POINT_RADIUS_PX = 14;
/** A pointer that moves less than this is a click, not a drag. */
const DRAG_PX = 6;

type Target = { kind: 'point'; index: number } | { kind: 'object'; id: string };
type Preview = { kind: 'point'; index: number; x: number; y: number } | { kind: 'object'; id: string; east: number; north: number };

interface Gesture {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
  target: Target | null;
  /** Where the dragged thing was when the pointer went down, in metres. */
  base: [number, number];
  /** The latest drag position, applied when the pointer lifts. */
  latest: Preview | null;
}

/**
 * The survey plan, north up. Click a point or an object to select it. Drag a point (not the origin)
 * or an object to move it. Drag the background to pan, and use the wheel or the buttons to zoom.
 * With the Add tool, a click adds a point; with an asset armed, a click places it.
 */
export function SurveyPlan(props: SurveyPlanProps) {
  const { site, selection, tool, armedAsset, onSelect, onMovePoint, onMoveObject, onAddPoint, onPlace } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [view, setView] = useState<PlanView>(FIT_VIEW);
  const [preview, setPreview] = useState<Preview | null>(null);
  const gesture = useRef<Gesture | null>(null);

  const frame: PlanFrame = useMemo(() => planFrame(site.points, width, HEIGHT_PX), [site.points, width]);
  const s = pxPerM(frame, view);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The wheel zooms about the pointer. It needs a non-passive listener so the page does not scroll.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [sx, sy] = local(el, e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setView((v) => zoomAbout(v, factor, sx, sy, width, HEIGHT_PX));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [width]);

  function hitAt(sx: number, sy: number, wx: number, wy: number): Target | null {
    const index = hitIndex(site.points, frame, view, width, HEIGHT_PX, sx, sy, POINT_RADIUS_PX);
    if (index !== null) return { kind: 'point', index };
    if (tool === 'select') {
      const obj = hitTest(site.placed, wx, wy);
      if (obj) return { kind: 'object', id: obj.id };
    }
    return null;
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || !svgRef.current) return;
    const [sx, sy] = local(svgRef.current, e.clientX, e.clientY);
    const [wx, wy] = toWorld(sx, sy, frame, view, width, HEIGHT_PX);
    const hit = hitAt(sx, sy, wx, wy);
    let target: Target | null = null;
    let base: [number, number] = [0, 0];
    if (hit?.kind === 'point' && hit.index >= 1) {
      // The origin (index 0) is fixed: it can be selected, not dragged.
      target = hit;
      base = [site.points[hit.index].x, site.points[hit.index].y];
    } else if (hit?.kind === 'object') {
      const obj = site.placed.find((o) => o.id === hit.id);
      if (obj) {
        target = hit;
        base = [obj.eastM, obj.northM];
      }
    }
    gesture.current = { startX: sx, startY: sy, lastX: sx, lastY: sy, moved: false, target, base, latest: null };
    svgRef.current.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || !svgRef.current) return;
    const [sx, sy] = local(svgRef.current, e.clientX, e.clientY);
    if (!g.moved && Math.hypot(sx - g.startX, sy - g.startY) > DRAG_PX) g.moved = true;
    if (g.moved) {
      const dxM = (sx - g.startX) / s;
      const dyM = -(sy - g.startY) / s;
      const target = g.target;
      if (target?.kind === 'point') {
        g.latest = { kind: 'point', index: target.index, x: g.base[0] + dxM, y: g.base[1] + dyM };
        setPreview(g.latest);
      } else if (target?.kind === 'object') {
        g.latest = { kind: 'object', id: target.id, east: g.base[0] + dxM, north: g.base[1] + dyM };
        setPreview(g.latest);
      } else {
        // Background drag: pan the view by the pointer's movement since the last move.
        setView((v) => ({ ...v, panX: v.panX + (sx - g.lastX), panY: v.panY + (sy - g.lastY) }));
      }
    }
    g.lastX = sx;
    g.lastY = sy;
  }

  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    gesture.current = null;
    setPreview(null);
    if (!g || !svgRef.current) return;
    if (g.moved) {
      const latest = g.latest;
      if (latest?.kind === 'point') onMovePoint(latest.index, latest.x, latest.y);
      else if (latest?.kind === 'object') onMoveObject(latest.id, latest.east, latest.north);
      return;
    }
    const [sx, sy] = local(svgRef.current, e.clientX, e.clientY);
    const [wx, wy] = toWorld(sx, sy, frame, view, width, HEIGHT_PX);
    const hit = hitAt(sx, sy, wx, wy);
    if (hit) {
      onSelect(hit.kind === 'point' ? { kind: 'point', index: hit.index } : { kind: 'object', id: hit.id });
      return;
    }
    if (tool === 'add') onAddPoint(wx, wy);
    else if (tool === 'place' && armedAsset) onPlace(wx, wy);
    else onSelect(null);
  }

  function onPointerCancel() {
    gesture.current = null;
    setPreview(null);
  }

  const points = site.points.map((p, i) => (preview?.kind === 'point' && preview.index === i ? { ...p, x: preview.x, y: preview.y } : p));
  const screen = points.map((p) => toScreen(p.x, p.y, frame, view, width, HEIGHT_PX));
  const path = screen.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const scaleM = scaleBarM(s);
  const barPx = scaleM * s;
  const centre = { x: width / 2, y: HEIGHT_PX / 2 };

  return (
    <div className="survey-plan" ref={wrapRef}>
      <div className="survey-plan-tools" role="toolbar" aria-label="Plan view">
        <button type="button" className="ghost small" onClick={() => setView(FIT_VIEW)}>Fit</button>
        <button type="button" className="ghost small" aria-label="Zoom in" disabled={view.zoom >= MAX_ZOOM} onClick={() => setView((v) => zoomAbout(v, 1.25, centre.x, centre.y, width, HEIGHT_PX))}>+</button>
        <button type="button" className="ghost small" aria-label="Zoom out" disabled={view.zoom <= MIN_ZOOM} onClick={() => setView((v) => zoomAbout(v, 0.8, centre.x, centre.y, width, HEIGHT_PX))}>−</button>
      </div>
      <svg
        ref={svgRef}
        className="survey-plan-svg"
        width={width}
        height={HEIGHT_PX}
        role="img"
        aria-label={`Plan of ${site.name}: ${site.points.length} points, ${site.placed.length} placed objects, ${site.plants.length} plants`}
        style={{ cursor: tool === 'select' ? 'default' : 'crosshair', touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <rect width={width} height={HEIGHT_PX} className="survey-plan-paper" />

        {screen.length >= 3 && <path d={`${path} Z`} className="survey-plan-area" />}
        {screen.length >= 2 && <path d={path} className="survey-plan-line" fill="none" />}

        {site.plants.map((plant) => {
          const [x, y] = toScreen(plant.xM, plant.yM, frame, view, width, HEIGHT_PX);
          return (
            <circle key={plant.id} cx={x} cy={y} r={Math.max((plant.footprintM / 2) * s, 3)} className={plant.pinned ? 'survey-plant pinned' : 'survey-plant'}>
              <title>{plant.commonName || plant.scientificName || plant.id}</title>
            </circle>
          );
        })}

        {site.placed.map((obj) => {
          const shown = preview?.kind === 'object' && preview.id === obj.id ? { ...obj, eastM: preview.east, northM: preview.north } : obj;
          return (
            <PlacedShape
              key={obj.id}
              obj={shown}
              selected={selection?.kind === 'object' && selection.id === obj.id}
              frame={frame}
              view={view}
              width={width}
            />
          );
        })}

        {screen.map(([x, y], i) => {
          const selected = selection?.kind === 'point' && selection.index === i;
          return (
            <g key={site.points[i].id}>
              <circle cx={x} cy={y} r={selected ? 12 : 8} className={selected ? 'survey-point selected' : 'survey-point'}>
                <title>{site.points[i].label}</title>
              </circle>
              <text x={x + 10} y={y - 10} className="survey-point-label">{site.points[i].label}</text>
            </g>
          );
        })}
        {screen.length > 0 && <circle cx={screen[0][0]} cy={screen[0][1]} r={14} className="survey-origin" />}

        {/* North arrow, top right. */}
        <g transform={`translate(${width - 26}, 56)`} className="survey-north" aria-hidden="true">
          <line x1="0" y1="18" x2="0" y2="-10" />
          <polyline points="-5,-2 0,-10 5,-2" fill="none" />
          <text x="0" y="-16" textAnchor="middle">N</text>
        </g>
        {/* Scale bar, bottom left. */}
        <g transform={`translate(16, ${HEIGHT_PX - 20})`} className="survey-scale" aria-label={`Scale bar: ${scaleM} metres`}>
          <line x1="0" y1="0" x2={barPx} y2="0" />
          <line x1="0" y1="-5" x2="0" y2="5" />
          <line x1={barPx} y1="-5" x2={barPx} y2="5" />
          <text x="0" y="-8">{scaleM} m</text>
        </g>
      </svg>
    </div>
  );
}

function PlacedShape({
  obj,
  selected,
  frame,
  view,
  width,
}: {
  obj: PlacedObject;
  selected: boolean;
  frame: PlanFrame;
  view: PlanView;
  width: number;
}) {
  const asset = assetById(obj.assetId);
  if (!asset) return null;
  const s = pxPerM(frame, view);
  const [x, y] = toScreen(obj.eastM, obj.northM, frame, view, width, HEIGHT_PX);
  const className = `survey-object ${asset.category}${selected ? ' selected' : ''}`;
  const isBed = asset.category === 'bed' && asset.parts.some((p) => p.shape === 'box');
  const size = assetSize(asset);
  return (
    <g className={className}>
      <title>{`${asset.name}${obj.parentId ? ' (in a pot or bed)' : ''}`}</title>
      {isBed ? (
        <rect
          x={x - (size.widthM * s) / 2}
          y={y - (size.depthM * s) / 2}
          width={size.widthM * s}
          height={size.depthM * s}
          transform={`rotate(${obj.yawDeg} ${x} ${y})`}
        />
      ) : (
        <circle cx={x} cy={y} r={Math.max(footprintRadiusM(asset) * s, 4)} />
      )}
      <text x={x} y={y + 4} textAnchor="middle" className="survey-object-label">{asset.name}</text>
    </g>
  );
}

/** A pointer position in an element's own pixels. */
function local(el: Element, clientX: number, clientY: number): [number, number] {
  const rect = el.getBoundingClientRect();
  return [clientX - rect.left, clientY - rect.top];
}
