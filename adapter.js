function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Проверьте поле «' + label + '»')
  return value
}
function readPoints(values, kind, scaleX, scaleY) {
  const x = values?.x
  const y = values?.y
  const scores = values?.visible
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || (kind === 'pose' ? x.length !== 17 : x.length < 3)) {
    throw new Error(kind === 'pose' ? 'Для COCO нужны 17 пар координат' : 'Контур должен содержать не менее трёх вершин')
  }
  return x.map((point, index) => ({
    x: finite(point, kind + '.x') * scaleX,
    y: finite(y[index], kind + '.y') * scaleY,
    ...(kind === 'pose' && { joint: index, visibility: (scores?.[index] ?? 1) >= .5 ? 2 : 0 }),
  }))
}

export function readUltralyticsResults(payload, frame) {
  if (!frame?.width || !frame?.height) throw new Error('Сначала откройте исходный кадр')
  const rows = Array.isArray(payload) ? payload : payload?.results
  if (!Array.isArray(rows) || rows.length > 2000) throw new Error('Ожидается массив Results.to_json() до 2 000 объектов')
  const scaleX = payload?.normalized === true ? frame.width : 1
  const scaleY = payload?.normalized === true ? frame.height : 1
  const items = []
  rows.forEach((row, index) => {
    if (!row || typeof row !== 'object') throw new Error('Запись №' + (index + 1) + ' должна быть объектом')
    const key = crypto.randomUUID()
    const common = {
      source: 'import', label: typeof row.name === 'string' ? row.name.slice(0, 100) : 'Объект ' + (index + 1),
      classId: Number.isInteger(row.class) && row.class >= 0 ? row.class : 0,
      trackId: Number.isInteger(row.track_id) ? row.track_id : undefined,
    }
    if (row.confidence != null) {
      common.confidence = finite(row.confidence, 'confidence')
      if (common.confidence < 0 || common.confidence > 1) throw new Error('Уверенность должна быть от 0 до 1')
    }
    if (row.box) {
      const {x1,y1,x2,y2} = Object.fromEntries(['x1','y1','x2','y2'].map(name => [name,finite(row.box[name], 'box.' + name)]))
      if (x2 <= x1 || y2 <= y1) throw new Error('Границы рамки в записи №' + (index + 1) + ' заданы в обратном порядке')
      items.push({...common,id:key,type:'box',layer:'detect',x:x1*scaleX,y:y1*scaleY,w:(x2-x1)*scaleX,h:(y2-y1)*scaleY})
    }
    if (row.keypoints) items.push({...common,id:key+'-pose',type:'pose',layer:'pose',points:readPoints(row.keypoints,'pose',scaleX,scaleY)})
    if (row.segments) items.push({...common,id:key+'-mask',type:'polygon',layer:'segments',points:readPoints(row.segments,'polygon',scaleX,scaleY),opacity:.2})
    if (!row.box && !row.keypoints && !row.segments) throw new Error('Запись №' + (index + 1) + ' не содержит рамки, позы или контура')
  })
  return { items, metadata: { name: payload?.model?.name, task: payload?.model?.task, device: payload?.model?.device, backend: payload?.model?.backend, latency: Number.isFinite(payload?.latency_ms) && payload.latency_ms >= 0 ? payload.latency_ms : null } }
}

export function readHeatmap(payload, frame) {
  if (!frame?.width || !frame?.height) throw new Error('Сначала откройте исходный кадр')
  if (!Array.isArray(payload?.heatmap) || payload.heatmap.length > 10000) throw new Error('Ожидается массив heatmap до 10 000 точек')
  return payload.heatmap.map((value, i) => {
    const x = finite(value?.x, 'heatmap.x')
    const y = finite(value?.y, 'heatmap.y')
    if (x < 0 || y < 0 || x > frame.width || y > frame.height) throw new Error('Точка тепловой карты за границей кадра')
    const radius = Math.max(1, Math.min(1024, finite(value.radius ?? 40, 'heatmap.radius')))
    const intensity = Math.max(0, Math.min(1, finite(value.intensity ?? 1, 'heatmap.intensity')))
    return { id:crypto.randomUUID(),type:'heat',layer:'heat',source:'import',label:'Точка ' + (i + 1),x,y,radius,intensity }
  })
}

export function yoloLabels(items, frame, format) {
  const boxes = items.filter(item => item.type === 'box')
  const normal = (value, size) => Math.min(1, Math.max(0, value / size)).toFixed(6)
  return items.filter(item => item.type === format).flatMap(item => {
    let box = item
    const points = item.points ?? []
    if (format === 'pose') {
      if (points.length !== 17) return []
      box = boxes.find(other => item.trackId != null && item.trackId === other.trackId && item.source === other.source)
      if (!box) {
        const visible = points.filter(point => point.visibility !== 0)
        if (!visible.length) return []
        const left = Math.min(...visible.map(p => p.x))
        const top = Math.min(...visible.map(p => p.y))
        box = {x:left,y:top,w:Math.max(...visible.map(p => p.x))-left,h:Math.max(...visible.map(p => p.y))-top}
      }
    }
    const left = Math.max(0, box.x)
    const right = Math.min(frame.width, box.x + box.w)
    const top = Math.max(0, box.y)
    const bottom = Math.min(frame.height, box.y + box.h)
    if (right <= left || bottom <= top) return []
    const row = [item.classId ?? 0, normal((right + left) / 2,frame.width), normal((top + bottom) / 2,frame.height), normal(right-left,frame.width), normal(bottom-top,frame.height)]
    if (format === 'pose') {
      for (const point of points) {
        const visible = point.visibility ?? 2
        row.push(visible ? normal(point.x,frame.width) : '0',visible ? normal(point.y,frame.height) : '0',visible)
      }
    }
    return [row.join(' ')]
  }).join('\n')
}
