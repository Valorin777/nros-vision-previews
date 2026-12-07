import { button } from './shell.js'

const escape = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])

const exportActions = [
  ['original', 'Исходный файл'], ['native', 'PNG в исходном размере'],
  ['1080', 'PNG 1920 × 1080'], ['4k', 'PNG 3840 × 2160'],
  ['annotations', 'Аннотации JSON'], ['detection', 'YOLO Detection TXT'],
  ['pose', 'YOLO Pose TXT'], ['pose-config', 'Конфиг COCO-17 YAML'],
  ['workspace', 'Рабочая область JSON'],
]

function commands(actions) {
  return '<div class="dialog-grid">' + actions.map(([action, symbol, label]) => button(action, symbol, label)).join('') + '</div>'
}

function details(rows) {
  return '<dl class="detail-list inspect-details">' + rows.map(([name, value]) =>
    '<div><dt>' + escape(name) + '</dt><dd>' + escape(value) + '</dd></div>'
  ).join('') + '</dl>'
}

function dimensions(media) {
  return media?.width && media?.height ? media.width + ' × ' + media.height + ' px' : '—'
}

function overview(state) {
  const media = state.media
  const origin = { demo: 'Синтетический демо-кадр', image: 'Локальное изображение', video: 'Локальное видео' }
  return details([
    ['Источник', media?.name], ['Тип источника', origin[media?.kind] ?? 'Кадр отсутствует'],
    ['Разрешение', dimensions(media)], ['Рамки объектов', state.items.filter(item => item.type === 'box').length],
    ['Позы', state.items.filter(item => item.type === 'pose').length], ['Записи в журнале', state.events.length],
  ])
}

function analytics(state) {
  const sourceNames = new Map([['demo', 'Демо'], ['import', 'Импорт'], ['manual', 'Вручную']])
  const classRows = new Map()
  for (const item of state.items) {
    if (item.type !== 'box') continue
    const name = (item.label || 'Класс ' + (item.classId ?? '—')) + ' / ' + (sourceNames.get(item.source) ?? 'Браузер')
    classRows.set(name, (classRows.get(name) ?? 0) + 1)
  }
  const metadata = state.metadata ?? {}
  const latency = Number.isFinite(metadata.latency) ? metadata.latency.toLocaleString('ru-RU') + ' мс' : '—'
  const summary = classRows.size ? details([...classRows]) : '<p>Добавьте рамки вручную или импортируйте результаты для открытого кадра.</p>'
  return '<h3>Рамки по классу и источнику</h3>' + summary + '<h3>Метаданные модели</h3>' +
    details([['Модель', metadata.name], ['Задача', metadata.task], ['Устройство', metadata.device], ['Задержка', latency]])
}

export function dialogContent(type, state) {
  switch (type) {
    case 'export':
      return { title: 'Экспорт', html: '<p>В PNG попадут кадр и видимые слои. Координаты в YOLO TXT нормализованы к размерам исходного кадра.</p>' +
        commands(exportActions.map(([action, label]) => ['export-' + action, 'download', label])) }
    case 'sources': {
      const connected = state.media?.kind === 'camera'
      return { title: 'Источники мониторинга', html:
        '<div class="monitor-source-list">' +
        '<section><strong>CAM-04 / Упаковочная линия</strong><p>Демонстрационная архивная запись с размеченными объектами и событиями.</p>' +
        commands([['demo','record','Открыть архив']]) + '</section>' +
        '<section><strong>Камера устройства</strong><p>Поток отображается в браузере. Для просмотра разрешите доступ к камере.</p>' +
        commands([connected ? ['stop-camera','close','Отключить камеру'] : ['camera','camera','Включить камеру']]) + '</section>' +
        '<section><strong>Локальный файл</strong><p>Откройте видеозапись или отдельный кадр для просмотра и разметки.</p>' +
        commands([['load','folder','Открыть файл']]) + '</section></div>' }
    }
    case 'settings':
      return { title: 'Настройки рабочей области', html: commands([
        ['rail', 'expand', 'Навигация'], ['inspector', 'panel', 'Инспектор'],
        ['journal', 'journal', 'Журнал'], ['demo', 'camera', 'Демо-кадр'],
      ]) + '<h3>Горячие клавиши</h3>' + details([
        ['Режим разметки', '⌘ / Ctrl + Shift + E'], ['Отменить', '⌘ / Ctrl + Z'], ['Повторить', '⌘ / Ctrl + Shift + Z'],
        ['Выбор / перемещение кадра', 'V / H'], ['Рамка / точка / поза', 'B / K / P'],
        ['Масштаб', 'Колесо или трекпад'],
      ]) }
    case 'overview':
      return { title: 'Обзор рабочей области', html: overview(state) }
    case 'recordings':
      return { title: 'Записи', html: '<p>Откройте видео с устройства или вернитесь к демонстрационному кадру упаковочной линии.</p>' +
        commands([['load', 'folder', 'Открыть файл'], ['demo', 'camera', 'Демо-кадр CAM-04']]) }
    case 'analytics':
      return { title: 'Аналитика кадра', html: analytics(state) }
    case 'layer-rename': {
      const layer = state.layers.find(candidate => candidate.id === state.renameId)
      return { title: 'Переименовать слой', html: '<form id="rename-layer" aria-label="Название слоя">' +
        '<input type="hidden" name="id" value="' + escape(layer?.id ?? '') + '">' +
        '<label class="inspect-field"><span>Название</span><input type="text" name="name" value="' + escape(layer?.name ?? '') +
        '" required maxlength="60" autofocus></label><div style="margin-top:12px"><button type="submit" class="button primary">Сохранить</button></div></form>' }
    }
    default:
      return { title: 'Рабочая область', html: '' }
  }
}
