import { jointNames } from './data.js'
import { icon } from './icons.js'
import { button, iconButton } from './shell.js'

const EMPTY = '—'
const kinds = { demo: 'Демо', image: 'Локальный кадр', video: 'Локальное видео', empty: 'Пусто' }
const origins = { demo: 'Демо', manual: 'Вручную', import: 'Импорт', local: 'Браузер', editor:'Редактор', source:'Файл' }
const objectKinds = {
  box: 'Рамка', pose: 'Поза', keypoint: 'Точка', link: 'Связь', polygon: 'Зона',
  segment: 'Сегментация', line: 'Линия', vector: 'Вектор', ray: 'Луч', heat: 'Тепловая карта', marker: 'Метка',
}
const symbols = { pose: 'pose', keypoint: 'dot', link: 'link', polygon: 'polygon', heat: 'heat', marker: 'pin', vector: 'arrow', line: 'line', ray: 'line' }
const symbolsForLevel = { info: 'INFO', success: 'OK', warn: 'WARN', error: 'ERROR' }
const modules = { workspace:'Рабочая среда', pose:'Поза', tracking:'Трекинг', inference:'Инференс', source:'Источник', annotation:'Разметка', export:'Экспорт', adapter:'Импорт', import:'Импорт', layers:'Слои' }
const swatches = { box:'#18d8c6', pose:'#a7b6ff', keypoint:'#78a9ff', polygon:'#ffbc57', heat:'#fa725d', marker:'#be95ff' }

const e = value => String(value ?? EMPTY).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char])
const isColor = value => /^#[0-9a-f]{6}$/i.test(value ?? '')
const numberText = value => Number.isFinite(value) ? String(Math.round(value * 10) / 10) : EMPTY
const identity = item => item.trackId == null ? item.id : '#' + item.trackId
const description = item => item.layer === 'segments' ? 'Сегментация' : objectKinds[item.type] ?? 'Объект'
const fileName = file => typeof file === 'string' ? file : file?.name
const isMedia = media => media && media.kind !== 'empty'

function infoHeading(caption, name, extra = '') {
  return '<header class="inspect-heading"><div><p class="panel-label">' + e(caption) + '</p><h3>' + e(name) + '</h3></div>' + extra + '</header>'
}

function details(rows) {
  return '<dl class="detail-list inspect-details">' + rows.map(([heading, value, technical = false]) =>
    '<div><dt>' + e(heading) + '</dt><dd' + (technical ? ' class="mono"' : '') + '>' + e(value) + '</dd></div>'
  ).join('') + '</dl>'
}

function tag(text) {
  return '<span class="tag">' + e(text) + '</span>'
}

function camera(media, editorOnly) {
  if (!isMedia(media)) return '<div class="inspect-empty">' + icon('camera') + '<h3>Кадр отсутствует</h3><p>Откройте изображение или видео, чтобы посмотреть свойства источника.</p>' + button('load','folder','Открыть файл') + '</div>'
  const resolution = media.width && media.height ? media.width + ' × ' + media.height + ' px' : EMPTY
  const status = editorOnly ? 'Открыт' : media.kind === 'demo' ? 'Архив' : 'Открыт локально'
  return infoHeading('Источник', media.name, tag(editorOnly ? (media.kind === 'video' ? 'Видео' : 'Изображение') : kinds[media.kind])) + details([
    ['Источник', media.id, true], ['Состояние', status], ['Разрешение', resolution, true],
    ['Файл', fileName(media.file), true], ['Формат', media.mime, true],
    ...(media.kind === 'video' ? [['Кодек', media.codec, true]] : []),
    ...(media.kind === 'video' || media.kind === 'demo' ? [['Частота кадров', Number.isFinite(media.fps) ? media.fps + ' кадр/с' : EMPTY, true]] : []),
  ])
}

function models(state) {
  const model = state.metadata ?? {}
  const imported = state.items.some(item => item.source === 'import')
  const latency = Number.isFinite(model.latency) ? numberText(model.latency) + ' мс' : EMPTY
  return infoHeading('Инференс', model.name ?? 'Модель не подключена', tag(imported ? 'Импорт' : 'Локальная сессия')) + details([
    ['Задача', model.task], ['Backend', model.backend, true], ['Устройство', model.device, true], ['Задержка', latency, true],
  ]) + '<div class="inspect-import">' +
    '<p>Загрузите JSON с результатами Ultralytics для открытого кадра.</p>' +
    button('import-results', 'folder', 'Импорт результатов') + '</div>'
}

function objectColor(item) {
  return isColor(item.color) ? item.color : swatches[item.type] ?? '#8d8d8d'
}

function objectRow(item, picked, editorOnly) {
  const confidence = Number.isFinite(item.confidence) ? item.confidence.toFixed(2) : EMPTY
  return '<button class="inspect-object" type="button" data-action="select-item" data-id="' + e(item.id) + '" aria-pressed="' + picked + '">' +
    '<span class="object-symbol" style="--object-color:' + objectColor(item) + '">' + icon(symbols[item.type] ?? 'fit') + '</span>' +
    '<span class="inspect-object-name"><strong>' + e(item.label ?? description(item)) + '</strong><small>' + e(description(item)) + (editorOnly ? '' : ' · ' + e(origins[item.source] ?? item.source)) + '</small></span>' +
    '<span class="inspect-object-value mono">' + (confidence === EMPTY ? '' : '<b>' + e(confidence) + '</b>') + '<small>' + e(identity(item)) + '</small></span></button>'
}

function field(label, property, value, type, rules = '') {
  return '<label class="inspect-field"><span>' + e(label) + '</span><input type="' + type +
    '" data-property="' + property + '" value="' + e(value ?? '') + '" ' + rules + '></label>'
}

function pointField(label, property, value, index, rules = '') {
  return '<label class="inspect-field"><span>' + e(label) + '</span><input type="number" value="' + e(value ?? '') +
    '" data-point="' + index + '" data-point-property="' + property + '" ' + rules + '></label>'
}

function options(values, value) {
  return values.map(([key, text]) => '<option value="' + e(key) + '"' + (String(value) === String(key) ? ' selected' : '') + '>' + e(text) + '</option>').join('')
}

function choice(label, property, values, active) {
  return '<label class="inspect-field"><span>' + e(label) + '</span><select data-property="' + property + '">' + options(values, active) + '</select></label>'
}

function strokePattern(item) {
  return '<label class="inspect-field inspect-check"><input type="checkbox" data-property="dashed"' + (item.dashed ? ' checked' : '') + '><span>Пунктирная линия</span></label>'
}

const visibilityOptions = [[2,'Видна'],[1,'Перекрыта'],[0,'Не размечена']]

function objectProperties(item, {media, items}) {
  const stroke = field('Толщина', 'width', item.width ?? 1.65, 'number', 'min=".5" max="24" step=".1"')
  const label = field('Подпись', 'label', item.label, 'text', 'maxlength="100"')
  const color = field('Цвет', 'color', objectColor(item), 'color')
  const classId = field('Класс', 'classId', item.classId ?? 0, 'number', 'min="0" max="9999" step="1"')
  const trackId = field('Трек', 'trackId', item.trackId, 'number', 'min="0" max="9999999" step="1"')
  let custom = ''
  if (['box', 'pose'].includes(item.type)) custom += classId + trackId
  if (['line', 'vector', 'ray', 'polygon', 'segment'].includes(item.type)) custom += strokePattern(item)
  if (['heat', 'keypoint', 'pose'].includes(item.type)) custom += field('Радиус', 'radius', item.radius ?? (item.type === 'heat' ? 75 : 4), 'number', 'min="1" max="1024" step="1"')
  if (['heat', 'polygon', 'segment'].includes(item.type)) custom += field('Непрозрачность', 'opacity', item.opacity ?? (item.type === 'heat' ? .55 : .12), 'number', 'min="0" max="1" step=".05"')
  if (item.type === 'heat') {
    custom += field('Интенсивность', 'intensity', item.intensity ?? 1, 'number', 'min="0" max="1" step=".05"') +
      '<label class="inspect-field"><span>Цветовая шкала</span><select data-property="scale">' + options([['warm','Тёплая'],['mono','Одноцветная']], item.scale ?? 'warm') + '</select></label>'
  }
  if (item.type === 'keypoint') {
    custom += choice('Сустав', 'joint', jointNames.map((name, index) => [index, name]), item.joint ?? 0) +
      choice('Видимость', 'visibility', visibilityOptions, item.visibility ?? 2)
  }
  if (item.type === 'link') {
    const points = items.flatMap(candidate => {
      if (candidate.type === 'keypoint') return [[candidate.id, candidate.label || jointNames[candidate.joint] || candidate.id]]
      if (candidate.type === 'pose') return (candidate.points ?? []).map((point, index) =>
        [candidate.id + ':' + index, (candidate.label || identity(candidate)) + ' / ' + (jointNames[index] ?? index + 1)]
      )
      return []
    })
    custom += choice('От точки', 'from', points, item.from) + choice('К точке', 'to', points, item.to)
  }
  if (item.type === 'marker') custom += field('Текст метки', 'text', item.text ?? item.label, 'text', 'maxlength="100"')
  const form = '<div class="inspect-form">' + label + color + (!['heat', 'keypoint', 'marker'].includes(item.type) ? stroke : '') + custom + '</div>'
  const joints = item.type === 'pose' && item.points?.length ? '<details class="inspect-joints"><summary>Ключевые точки COCO (' + item.points.length + ')</summary><div class="joint-list">' +
    item.points.map((point, index) => '<section class="joint"><h4>' + e(jointNames[index] ?? 'Точка ' + (index + 1)) + '</h4><div class="joint-fields">' +
      pointField('X', 'x', point.x, index, 'min="0" max="' + (media?.width ?? 99999) + '" step=".1"') +
      pointField('Y', 'y', point.y, index, 'min="0" max="' + (media?.height ?? 99999) + '" step=".1"') +
      '<label class="inspect-field"><span>Видимость</span><select data-point="' + index + '" data-point-property="visibility">' + options(visibilityOptions, point.visibility ?? 2) +
      '</select></label></div></section>').join('') + '</div></details>' : ''
  return form + joints
}

function objectDetails(item, state, relatedPose) {
  const extents = [item.x, item.y, item.w, item.h].some(Number.isFinite)
  const points = item.type === 'pose' ? item.points : relatedPose?.points
  const visible = points?.filter(point => point && point.visibility !== 0).length
  const technical = details([
    ['Тип', description(item)], ...(state.editorOnly ? [] : [['Происхождение', origins[item.source] ?? item.source]]),
    ['ID', item.id, true],
    ...(extents ? [['X / Y', numberText(item.x) + ' / ' + numberText(item.y), true]] : []),
    ...(Number.isFinite(item.w) ? [['Ширина × высота', numberText(item.w) + ' × ' + numberText(item.h) + ' px', true]] : []),
    ...(points ? [['Видимые точки', visible + ' / ' + points.length, true]] : []),
  ])
  const editing = state.mode === 'annotate' && !state.layers.find(layer => layer.id === item.layer)?.locked
  return '<article class="inspect-object-detail">' + infoHeading('Выбранный объект', item.label ?? description(item), tag(identity(item))) + technical +
    (editing ? objectProperties(item, state) + '<div class="inspect-delete">' + button('delete','close','Удалить выделенное') + '</div>' : '') + '</article>'
}

function detections(state) {
  const selected = state.selected ?? []
  const boxes = state.items.filter(item => item.type === 'box')
  const isPairedPose = item => item.type === 'pose' && item.trackId != null && boxes.some(box => box.trackId === item.trackId && box.source === item.source)
  const objects = state.mode === 'annotate' ? state.items : state.items.filter(item => (item.type === 'box' || item.type === 'pose') && !isPairedPose(item))
  const item = selected.length === 1 ? state.items.find(candidate => candidate.id === selected[0]) : null
  const pose = item?.trackId != null ? state.items.find(value => value.type === 'pose' && value.trackId === item.trackId && value.source === item.source) : null
  const detail = item ? objectDetails(item, state, pose) : ''
  const inlineDetail = item && objects.some(object => object.id === item.id)
  const summary = objects.length ? '<div class="inspect-object-list">' + objects.map(object =>
    objectRow(object, selected.includes(object.id),state.editorOnly) + (object.id === item?.id ? detail : '')
  ).join('') + '</div>' :
    '<p class="inspect-note">В этом кадре пока нет объектов.</p>'
  const deletion = state.mode === 'annotate' && selected.length > 1 ? button('delete','close','Удалить выделенное') : ''
  return infoHeading(state.mode === 'annotate' ? 'Редактор кадра' : 'Разбор кадра', state.mode === 'annotate' ? 'Аннотации' : 'Объекты', tag(objects.length)) +
    (inlineDetail ? '' : detail) + summary + (deletion ? '<div class="inspect-delete">' + deletion + '</div>' : '')
}

function events(state) {
  const event = state.event
  if (!event) {
    const recent = state.events.slice(0, 5)
    return infoHeading('Диагностика', 'События') + (recent.length ? '<div class="inspect-event-list">' + recent.map(item =>
      '<button class="inspect-event" type="button" data-action="select-event" data-id="' + e(item.id) + '"><span class="inspect-level mono" data-level="' + e(item.level) + '">' + e(symbolsForLevel[item.level] ?? item.level) +
      '</span><strong>' + e(item.message) + '</strong></button>').join('') + '</div>' : '<p class="inspect-note">В этой сессии пока нет событий.</p>')
  }
  const utc = /^\d{4}-\d{2}-\d{2}T/.test(event.time) ? event.time.slice(11, 23) + ' UTC' : event.time
  const level = '<span class="inspect-level mono" data-level="' + e(event.level) + '">' + e(symbolsForLevel[event.level] ?? event.level) + '</span>'
  return infoHeading('Событие', event.message, level) +
    '<div class="inspect-event-code mono">' + e(event.code) + '</div>' + details([
      ['Время', utc, true], ['Модуль', modules[event.source] ?? event.source],
      ['Кадр', event.frame, true], ['Источник', origins[event.origin] ?? event.origin],
    ]) +
    (event.detail ? '<p class="inspect-event-detail">' + e(event.detail) + '</p>' : '') +
    (event.target && state.items.some(item => item.id === event.target) ? '<div class="inspect-import">' + button('select-event-target', 'fit', 'Выделить объект') + '</div>' : '')
}

function layerControl(action, symbol, label, layer, extra = '') {
  return iconButton(action, symbol, label, 'data-id="' + e(layer.id) + '" ' + extra)
}

function layers(state) {
  return infoHeading('Отображение', 'Слои кадра', tag(state.layers.filter(layer => layer.visible).length + ' / ' + state.layers.length)) + '<ol class="inspect-layer-list">' + state.layers.map((layer, index) =>
    '<li><div class="layer-name"><i style="--layer-color:' + (isColor(layer.color) ? layer.color : '#8d8d8d') + '"></i><strong>' + e(layer.name) + '</strong></div>' +
    '<div class="layer-actions">' +
    layerControl('layer-visible', 'clean', layer.visible ? 'Скрыть слой' : 'Показать слой', layer, 'aria-pressed="' + layer.visible + '"') +
    layerControl('layer-lock', layer.locked ? 'lock' : 'unlock', layer.locked ? 'Разблокировать слой' : 'Заблокировать слой', layer, 'aria-pressed="' + layer.locked + '"') +
    layerControl('layer-rename','edit','Переименовать слой',layer) +
    layerControl('layer-up','up','Выше в списке',layer,index === 0 ? 'disabled' : '') +
    layerControl('layer-down','down','Ниже в списке',layer,index === state.layers.length - 1 ? 'disabled' : '') +
    '</div></li>'
  ).join('') + '</ol>'
}

export function renderInspector(state) {
  if (state.tab === 'camera') return camera(state.media,state.editorOnly)
  if (state.tab === 'models') return models(state)
  if (state.tab === 'events') return events(state)
  if (state.tab === 'layers') return layers(state)
  return detections(state)
}
