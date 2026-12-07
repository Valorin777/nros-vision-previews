// The COCO keypoint order and limb pairs follow Ultralytics' pose plotter.
// https://docs.ultralytics.com/reference/utils/plotting/
export const COCO_JOINTS = [
  'Нос', 'Левый глаз', 'Правый глаз', 'Левое ухо', 'Правое ухо',
  'Левое плечо', 'Правое плечо', 'Левый локоть', 'Правый локоть',
  'Левое запястье', 'Правое запястье', 'Левое бедро', 'Правое бедро',
  'Левое колено', 'Правое колено', 'Левая лодыжка', 'Правая лодыжка',
];

const COCO_EDGES = [
  [15, 13], [13, 11], [16, 14], [14, 12], [11, 12], [5, 11], [6, 12],
  [5, 6], [5, 7], [6, 8], [7, 9], [8, 10], [1, 2], [0, 1], [0, 2],
  [1, 3], [2, 4], [3, 5], [4, 6],
];
const CLASS_COLORS = [
  '#042aff', '#0bdbeb', '#f3f3f3', '#00dfb7', '#111f68', '#ff6fdd', '#ff444f',
  '#cced00', '#00f344', '#bd00ff', '#00b4ff', '#dd00ba', '#00ffff', '#26c000',
  '#01ffb3', '#7d24ff', '#7b0068', '#ff1b6c', '#fc6d2f', '#a2ff0b',
];
const POSE_TEMPLATE = [
  [.50, .09], [.46, .06], [.54, .06], [.41, .09], [.59, .09],
  [.34, .24], [.66, .24], [.25, .39], [.75, .39], [.19, .54], [.81, .54],
  [.40, .52], [.60, .52], [.37, .73], [.63, .73], [.34, .96], [.66, .96],
];
const ANNOTATION_LAYERS = {
  box: 'detect', keypoint: 'pose', pose: 'pose', link: 'pose', line: 'vectors',
  vector: 'vectors', ray: 'vectors', polygon: 'regions', heat: 'heat', marker: 'labels',
};
const ANNOTATION_LABELS = {
  box: 'Объект', keypoint: 'Точка', pose: 'Скелет COCO', link: 'Связь', line: 'Линия',
  vector: 'Вектор', ray: 'Луч', polygon: 'Зона', heat: 'Интенсивность', marker: 'Метка',
};
const DRAW_TOOLS = new Set(['box', 'line', 'vector', 'ray', 'pose']);
const CORNERS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const TAU = 2 * Math.PI;

function clamp(value, lower, upper) {
  return Math.min(Math.max(value, lower), upper);
}

function inside(point, bounds) {
  return point.x >= 0 && point.x <= bounds.width && point.y >= 0 && point.y <= bounds.height;
}

function constrain(point, bounds) {
  return {x: clamp(point.x, 0, bounds.width), y: clamp(point.y, 0, bounds.height)};
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function rectangle(a, b) {
  return {x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y)};
}

function boxCorners({x, y, w, h}) {
  return [
    {x, y}, {x: x + w / 2, y}, {x: x + w, y}, {x: x + w, y: y + h / 2},
    {x: x + w, y: y + h}, {x: x + w / 2, y: y + h}, {x, y: y + h}, {x, y: y + h / 2},
  ];
}

function linkPoint(items, key) {
  if (typeof key !== 'string') return key;
  const direct = items.find(item => item.id === key);
  if (direct?.type === 'keypoint') return direct;
  const delimiter = key.lastIndexOf(':');
  if (delimiter < 0) return null;
  const item = items.find(candidate => candidate.id === key.slice(0, delimiter));
  return item?.points?.[Number(key.slice(delimiter + 1))];
}

function jointVisible(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.visibility !== 0 && !(Number.isFinite(point.confidence) && point.confidence < .25);
}

function itemPoints(item, items) {
  if (item.type === 'link') return [linkPoint(items, item.from), linkPoint(items, item.to)];
  return item.points ?? [];
}

function distanceToSegment(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return distance(point, {x: a.x + t * dx, y: a.y + t * dy});
}

function insidePolygon(point, vertices) {
  let contained = false;
  let previous = vertices.at(-1);
  for (const vertex of vertices) {
    if ((vertex.y > point.y) !== (previous.y > point.y) &&
      point.x < vertex.x + (previous.x - vertex.x) * (point.y - vertex.y) / (previous.y - vertex.y)) {
      contained = !contained;
    }
    previous = vertex;
  }
  return contained;
}

function hasBox(item) {
  return Number.isFinite(item.w) && Number.isFinite(item.h);
}

function isRegion(item) {
  return ['polygon', 'segment', 'segmentation', 'region'].includes(item.type);
}

function layerOf(item) {
  return item.layer ?? ANNOTATION_LAYERS[item.type];
}

function orderedItems(state) {
  const order = new Map(state.layers.map((layer, index) => [layer.id, index]));
  return state.items.filter(item => state.layers[order.get(layerOf(item))]?.visible !== false)
    .toSorted((a, b) => (order.get(layerOf(a)) ?? 0) - (order.get(layerOf(b)) ?? 0));
}

function itemColor(item) {
  if (item.color) return item.color;
  if (item.type === 'heat') return '#ff444f';
  if (isRegion(item)) return '#00dfb7';
  if (item.type === 'keypoint' || item.type === 'link') return '#3399ff';
  if (item.type === 'line' || item.type === 'vector' || item.type === 'ray') return '#f6c95d';
  if (item.type === 'marker') return '#f3f3f3';
  return CLASS_COLORS[Math.max(0, Number(item.classId) || 0) % CLASS_COLORS.length] ?? CLASS_COLORS[0];
}

function ink(color) {
  if (!/^#[a-f0-9]{6}$/i.test(color)) return '#ffffff';
  const rgb = color.slice(1).match(/../g).map(channel => Number.parseInt(channel, 16));
  return rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 > 150 ? '#111f68' : '#ffffff';
}

function paintLabel(context, text, x, y, color, unit, frame, insideBox = false) {
  if (!text) return;
  context.font = `600 ${11 * unit}px "IBM Plex Mono", ui-monospace, monospace`;
  context.textBaseline = 'middle';
  const pad = 5 * unit;
  const height = 17 * unit;
  const width = Math.min(context.measureText(text).width + 2 * pad, frame.width);
  const left = clamp(x, 0, frame.width - width);
  const top = clamp(insideBox || y < height ? y : y - height, 0, Math.max(0, frame.height - height));
  context.fillStyle = color;
  context.fillRect(left, top, width, height);
  context.fillStyle = ink(color);
  context.fillText(text, left + pad, top + height / 2, Math.max(1, width - 2 * pad));
}

function drawPath(context, points, closed = false) {
  if (points.length < 2) return false;
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  if (closed) context.closePath();
  return true;
}

function dot(context, point, radius, color, hollow = false) {
  context.beginPath();
  context.arc(point.x, point.y, radius, 0, TAU);
  context.fillStyle = color;
  context.strokeStyle = color;
  if (hollow) context.stroke();
  else context.fill();
}

function paintPose(context, item, unit) {
  const points = item.points ?? [];
  const edges = Array.isArray(item.links) ? item.links : COCO_EDGES;
  edges.forEach(([a, b], index) => {
    if (!jointVisible(points[a]) || !jointVisible(points[b])) return;
    context.strokeStyle = item.color || (index < 4 ? '#ff8000' : index < 7 ? '#ff33ff' : index < 12 ? '#3399ff' : '#00ff00');
    if (drawPath(context, [points[a], points[b]])) context.stroke();
  });
  points.forEach((point, index) => {
    if (!jointVisible(point)) return;
    const color = item.color || (index < 5 ? '#00ff00' : index < 11 ? '#3399ff' : '#ff8000');
    dot(context, point, (item.radius ?? 2.7) * unit, color, point.visibility === 1);
  });
}

function paintArrow(context, start, end, size) {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const tip = [-.52, .52].map(offset => ({x: end.x - size * Math.cos(angle + offset), y: end.y - size * Math.sin(angle + offset)}));
  drawPath(context, [tip[0], end, tip[1]]);
  context.stroke();
}

function labelOf(item) {
  const pieces = [item.label];
  if (item.trackId !== undefined && item.trackId !== null) pieces.push(`#${item.trackId}`);
  if (Number.isFinite(item.confidence)) pieces.push(item.confidence.toFixed(2));
  if (item.text && item.text !== item.label) pieces.push(item.text);
  return pieces.filter(Boolean).join('  ');
}

function paintItem(context, item, items, unit, frame) {
  context.save();
  const color = itemColor(item);
  context.lineWidth = Math.max(.5, item.width ?? 1.65) * unit;
  context.strokeStyle = color;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  if (item.dashed) context.setLineDash([6 * unit, 4 * unit]);
  if (item.type === 'pose') {
    paintPose(context, item, unit);
  } else if (item.type === 'keypoint') {
    if (jointVisible(item)) dot(context, item, (item.radius ?? 4) * unit, color, item.visibility === 1);
  } else if (item.type === 'heat') {
    const radius = Math.max(1, item.radius ?? 75);
    const gradient = context.createRadialGradient(item.x, item.y, 0, item.x, item.y, radius);
    const cold = item.scale === 'cool';
    gradient.addColorStop(0, item.color || (cold ? '#42b8ff' : color));
    gradient.addColorStop(.48, item.scale === 'mono' ? color : cold ? '#7250f4' : '#ffb000');
    gradient.addColorStop(1, 'transparent');
    context.globalAlpha = clamp((item.opacity ?? .55) * (item.intensity ?? 1), 0, 1);
    context.fillStyle = gradient;
    context.fillRect(item.x - radius, item.y - radius, radius * 2, radius * 2);
  } else if (item.type === 'marker' || item.type === 'text') {
    dot(context, item, 3.4 * unit, color);
    paintLabel(context, item.text || labelOf(item), item.x + 7 * unit, item.y, color, unit, frame);
  } else if (itemPoints(item, items).length) {
    const points = itemPoints(item, items).filter(jointVisible);
    const closed = isRegion(item) && !item.draft;
    if (drawPath(context, points, closed)) {
      if (closed) {
        context.globalAlpha = clamp(item.opacity ?? .12, 0, 1);
        context.fillStyle = color;
        context.fill();
        context.globalAlpha = 1;
      }
      context.stroke();
      if (item.type === 'vector' || item.type === 'ray') paintArrow(context, points.at(-2), points.at(-1), 10 * unit);
      if (closed && layerOf(item) === 'regions') {
        paintLabel(context, item.text || item.label, points[0].x, points[0].y, color, unit, frame);
      }
    }
  }
  if (hasBox(item) && item.type !== 'pose') {
    context.strokeRect(item.x, item.y, item.w, item.h);
    paintLabel(context, labelOf(item), item.x, item.y, color, unit, frame);
  }
  context.restore();
}

function paintSelection(context, item, items, unit, editable) {
  const points = hasBox(item) && item.type !== 'pose' ? boxCorners(item) : itemPoints(item, items).filter(jointVisible);
  const handles = points.length ? points : Number.isFinite(item.x) && Number.isFinite(item.y) ? [item] : [];
  context.save();
  context.lineWidth = 1.2 * unit;
  context.strokeStyle = '#ffffff';
  if (hasBox(item) && item.type !== 'pose') {
    context.setLineDash([3 * unit, 4 * unit]);
    context.strokeRect(item.x - 2 * unit, item.y - 2 * unit, item.w + 4 * unit, item.h + 4 * unit);
    context.setLineDash([]);
  }
  if (editable) {
    context.fillStyle = '#ffffff';
    context.strokeStyle = '#161616';
    for (const point of handles) {
      context.fillRect(point.x - 2.8 * unit, point.y - 2.8 * unit, 5.6 * unit, 5.6 * unit);
      context.strokeRect(point.x - 2.8 * unit, point.y - 2.8 * unit, 5.6 * unit, 5.6 * unit);
    }
  } else if (!hasBox(item) && handles.length) {
    const xs = handles.map(point => point.x);
    const ys = handles.map(point => point.y);
    const left = Math.min(...xs) - 5 * unit;
    const top = Math.min(...ys) - 5 * unit;
    context.setLineDash([3 * unit, 4 * unit]);
    context.strokeRect(left, top, Math.max(...xs) - left + 5 * unit, Math.max(...ys) - top + 5 * unit);
  }
  context.restore();
}

function hitItem(item, point, tolerance, items) {
  const vertices = itemPoints(item, items).filter(jointVisible);
  if (vertices.some(vertex => distance(vertex, point) <= tolerance)) return true;
  if (isRegion(item) && vertices.length >= 3 && insidePolygon(point, vertices)) return true;
  if (item.type === 'pose') {
    const points = item.points ?? [];
    return (item.links ?? COCO_EDGES).some(([a, b]) => jointVisible(points[a]) && jointVisible(points[b]) &&
      distanceToSegment(point, points[a], points[b]) <= tolerance);
  }
  if (vertices.slice(1).some((vertex, index) => distanceToSegment(point, vertices[index], vertex) <= tolerance)) return true;
  if (hasBox(item)) return point.x >= item.x - tolerance && point.x <= item.x + item.w + tolerance &&
    point.y >= item.y - tolerance && point.y <= item.y + item.h + tolerance;
  if (!Number.isFinite(item.x)) return false;
  return distance(item, point) <= (item.type === 'heat' ? Math.min(item.radius ?? 75, tolerance * 3) : tolerance * 1.35);
}

function handleFor(item, point, tolerance) {
  if (hasBox(item) && item.type !== 'pose') {
    const index = boxCorners(item).findIndex(vertex => distance(vertex, point) <= tolerance);
    if (index >= 0) return {corner: CORNERS[index]};
  }
  const index = item.points?.findIndex(vertex => jointVisible(vertex) && distance(vertex, point) <= tolerance) ?? -1;
  return index >= 0 ? {index} : null;
}

function resizeBox(item, handle, point, size) {
  const min = 1;
  let left = item.x;
  let top = item.y;
  let right = item.x + item.w;
  let bottom = item.y + item.h;
  if (handle.includes('w')) left = clamp(point.x, 0, right - min);
  if (handle.includes('e')) right = clamp(point.x, left + min, size.width);
  if (handle.includes('n')) top = clamp(point.y, 0, bottom - min);
  if (handle.includes('s')) bottom = clamp(point.y, top + min, size.height);
  return {...item, ...rectangle({x: left, y: top}, {x: right, y: bottom})};
}

function translateItems(items, selected, dx, dy, size) {
  const moved = items.filter(item => selected.includes(item.id) && item.type !== 'link');
  const vertices = moved.flatMap(item => {
    if (hasBox(item) && item.type !== 'pose') return boxCorners(item);
    if (item.points) return item.points.filter(jointVisible);
    return Number.isFinite(item.x) && Number.isFinite(item.y) ? [item] : [];
  });
  if (!vertices.length) return items;
  const minX = Math.min(...vertices.map(point => point.x));
  const maxX = Math.max(...vertices.map(point => point.x));
  const minY = Math.min(...vertices.map(point => point.y));
  const maxY = Math.max(...vertices.map(point => point.y));
  const tx = clamp(dx, -minX, size.width - maxX);
  const ty = clamp(dy, -minY, size.height - maxY);
  const movePoint = point => ({...point, x: point.x + tx, y: point.y + ty});
  return items.map(item => {
    if (!moved.includes(item)) return item;
    const translated = Number.isFinite(item.x) && Number.isFinite(item.y) ? movePoint(item) : {...item};
    if (item.points) translated.points = item.points.map(point => jointVisible(point) ? movePoint(point) : point);
    return translated;
  });
}

function makeDraft(tool, start, end, frame) {
  const data = {type: tool, layer: ANNOTATION_LAYERS[tool], source: 'manual', label: ANNOTATION_LABELS[tool]};
  if (tool === 'box') return {...data, ...rectangle(start, end)};
  if (tool === 'pose') {
    const bounds = rectangle(start, end);
    if (bounds.w < 8 || bounds.h < 12) {
      const h = Math.min(frame.height * .32, 260);
      const w = h * .55;
      Object.assign(bounds, {x: clamp(start.x - w / 2, 0, frame.width - w), y: clamp(start.y - h / 2, 0, frame.height - h), w, h});
    }
    return {...data, points: POSE_TEMPLATE.map(([x, y], joint) => ({x: bounds.x + x * bounds.w, y: bounds.y + y * bounds.h, joint, visibility: 2}))};
  }
  if (tool === 'ray' && distance(start, end)) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const maxX = dx ? ((dx > 0 ? frame.width : 0) - start.x) / dx : Infinity;
    const maxY = dy ? ((dy > 0 ? frame.height : 0) - start.y) / dy : Infinity;
    const extent = Math.min(maxX, maxY);
    return {...data, points: [start, {x: start.x + extent * dx, y: start.y + extent * dy}]};
  }
  return {...data, points: [start, end]};
}

function mediaSize(media) {
  return {
    width: media?.videoWidth ?? media?.naturalWidth ?? media?.width ?? 0,
    height: media?.videoHeight ?? media?.naturalHeight ?? media?.height ?? 0,
  };
}

function fitWithin(frame, width, height) {
  return Math.min(width / frame.width, height / frame.height);
}

function drawFrame(context, media, frame, transform, state, {edit = false, includeAnnotations = true, includeSource = true, unit = 1} = {}) {
  context.save();
  context.translate(transform.x, transform.y);
  context.scale(transform.scale, transform.scale);
  context.beginPath();
  context.rect(0, 0, frame.width, frame.height);
  context.clip();
  const sourceShown = state.sourceVisible !== false && state.layers.find(layer => layer.id === 'source')?.visible !== false;
  if (includeSource && sourceShown && (!(media instanceof HTMLVideoElement) || media.readyState >= 2)) {
    context.drawImage(media, 0, 0, frame.width, frame.height);
  }
  if (includeAnnotations) {
    const visible = orderedItems(state);
    for (const item of visible) paintItem(context, item, state.items, unit, frame);
    if (edit) {
      for (const item of visible.filter(item => state.selected.includes(item.id))) {
        const locked = state.layers.find(layer => layer.id === layerOf(item))?.locked;
        paintSelection(context, item, state.items, unit, state.mode === 'annotate' && !locked);
      }
    }
  }
  context.restore();
}

export function createViewport(canvas, {getState, onSelect, onChange, onCreate, onCursor, onZoom}) {
  const context = canvas.getContext('2d');
  const lifecycle = new AbortController();
  const {signal} = lifecycle;
  canvas.style.touchAction = 'none';
  let media = null;
  let mediaListeners = null;
  let frame = {width: 0, height: 0};
  let view = {scale: null, x: 0, y: 0};
  let scheduled = 0;
  let videoFrame = null;
  let lastZoom = null;
  let interaction = null;
  let polygon = [];
  let linkedPoint = null;
  let pointer = null;
  let spacePan = false;
  let pinch = null;
  const touches = new Map();

  function hasMedia() {
    return media && frame.width > 0 && frame.height > 0;
  }

  function getTransform() {
    const {width, height} = canvas.getBoundingClientRect();
    const fittedScale = hasMedia() && width && height ? fitWithin(frame, width, height) : 1;
    const scale = view.scale ?? fittedScale;
    return {
      width, height, scale, fittedScale,
      x: (width - frame.width * scale) / 2 + view.x,
      y: (height - frame.height * scale) / 2 + view.y,
      sourceWidth: frame.width,
      sourceHeight: frame.height,
    };
  }

  function localPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {x: event.clientX - rect.left, y: event.clientY - rect.top};
  }

  function toImage(local, transform = getTransform()) {
    return {x: (local.x - transform.x) / transform.scale, y: (local.y - transform.y) / transform.scale};
  }

  function setZoom(scale, anchor, imageAnchor) {
    if (!hasMedia()) return;
    const current = getTransform();
    const point = anchor ?? {x: current.width / 2, y: current.height / 2};
    const imagePoint = imageAnchor ?? toImage(point, current);
    const next = clamp(scale, current.fittedScale * .12, Math.max(12, current.fittedScale * 8));
    view = {
      scale: next,
      x: point.x - imagePoint.x * next - (current.width - frame.width * next) / 2,
      y: point.y - imagePoint.y * next - (current.height - frame.height * next) / 2,
    };
    render();
  }

  function fit() {
    view = {scale: null, x: 0, y: 0};
    render();
  }

  function actualSize() {
    view = {scale: 1, x: 0, y: 0};
    render();
  }

  function zoomBy(factor) {
    setZoom(getTransform().scale * factor);
  }

  function getDraft(state) {
    if (state.mode !== 'annotate') return null;
    if (interaction?.kind === 'draw' && interaction.end) return makeDraft(interaction.tool, interaction.start, interaction.end, frame);
    if (state.tool === 'polygon' && polygon.length && pointer) {
      return {type: 'polygon', draft: true, points: [...polygon, pointer], color: '#00dfb7', dashed: true};
    }
    if (state.tool === 'link' && linkedPoint && pointer) {
      const point = linkPoint(state.items, linkedPoint);
      if (point) return {type: 'line', points: [point, pointer], color: '#3399ff', dashed: true};
    }
    return null;
  }

  function paint() {
    scheduled = 0;
    const transform = getTransform();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(transform.width * dpr));
    const height = Math.max(1, Math.round(transform.height * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, transform.width, transform.height);
    const state = getState();
    const cursorTool = state.mode === 'annotate' ? state.tool : 'select';
    const panning = spacePan || state.tool === 'pan' || interaction?.kind === 'pan' || pinch;
    canvas.style.cursor = panning ? (interaction || pinch ? 'grabbing' : 'grab') : cursorTool === 'select' ? 'default' : 'crosshair';
    const zoom = hasMedia() ? Math.max(1, Math.round(transform.scale * 100)) : null;
    if (zoom !== lastZoom) {
      lastZoom = zoom;
      onZoom?.(zoom);
    }
    if (!hasMedia()) return;
    const composed = interaction?.items ? {...state, items: interaction.items} : state;
    const unit = 1 / transform.scale;
    drawFrame(context, media, frame, transform, composed, {edit: true, unit});
    const draft = getDraft(state);
    if (!draft) return;
    context.save();
    context.translate(transform.x, transform.y);
    context.scale(transform.scale, transform.scale);
    context.beginPath();
    context.rect(0, 0, frame.width, frame.height);
    context.clip();
    paintItem(context, draft, state.items, unit, frame);
    if (state.tool === 'polygon') for (const point of polygon) dot(context, point, 3 * unit, '#00dfb7');
    context.restore();
  }

  function render() {
    if (!scheduled && !signal.aborted) scheduled = requestAnimationFrame(paint);
  }

  function stopVideoFrames() {
    if (videoFrame !== null && media instanceof HTMLVideoElement) {
      if (media.cancelVideoFrameCallback) media.cancelVideoFrameCallback(videoFrame);
      else cancelAnimationFrame(videoFrame);
    }
    videoFrame = null;
  }

  function nextVideoFrame() {
    videoFrame = null;
    render();
    if (!(media instanceof HTMLVideoElement) || media.paused || media.ended) return;
    videoFrame = media.requestVideoFrameCallback ? media.requestVideoFrameCallback(nextVideoFrame) : requestAnimationFrame(nextVideoFrame);
  }

  function updateMediaSize() {
    const size = mediaSize(media);
    if (size.width === frame.width && size.height === frame.height) return;
    frame = size;
    fit();
  }

  function setMedia(drawable) {
    if (drawable === media) {
      updateMediaSize();
      render();
      return;
    }
    stopVideoFrames();
    mediaListeners?.abort();
    media = drawable;
    frame = mediaSize(media);
    cancel();
    fit();
    if (!(media instanceof HTMLVideoElement || media instanceof HTMLImageElement)) return;
    mediaListeners = new AbortController();
    const options = {signal: mediaListeners.signal};
    if (media instanceof HTMLImageElement) {
      media.addEventListener('load', updateMediaSize, options);
      return;
    }
    media.addEventListener('loadedmetadata', updateMediaSize, options);
    for (const type of ['loadeddata', 'seeked', 'timeupdate', 'pause']) media.addEventListener(type, render, options);
    media.addEventListener('playing', () => {
      if (videoFrame === null) nextVideoFrame();
    }, options);
    if (!media.paused) nextVideoFrame();
  }

  function cancel() {
    const id = interaction?.pointerId;
    interaction = null;
    polygon = [];
    linkedPoint = null;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    render();
  }

  function editable(state, item) {
    return state.mode === 'annotate' && state.layers.find(layer => layer.id === layerOf(item))?.locked !== true;
  }

  let previousTool = null;
  function syncTool(state) {
    const tool = state.mode === 'annotate' ? state.tool : 'monitor';
    if (tool !== previousTool) {
      polygon = [];
      linkedPoint = null;
      previousTool = tool;
    }
  }

  function create(item) {
    const state = getState();
    if (editable(state, item)) onCreate?.(item);
    render();
  }

  function finishPolygon() {
    if (polygon.length < 3) return;
    const points = polygon;
    polygon = [];
    create({type: 'polygon', layer: 'regions', source: 'manual', label: ANNOTATION_LABELS.polygon, points});
  }

  function nearestJoint(items, point, tolerance) {
    let nearest = null;
    let minDistance = tolerance;
    for (const item of items) {
      const keys = item.type === 'keypoint' ? [item] : item.type === 'pose' ? (item.points ?? []) : [];
      keys.forEach((key, index) => {
        if (!jointVisible(key)) return;
        const delta = distance(point, key);
        if (delta > minDistance) return;
        minDistance = delta;
        nearest = item.type === 'keypoint' ? item.id : `${item.id}:${index}`;
      });
    }
    return nearest;
  }

  function prepareSelection(event, point, state, tolerance) {
    const visible = orderedItems(state).reverse();
    let hit = null;
    let handle = null;
    for (const item of visible) {
      if (!state.selected.includes(item.id) || !editable(state, item)) continue;
      handle = handleFor(item, point, tolerance);
      if (handle) {
        hit = item;
        break;
      }
    }
    hit ??= visible.find(item => hitItem(item, point, tolerance, state.items));
    if (!hit) {
      if (!event.shiftKey) onSelect?.([]);
      return;
    }
    const wasSelected = state.selected.includes(hit.id);
    const selected = event.shiftKey
      ? (wasSelected ? state.selected.filter(id => id !== hit.id) : [...state.selected, hit.id])
      : (wasSelected ? state.selected : [hit.id]);
    onSelect?.(selected);
    if (!selected.includes(hit.id) || !editable(state, hit)) return;
    interaction = {
      kind: 'edit', pointerId: event.pointerId, start: point, hit, handle,
      base: state.items, selected: state.items.filter(item => selected.includes(item.id) && editable(state, item)).map(item => item.id),
    };
  }

  function onPointerDown(event) {
    if (event.button !== 0 && event.button !== 1) return;
    if (!hasMedia()) return;
    const local = localPoint(event);
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, local);
      if (touches.size > 1) {
        cancel();
        const [a, b] = touches.values();
        const center = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
        pinch = {distance: distance(a, b) || 1, scale: getTransform().scale, anchor: toImage(center)};
        for (const id of touches.keys()) canvas.setPointerCapture(id);
        return;
      }
    }
    const state = getState();
    syncTool(state);
    const point = toImage(local);
    const tolerance = 8 / getTransform().scale;
    const tool = state.mode === 'annotate' ? state.tool : 'select';
    if (event.button === 1 || spacePan || state.tool === 'pan') {
      event.preventDefault();
      interaction = {kind: 'pan', pointerId: event.pointerId, start: local, view: {...view}};
    } else if (tool === 'select') {
      prepareSelection(event, point, state, tolerance);
    } else if (inside(point, frame)) {
      if (DRAW_TOOLS.has(tool) && editable(state, {type: tool})) {
        interaction = {kind: 'draw', pointerId: event.pointerId, tool, start: point, end: point};
      } else if (tool === 'polygon' && editable(state, {type: tool})) {
        if (polygon.length >= 3 && distance(point, polygon[0]) <= tolerance) finishPolygon();
        else if (!polygon.length || distance(point, polygon.at(-1)) > tolerance / 2) polygon.push(point);
      } else if (tool === 'link') {
        const key = nearestJoint(orderedItems(state), point, tolerance * 1.5);
        if (key && linkedPoint && key !== linkedPoint) {
          create({type: tool, layer: 'pose', source: 'manual', label: ANNOTATION_LABELS[tool], from: linkedPoint, to: key});
          linkedPoint = null;
        } else if (key) {
          linkedPoint = key;
        }
      } else if (['keypoint', 'heat', 'marker'].includes(tool)) {
        const details = tool === 'keypoint' ? {joint: state.activeJoint ?? 0, visibility: 2} : {};
        create({type: tool, layer: ANNOTATION_LAYERS[tool], source: 'manual', label: ANNOTATION_LABELS[tool], ...point, ...details});
      }
    }
    if (interaction || event.pointerType === 'touch') canvas.setPointerCapture(event.pointerId);
    render();
  }

  function updateEdit(action, point) {
    const {hit, handle} = action;
    if (handle?.corner) {
      action.items = action.base.map(item => item.id === hit.id ? resizeBox(item, handle.corner, point, frame) : item);
    } else if (Number.isInteger(handle?.index)) {
      action.items = action.base.map(item => item.id === hit.id
        ? {...item, points: item.points.map((joint, index) => index === handle.index ? {...joint, ...point} : joint)}
        : item);
    } else {
      action.items = translateItems(action.base, action.selected, point.x - action.start.x, point.y - action.start.y, frame);
    }
  }

  function onPointerMove(event) {
    if (!hasMedia()) return;
    const local = localPoint(event);
    if (touches.has(event.pointerId)) touches.set(event.pointerId, local);
    if (pinch && touches.size > 1) {
      const [a, b] = touches.values();
      const center = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
      setZoom(pinch.scale * distance(a, b) / pinch.distance, center, pinch.anchor);
      return;
    }
    const state = getState();
    syncTool(state);
    const raw = toImage(local);
    pointer = inside(raw, frame) ? raw : null;
    onCursor?.(pointer ? {x: Math.round(pointer.x), y: Math.round(pointer.y)} : null);
    if (interaction?.pointerId === event.pointerId) {
      const point = constrain(raw, frame);
      if (interaction.kind === 'pan') {
        view.x = interaction.view.x + local.x - interaction.start.x;
        view.y = interaction.view.y + local.y - interaction.start.y;
      } else if (interaction.kind === 'draw') {
        interaction.end = point;
      } else if (distance(point, interaction.start) * getTransform().scale > 1 || interaction.items) {
        updateEdit(interaction, point);
      }
      render();
    } else if (polygon.length || linkedPoint) {
      render();
    }
  }

  function onPointerUp(event) {
    if (touches.delete(event.pointerId) && touches.size < 2) pinch = null;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    const action = interaction;
    interaction = null;
    if (event.type === 'pointercancel') {
      render();
      return;
    }
    if (action.kind === 'edit' && action.items) {
      const result = action.items.map((item, index) => {
        const original = action.base[index];
        if (item === original || original.source === 'manual') return item;
        return {...item, source: 'manual', originalSource: original.source};
      });
      onChange?.(result, 'commit');
    } else if (action.kind === 'draw') {
      const end = constrain(toImage(localPoint(event)), frame);
      const box = rectangle(action.start, end);
      const properBox = Math.min(box.w, box.h) * getTransform().scale >= 3;
      const properLine = distance(action.start, end) * getTransform().scale >= 4;
      if (action.tool === 'pose' || (action.tool === 'box' ? properBox : properLine)) {
        create(makeDraft(action.tool, action.start, end, frame));
      }
    }
    render();
  }

  function isTyping(target) {
    return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
  }

  canvas.addEventListener('pointerdown', onPointerDown, {signal});
  canvas.addEventListener('pointermove', onPointerMove, {signal});
  canvas.addEventListener('pointerup', onPointerUp, {signal});
  canvas.addEventListener('pointercancel', onPointerUp, {signal});
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    onCursor?.(null);
    render();
  }, {signal});
  canvas.addEventListener('dblclick', event => {
    if (getState().mode === 'annotate' && getState().tool === 'polygon') {
      event.preventDefault();
      finishPolygon();
    }
  }, {signal});
  canvas.addEventListener('wheel', event => {
    if (!hasMedia()) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 14 : event.deltaMode === 2 ? 80 : 1);
    setZoom(getTransform().scale * Math.exp(-delta * .002), localPoint(event));
  }, {passive: false, signal});
  document.addEventListener('keydown', event => {
    if (isTyping(event.target)) return;
    const interactive = event.target instanceof Element && event.target.closest('button, a, [role="button"]');
    if (hasMedia() && event.code === 'Space' && !interactive) {
      event.preventDefault();
      spacePan = true;
      render();
    }
    if (event.key === 'Escape') cancel();
    if (event.key === 'Enter' && polygon.length >= 3 && !interactive) {
      event.preventDefault();
      finishPolygon();
    }
  }, {signal});
  document.addEventListener('keyup', event => {
    if (event.code !== 'Space') return;
    spacePan = false;
    render();
  }, {signal});
  window.addEventListener('blur', () => {
    spacePan = false;
    touches.clear();
    pinch = null;
    cancel();
  }, {signal});
  const observer = new ResizeObserver(render);
  observer.observe(canvas);
  document.fonts?.ready.then(render);

  async function exportPNG(width = frame.width, height = frame.height, {includeAnnotations = true, includeSource = true} = {}) {
    if (!hasMedia()) throw new Error('Откройте кадр для экспорта.');
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
      throw new Error('Размер экспорта должен быть положительным целым числом.');
    }
    const output = document.createElement('canvas');
    output.width = width;
    output.height = height;
    const target = output.getContext('2d');
    if (!target) throw new Error('Браузер не создал холст для экспорта.');
    const scale = fitWithin(frame, width, height);
    const transform = {scale, x: (width - frame.width * scale) / 2, y: (height - frame.height * scale) / 2};
    if (transform.x || transform.y) {
      target.fillStyle = '#111111';
      target.fillRect(0, 0, width, height);
    }
    const unit = Math.max(1, Math.min(frame.width, frame.height) / 800);
    const state = getState();
    if (includeSource && !includeAnnotations) {
      target.drawImage(media, transform.x, transform.y, frame.width * scale, frame.height * scale);
    } else {
      drawFrame(target, media, frame, transform, state, {includeAnnotations, includeSource, unit});
    }
    return new Promise((resolve, reject) => {
      output.toBlob(blob => blob ? resolve(blob) : reject(new Error('Браузер не смог сохранить PNG.')), 'image/png');
    });
  }

  function destroy() {
    stopVideoFrames();
    mediaListeners?.abort();
    observer.disconnect();
    lifecycle.abort();
    if (scheduled) cancelAnimationFrame(scheduled);
  }

  render();
  return {setMedia, fit, actualSize, zoomBy, render, cancel, exportPNG, getTransform, destroy};
}
