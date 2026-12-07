import { assetURL, demoEvents, demoFrame, demoItems, itemLayers, layerDefaults, toolsMeta, variants } from './data.js'
import { mountShell, tabs } from './shell.js'
import { icon } from './icons.js'
import { createViewport } from './viewport.js'
import { dialogContent } from './dialogs.js'
import { renderInspector } from './inspector.js'
import { openDemo, openDemoReplay, openMedia, restoreLocalMedia, saveLocalMedia } from './media.js'
import { captureEpoch, frameNumber, monitorEvents } from './monitor-events.js'
import { readHeatmap, readUltralyticsResults, yoloLabels } from './adapter.js'

const variant = document.body.dataset.variant
const preset = variants[variant]
const control = variant === 'control'
const sourceKinds = {demo:'Демо-кадр',image:'Локальный кадр',video:'Локальное видео',camera:'Камера устройства',empty:'Без источника'}
const storageKey = 'nros-vision-v1-' + variant
const clone = value => structuredClone(value)
const $ = selector => document.querySelector(selector)
const $$ = selector => document.querySelectorAll(selector)
const escape = value => String(value ?? '').replace(/[&<>"']/g, symbol => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[symbol]))
const severity = {info:'INFO',success:'OK',warn:'WARN',error:'ERROR'}
const timestamp = new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3})
const emptyMedia = {kind:'empty',id:'',name:'Кадр не выбран'}
const defaultState = {
  media: demoFrame, tab:preset.tab, mode:preset.mode ?? 'monitor', tool:'select', activeJoint:0, selected:[], selectedEvent:preset.event ?? '',
  layers:clone(layerDefaults), items:clone(demoItems), events:clone(demoEvents), metadata:{}, sourceVisible:true,
  inspector:true, inspectorWidth:null, inspectorHeight:null, journal:true, rail:false, clean:false, follow:true, overlays:true,
}
let initial
try { initial = JSON.parse(localStorage.getItem(storageKey)) } catch {}
const state = {...defaultState, ...initial, clean:false, selected:[]}
const past = []
const future = []
let clipboard = []
let mediaSession = null
let mediaGeneration = 0
let mediaWrite = Promise.resolve()
let videoAbort
let cancelVideoFrame = () => {}
let saveTimer
let statusTimer
let activeFile = null
let replayTools
let feedStatus = ''
let bufferingTimer
let timelineKey
let pausedAt = 0

mountShell(variant)
const app = $('#workspace')
const canvas = $('#viewport')
const preview = createViewport(canvas,{
  getState: viewportState,
  onSelect: ids => {
    state.selected = ids
    if (ids.length && state.tab !== 'detections') setTab('detections')
    else updateInspector()
    preview.render()
  },
  onChange: (items, phase) => {
    if (phase === 'commit') {
      commit(items)
      log('success','annotation','GEOMETRY_CHANGED','Геометрия обновлена',state.selected[0],'Изменения сохранены в координатах исходного кадра.')
    }
  },
  onCreate: item => {
    const id = item.id ?? crypto.randomUUID()
    const label = item.label || toolsMeta.find(([type]) => type === item.type)?.[2] || 'Аннотация'
    const entry = {...item, id, label, layer:item.layer ?? itemLayers[item.type] ?? 'labels', source:'manual'}
    state.layers = state.layers.map(layer => layer.id === entry.layer ? {...layer,visible:true} : layer)
    state.selected = [id]
    state.tab = 'detections'
    commit([...state.items,entry])
    log('success','annotation','ANNOTATION_CREATED','Добавлена аннотация «' + label + '»',id, describe(entry))
  },
  onCursor: point => { $('#coordinates').textContent = point ? 'X ' + Math.round(point.x) + '   Y ' + Math.round(point.y) : 'X —   Y —' },
  onZoom: percent => { $('#zoom-output').textContent = percent == null ? '—' : Math.round(percent) + '%' },
})

function persist() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(writeState,180)
}
function writeState() {
  try {
    localStorage.setItem(storageKey,JSON.stringify({...state,events:state.events.slice(0,200),selected:[],clean:false}))
    $('#save-state').textContent = 'Сохранено локально'
  } catch {
    $('#save-state').textContent = 'Хранилище заполнено'
  }
}
function notice(text) {
  $('#status-action').textContent = text
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => { $('#status-action').textContent = '' },4200)
}
function describe(item) {
  if (item.type === 'box') return [item.x,item.y,item.w,item.h].map(Math.round).join(' / ') + ' px (X / Y / Ш / В).'
  if (item.points) return 'Вершин в координатах кадра: ' + item.points.length + '.'
  if (item.from && item.to) return 'Связь ' + item.from + ' → ' + item.to
  return Number.isFinite(item.x) ? 'Координаты: ' + Math.round(item.x) + ', ' + Math.round(item.y) + ' px.' : ''
}
function currentFrame() {
  const video = videoElement()
  if (state.media.replay && video) return frameNumber(video.currentTime,state.media.fps,video.duration)
  if (state.media.kind === 'demo') return '001284'
  return video ? seconds(video.currentTime) : state.media.kind === 'image' ? '000001' : '—'
}
function log(level, source, code, message, target, detail = '') {
  const journal = $('#journal-body')
  const scroll = journal.scrollTop
  const previousHeight = journal.scrollHeight
  state.events.unshift({id:crypto.randomUUID(), time:new Date().toISOString(), level, source, code, message, target, detail, frame:currentFrame(),origin:'local',mediaId:state.media.id})
  state.events = state.events.slice(0,200)
  renderEvents()
  journal.scrollTop = state.follow ? 0 : scroll ? scroll + Math.max(0,journal.scrollHeight - previousHeight) : scroll
  if (state.tab === 'events') updateInspector()
  notice(message)
  persist()
}
function renderEvents() {
  const filter = $('#journal-search').value.toLowerCase().trim()
  const level = $('#journal-level').value
  const visible = state.events.filter(event => (level === 'all' || level === event.level) &&
    (!filter || [event.message,event.source,event.code,event.detail,event.frame,severity[event.level]].join(' ').toLowerCase().includes(filter)))
  $('#journal-count').textContent = state.events.length
  $('#journal-foot-count').textContent = visible.length + ' / ' + state.events.length
  $('#no-events').hidden = visible.length > 0
  $('#events').innerHTML = visible.map(event => `<tr class="event-row" role="row" tabindex="0" data-action="select-event" data-id="${escape(event.id)}" data-level="${escape(event.level)}" data-selected="${event.id === state.selectedEvent}" aria-label="${escape(event.message)}"><td role="cell" class="cell-time">${timestamp.format(new Date(event.time))}</td><td role="cell" class="cell-level"><span class="level level-${event.level}">${severity[event.level]}</span></td><td role="cell" class="cell-source">${escape(event.source)}<span class="event-origin">${event.origin === 'demo' ? 'демо' : 'локально'}</span></td><td role="cell" class="cell-event"><span class="event-code">${escape(event.code)}</span><span class="event-name">${escape(event.message)}</span></td><td role="cell" class="cell-frame">${escape(event.frame)}</td></tr>`).join('')
}
function updateInspector() {
  for (const [tab] of Object.entries(tabs)) {
    const active = tab === state.tab
    const node = $('#tab-' + tab)
    node.setAttribute('aria-selected',active)
    node.tabIndex = active ? 0 : -1
  }
  const content = $('#inspector-content')
  const scroll = content.scrollTop
  const active = content.contains(document.activeElement) ? document.activeElement : null
  const attrs = active?.dataset ?? {}
  content.setAttribute('aria-labelledby','tab-' + state.tab)
  const event = state.events.find(record => record.id === state.selectedEvent)
  content.innerHTML = renderInspector({...state,event,control})
  content.scrollTop = scroll
  if (active) {
    const candidate = [...content.querySelectorAll('button,input,select')].find(node => {
      const pairs = Object.entries(attrs)
      return pairs.length > 0 && pairs.every(([key,value]) => node.dataset[key] === value)
    })
    candidate?.focus({preventScroll:true})
  }
}
function changeMode(mode) {
  if (mode === state.mode) return
  if (control && mode === 'annotate') videoElement()?.pause()
  state.mode = mode
  state.tool = 'select'
  preview.cancel()
  render()
  log('info','workspace','MODE_CHANGED',mode === 'annotate' ? 'Открыт режим разметки' : 'Открыт мониторинг')
}
function setTab(tab) {
  state.tab = tab
  state.inspector = true
  $('#inspector-content').scrollTop = 0
  render()
  persist()
}
function markSelected(id) {
  if (!state.items.some(item => item.id === id)) return
  state.selected = [id]
  setTab('detections')
}
function selectEvent(id) {
  state.selectedEvent = id
  const event = state.events.find(record => record.id === id)
  if (state.media.replay && Number.isFinite(event?.at)) seekArchive(event.at)
  const sameFrame = event?.origin === 'demo' ? state.media.kind === 'demo' : event?.mediaId === state.media.id
  if (sameFrame && state.items.some(item => item.id === event.target)) state.selected = [event.target]
  setTab('events')
  renderEvents()
  document.querySelector('.event-row[data-selected="true"]')?.focus({preventScroll:true})
}
function setTool(tool) {
  if (state.mode !== 'annotate') return
  state.tool = tool
  preview.cancel()
  render()
  persist()
}
function render() {
  app.classList.toggle('inspector-closed',!state.inspector)
  app.classList.toggle('journal-closed',!state.journal)
  app.classList.toggle('rail-expanded',state.rail)
  app.classList.toggle('clean',state.clean)
  app.dataset.mode = state.mode
  $('[data-action=clean]').setAttribute('aria-pressed',state.clean)
  app.style.setProperty('--inspector-w',state.inspector && state.inspectorWidth ? state.inspectorWidth + 'px' : '')
  app.style.setProperty('--trace-inspector-h',state.inspectorHeight ? state.inspectorHeight + 'px' : '')
  for (const type of ['monitor','annotate']) $('[data-action="' + type + '"]').setAttribute('aria-pressed',state.mode === type)
  for (const [tool] of toolsMeta) $('[data-action="tool-' + tool + '"]').setAttribute('aria-pressed',state.tool === tool)
  for (const [type,value] of [['rail',state.rail],['inspector',state.inspector],['journal',state.journal]]) {
    for (const node of $$('[data-action="' + type + '"][aria-expanded]')) node.setAttribute('aria-expanded',value)
  }
  const nav = ({events:'events',camera:'cameras',models:'models'})[state.tab] ?? 'monitor'
  for (const node of $$('.rail-button')) node.setAttribute('aria-current',node.dataset.action === 'nav-' + nav)
  $('[data-action="undo"]').disabled = !past.length
  $('[data-action="redo"]').disabled = !future.length
  $('#annotation-tools').hidden = state.mode !== 'annotate'
  $('#tool-hint').hidden = state.mode !== 'annotate' || state.tool === 'select'
  $('#tool-hint').textContent = state.tool === 'polygon' ? 'Клик — точка · Enter — завершить' : state.tool === 'link' ? 'Выберите две ключевые точки' : (toolsMeta.find(([id]) => id === state.tool)?.[2] ?? '')
  $('#camera-title').textContent = state.media.name || 'Кадр не выбран'
  $('.source-code').textContent = state.media.kind === 'demo' ? 'CAM-04' : state.media.kind === 'camera' ? 'LOCAL-CAM' : 'LOCAL'
  $('#source-kind').textContent = state.media.replay ? 'Демо-запись' : sourceKinds[state.media.kind]
  $('#stage-subtitle').textContent = {demo:'Архив инспекции / 7 декабря 2026',image:'Изображение открыто в браузере',video:'Запись открыта в браузере',camera:'Видеопоток с камеры устройства',empty:'PNG, JPG, WebP или видео'}[state.media.kind]
  $('#view-label').textContent = {demo:'АРХИВ CAM-04',video:'ЛОКАЛЬНАЯ ЗАПИСЬ',camera:'LOCAL-CAM',image:'ЛОКАЛЬНЫЙ ФАЙЛ'}[state.media.kind] ?? ''
  $('#view-frame').textContent = state.media.kind === 'video' ? currentFrame() : 'FRAME ' + currentFrame()
  $('#session-tag').textContent = state.media.kind === 'demo' ? 'Локальное демо' : state.media.kind === 'camera' ? 'Камера устройства' : 'Локальная сессия'
  $('#empty-view').hidden = state.media.kind !== 'empty'
  $('.viewport-badges').hidden = state.media.kind === 'empty'
  $('#coordinates').hidden = state.media.kind === 'empty'
  $('#metric-resolution').textContent = state.media.width ? state.media.width + ' × ' + state.media.height : '—'
  $('#metric-objects').textContent = state.items.filter(item => item.type === 'box').length
  $('#metric-poses').textContent = state.items.filter(item => item.type === 'pose').length
  $('#metric-latency').textContent = state.metadata.latency != null ? state.metadata.latency + ' мс' : '—'
  $('#playback').hidden = !videoElement()
  renderSources()
  if (control) {
    $('#metric-fps').textContent = Number.isFinite(state.media.fps) ? state.media.fps + ' кадр/с' : '—'
    $('[data-action=overlay]').setAttribute('aria-pressed',state.overlays)
    $('[data-action=follow]').setAttribute('aria-pressed',state.follow)
    renderTimeline()
  }
  updateTransport()
  updateInspector()
  preview.render()
}
function commit(items) {
  past.push(state.items)
  if (past.length > 75) past.shift()
  future.length = 0
  state.items = items
  render()
  persist()
}
function restoreHistory(direction) {
  const from = direction === 'undo' ? past : future
  const to = direction === 'undo' ? future : past
  if (!from.length) return
  to.push(state.items)
  state.items = from.pop()
  state.selected = state.selected.filter(id => state.items.some(item => item.id === id))
  render()
  log('info','annotation',direction === 'undo' ? 'EDIT_UNDONE' : 'EDIT_REDONE',direction === 'undo' ? 'Последнее изменение отменено' : 'Изменение восстановлено')
}
const unlocked = item => !state.layers.find(layer => layer.id === item.layer)?.locked
function deleteItems() {
  if (state.mode !== 'annotate') return
  const ids = state.items.filter(item => state.selected.includes(item.id) && unlocked(item)).map(item => item.id)
  if (!ids.length) return
  const list = state.items.filter(item => !ids.includes(item.id) && !ids.some(id => [item.from,item.to].some(point => typeof point === 'string' && point.split(':')[0] === id)))
  state.selected = state.selected.filter(id => !ids.includes(id))
  commit(list)
  log('info','annotation','ANNOTATION_DELETED','Удалено объектов: ' + ids.length)
}
function pasteItems() {
  if (!clipboard.length || state.mode !== 'annotate' || state.media.kind === 'empty') return
  const remap = new Map(clipboard.map(item => [item.id,crypto.randomUUID()]))
  const items = clone(clipboard).filter(unlocked).map(item => {
    const moved = {...item,id:remap.get(item.id),source:'manual',originalSource:item.originalSource ?? item.source}
    for (const [axis,limit] of [['x',state.media.width],['y',state.media.height]]) {
      const move = point => { if (Number.isFinite(point[axis])) point[axis] = Math.min(point[axis] + 12, limit) }
      move(moved)
      moved.points?.forEach(move)
    }
    for (const prop of ['from','to']) {
      if (typeof moved[prop] !== 'string') continue
      const [id,index] = moved[prop].split(':')
      moved[prop] = remap.has(id) ? remap.get(id) + (index == null ? '' : ':' + index) : moved[prop]
    }
    return moved
  })
  if (!items.length) return
  state.selected = items.map(item => item.id)
  commit([...state.items,...items])
  log('success','annotation','ANNOTATION_DUPLICATED','Вставлено объектов: ' + items.length)
}
function seconds(value) {
  const ms = Math.floor((value || 0) * 1000)
  const pad = (part,length = 2) => String(part).padStart(length,'0')
  return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + '.' + pad(ms % 1000,3)
}
function videoElement() {
  const drawable = mediaSession?.drawable
  return drawable instanceof HTMLVideoElement ? drawable : null
}
function viewportState() {
  if (!control) return state
  const video = videoElement()
  const items = state.overlays || state.mode === 'annotate' ? state.items : []
  return {...state,items:state.media.replay && video && replayTools ? replayTools.replayItems(items,video.currentTime) : items}
}
function renderSources() {
  const picker = $('#source-picker')
  const demo = new Option('CAM-04 / Линия упаковки','demo')
  const file = new Option('Открыть файл…','open')
  const empty = new Option('Очистить кадр','empty')
  if (control) {
    const current = new Option(state.media.kind === 'camera' ? 'LOCAL-CAM / Камера устройства' : state.media.name,'current')
    const camera = new Option(state.media.kind === 'camera' ? 'Отключить камеру' : 'Камера устройства…',state.media.kind === 'camera' ? 'stop-camera' : 'camera')
    picker.replaceChildren(...(state.media.kind === 'demo' ? [demo] : [current,demo]),camera,file,empty)
  } else {
    const local = ['image','video'].includes(state.media.kind)
    picker.replaceChildren(...(local ? [new Option(state.media.file,'current'),demo] : [demo]),file,empty)
  }
}
function setFeedStatus(value) {
  feedStatus = value
  if (control) paintFeed()
}
function paintFeed() {
  const video = videoElement()
  const replay = state.media.replay
  const camera = state.media.kind === 'camera'
  const buffered = !video || video.readyState >= 2
  const stateName = feedStatus || (video ? (!buffered ? 'loading' : video.paused ? 'paused' : camera ? 'live' : 'playing') :
    state.media.kind === 'empty' ? 'offline' : 'ready')
  const labels = {
    loading: 'Открываем источник', error:'Ошибка источника', offline:'Источник отключён',
    ready:replay || state.media.kind === 'demo' ? 'Архивный кадр' : 'Кадр открыт',
    paused:camera ? 'Камера на паузе' : 'Пауза', live:'Камера активна', playing:replay ? 'Архив воспроизводится' : 'Запись воспроизводится',
  }
  const node = $('.feed-state')
  if (node.dataset.state !== stateName) {
    node.dataset.state = stateName
    $('.view-label').dataset.state = stateName
  }
  setText('#feed-state',labels[stateName])
}
function setText(selector, text) {
  const node = $(selector)
  if (node && node.textContent !== text) node.textContent = text
}
function renderTimeline() {
  const video = videoElement()
  const isSeekable = video && Number.isFinite(video.duration) && video.duration > 0
  $('#monitor-timeline').hidden = !isSeekable
  $('.monitor-speed').hidden = !isSeekable
  if (!isSeekable) return
  const key = state.media.id + '/' + video.duration + '/' + String(state.media.replay)
  if (timelineKey === key) return
  timelineKey = key
  $('#timeline-id').textContent = state.media.replay ? 'CAM-04' : 'ФАЙЛ'
  $('#timeline-mode').textContent = state.media.replay ? 'Архив' : 'Запись'
  const format = time => video.duration < 4 ? seconds(time).slice(3,10) :
    seconds(Math.round(time)).slice(video.duration >= 3600 ? 0 : 3,8)
  const ticks = Array.from({length:5},(_,idx) => '<span>' + format(video.duration * idx / 4) + '</span>')
  $('#timeline-ticks').innerHTML = ticks.join('')
  const marks = state.media.replay ? state.events.filter(event => event.origin === 'demo' && event.at > 0 && event.at < video.duration) : []
  $('#timeline-markers').innerHTML = marks.map(event => '<button type="button" class="timeline-marker" data-action="select-event" data-id="' +
    escape(event.id) + '" data-level="' + event.level + '" style="--position:' + (event.at / video.duration * 100).toFixed(3) +
    '%" aria-label="Кадр ' + escape(event.frame) + ': ' + escape(event.message) + '" title="' + escape(event.message) + '"></button>').join('')
}
function seekArchive(at) {
  const video = videoElement()
  if (!video || !state.media.replay) return
  video.pause()
  video.currentTime = Math.min(video.duration,Math.max(0,at))
  updateTransport()
}
function updateTransport() {
  const video = videoElement()
  const tag = $('#caption')
  const replay = state.media.replay
  const camera = state.media.kind === 'camera'
  if (video) {
    if (!tag.dataset.moving) {
      tag.innerHTML = '<span></span><span></span>'
      tag.dataset.moving = 'true'
    }
    const now = replay ? '#' + currentFrame() : seconds(video.currentTime)
    const duration = Number.isFinite(video.duration) ? seconds(video.duration) : 'CAM'
    setText('#caption span:first-child',now)
    setText('#caption span:last-child',replay ? seconds(video.currentTime) + ' / ' + duration : '/ ' + duration)
    setText('#view-frame', replay ? 'FRAME ' + currentFrame() : camera ? 'ПОТОК' : seconds(video.currentTime))
    if (Number.isFinite(video.duration) && video.duration > 0) {
      const seek = $('#seek')
      seek.max = video.duration
      seek.value = video.currentTime
      if (control) seek.style.setProperty('--seek-progress',(video.currentTime / video.duration * 100).toFixed(2) + '%')
    }
    const play = $('[data-action="play"]')
    const action = video.paused ? 'play' : 'pause'
    if (play.dataset.icon !== action) {
      play.dataset.icon = action
      play.innerHTML = icon(action)
      const label = video.paused ? 'Воспроизвести' : 'Пауза'
      play.setAttribute('aria-label',label)
      play.title = label
    }
    for (const button of ['previous','next']) {
      const node = $('[data-action="' + button + '"]')
      const speed = state.media.fps
      const label = Number.isFinite(speed) ? (button === 'previous' ? 'Предыдущий кадр' : 'Следующий кадр') :
        button === 'previous' ? 'Назад на 40 мс' : 'Вперёд на 40 мс'
      node.setAttribute('aria-label',label)
      node.title = label
      node.hidden = camera
    }
    if (control) $('#monitor-speed').value = String(video.playbackRate)
  } else {
    delete tag.dataset.moving
    tag.innerHTML = state.media.kind === 'demo' ? '<span>#001284</span><span>12:42:18.540 UTC</span>' :
      state.media.kind === 'image' ? '<span>#000001</span>' : '<span>—</span>'
  }
  if (control) {
    const date = $('#monitor-date')
    const value = replay && video ? captureEpoch + video.currentTime * 1000 : camera ? (video.paused ? pausedAt || Date.now() : Date.now()) : null
    date.hidden = value == null
    if (value != null) {
      const iso = new Date(value).toISOString()
      const label = iso.slice(0,10) + '  ' + iso.slice(11,23) + ' UTC'
      date.dateTime = iso
      setText('#monitor-date',label)
    }
    paintFeed()
  }
}
function connectMedia(next, file = null) {
  videoAbort?.abort()
  cancelVideoFrame()
  clearTimeout(bufferingTimer)
  mediaSession?.dispose()
  mediaSession = next
  activeFile = file
  pausedAt = 0
  state.media = next?.info ?? emptyMedia
  timelineKey = ''
  preview.setMedia(next?.drawable ?? null)
  const video = videoElement()
  if (!video) return
  videoAbort = new AbortController()
  const options = {signal:videoAbort.signal}
  function scheduleFrame() {
    if (video.paused || video.ended) return
    if (typeof video.requestVideoFrameCallback === 'function') {
      const id = video.requestVideoFrameCallback(tick)
      cancelVideoFrame = () => video.cancelVideoFrameCallback(id)
    } else {
      const id = requestAnimationFrame(tick)
      cancelVideoFrame = () => cancelAnimationFrame(id)
    }
  }
  function tick() {
    preview.render()
    updateTransport()
    scheduleFrame()
  }
  video.addEventListener('play',() => {
    cancelVideoFrame()
    scheduleFrame()
    updateTransport()
  },options)
  for (const event of ['pause','seeked','timeupdate','ended','loadedmetadata']) {
    video.addEventListener(event,() => {
      if (event === 'pause' || event === 'ended') {
        pausedAt = Date.now()
        cancelVideoFrame()
      }
      preview.render()
      updateTransport()
      if (event === 'loadedmetadata' && control) renderTimeline()
      if (event === 'ended' && control) log('info','source','PLAYBACK_ENDED','Локальная запись закончилась')
    },options)
  }
  if (!control) { scheduleFrame(); return }
  video.addEventListener('waiting',() => {
    setFeedStatus('loading')
    clearTimeout(bufferingTimer)
    bufferingTimer = setTimeout(() => {
      log('warn','source','FRAME_WAITING','Источник задерживает следующий кадр')
    },1600)
  },options)
  video.addEventListener('playing',() => {
    clearTimeout(bufferingTimer)
    setFeedStatus('')
  },options)
  video.addEventListener('error',() => {
    setFeedStatus('error')
    log('error','source','MEDIA_INTERRUPTED','Воспроизведение прервано',null,video.error?.message)
  },options)
  if (next.stream) for (const track of next.stream.getVideoTracks()) {
    const ended = () => {
      log('warn','source','CAMERA_ENDED','Камера отключилась',null,'Поток устройства завершён.')
      loadSource(null,'empty')
    }
    if (track.readyState === 'ended') queueMicrotask(() => { if (!options.signal.aborted) ended() })
    else track.addEventListener('ended',ended,options)
  }
  scheduleFrame()
}
function resetContents(kind) {
  past.length = 0
  future.length = 0
  state.selected = []
  state.items = kind === 'demo' ? clone(demoItems) : []
  state.layers = clone(layerDefaults)
  state.metadata = {}
}
function storeBlob(file) {
  mediaWrite = mediaWrite.catch(() => {}).then(() => saveLocalMedia(file,variant))
  mediaWrite.catch(error => {
    log('warn','storage','MEDIA_SAVE_FAILED','Кадр доступен в этой сессии',null,error.message)
  })
}
async function loadSource(file, kind = 'local', restore = false) {
  const generation = ++mediaGeneration
  if (control) setFeedStatus('loading')
  let fallback = false
  try {
    let next
    if (kind === 'demo') {
      if (control) {
        try {
          replayTools ??= await import('./monitor-feed.js')
          next = await openDemoReplay(replayTools.sampleReplay)
        } catch {
          fallback = true
        }
      }
      next ??= await openDemo()
    } else if (kind === 'camera') {
      const {openLocalCamera} = await import('./monitor-camera.js')
      next = await openLocalCamera()
    } else if (kind !== 'empty') {
      next = await openMedia(file)
    }
    if (generation !== mediaGeneration) { next?.dispose(); return }
    const originalId = state.media.id
    connectMedia(next,file)
    if (!restore || originalId !== state.media.id) resetContents(state.media.kind)
    if (!restore) storeBlob(file ?? null)
    if (kind === 'demo' && (control || !restore)) {
      const events = state.media.replay ? monitorEvents(state.media.fps) : demoEvents
      state.events = [...state.events.filter(event => event.origin !== 'demo'),...events].slice(0,200)
      if (!restore) state.selectedEvent = preset.event ?? ''
    }
    if (control) setFeedStatus('')
    if (!restore || (control && state.media.replay && !state.events.some(event => event.code === 'REPLAY_READY'))) {
      const code = state.media.replay ? 'REPLAY_READY' : kind === 'camera' ? 'CAMERA_OPENED' : next ? 'SOURCE_OPENED' : 'SOURCE_CLEARED'
      const message = state.media.replay ? 'Архив CAM-04 готов к воспроизведению' : kind === 'camera' ? 'Камера устройства подключена' :
        next ? 'Источник открыт · ' + state.media.file : 'Кадр закрыт'
      const detail = next ? state.media.width + ' × ' + state.media.height + ' px' +
        (state.media.fps ? ' · ' + state.media.fps + ' кадр/с' : '') +
        (state.media.replay ? ' · ' + state.media.duration.toFixed(2) + ' c · демонстрационная запись' :
          kind === 'demo' ? ' · синтетическое изображение' : kind === 'camera' ? ' · медиапоток в браузере' : ' · локальный файл') : ''
      log('info','source',code,message,null,detail)
    }
    render()
    renderEvents()
    if (fallback) log('warn','source','REPLAY_STILL_FALLBACK','Открыт контрольный кадр CAM-04',null,'Воспроизведение видео в этом браузере недоступно.')
    if (state.media.replay && state.mode === 'monitor') await next.drawable.play().catch(() => {})
    persist()
  } catch (error) {
    if (generation !== mediaGeneration) return
    if (control) setFeedStatus('error')
    if (restore) { connectMedia(null); resetContents('empty'); render() }
    log('error','source',kind === 'camera' ? 'CAMERA_OPEN_FAILED' : 'SOURCE_OPEN_FAILED',kind === 'camera' ? 'Не удалось включить камеру' : 'Не удалось открыть источник',null,error.message)
  }
}
async function boot() {
  renderEvents()
  render()
  if (['image','video'].includes(state.media.kind)) {
    const generation = mediaGeneration
    try {
      const file = await restoreLocalMedia(variant)
      if (generation !== mediaGeneration) return
      if (file) await loadSource(file,'local',true)
      else {
        connectMedia(null); resetContents('empty'); render()
        log('warn','storage','MEDIA_REOPEN_REQUIRED','Откройте исходный файл повторно',null,'Файл недоступен в локальном хранилище.')
      }
    } catch (error) {
      if (generation === mediaGeneration) {
        connectMedia(null); resetContents('empty'); render()
        log('warn','storage','MEDIA_RESTORE_FAILED','Не удалось восстановить исходный файл',null,error.message)
      }
    }
  } else if (state.media.kind === 'demo') await loadSource(null,'demo',true)
  else if (state.media.kind === 'camera') await loadSource(null,'demo')
}
function download(content, name, mime = 'application/json') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([typeof content === 'string' ? content : JSON.stringify(content,null,2)],{type:mime}))
  const link = Object.assign(document.createElement('a'),{href:url,download:name})
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url),2000)
}
async function exportFile(kind) {
  if (!['workspace','pose-config'].includes(kind) && state.media.kind === 'empty') throw new Error('Сначала откройте исходный кадр')
  if (kind === 'original' && state.media.kind === 'camera') throw new Error('Для камеры доступен снимок кадра в PNG.')
  const stem = state.media.file?.replace(/\.[^.]+$/,'') || 'nros-vision'
  if (kind === 'original') {
    const file = state.media.kind === 'demo' ? await fetch(assetURL(state.media.file)).then(res => {if (!res.ok) throw new Error('Демо-файл недоступен'); return res.blob()}) : activeFile ?? await restoreLocalMedia(variant)
    if (!file) throw new Error('Исходный файл отсутствует в локальном хранилище')
    download(file,state.media.file)
  } else if (kind === 'workspace') {
    download({format:'nros-vision-workspace',version:1,media:state.media,items:state.items,layers:state.layers,metadata:state.metadata,mode:state.mode},stem + '-workspace.json')
  } else if (kind === 'annotations') {
    download({format:'nros-vision-annotations',version:1,media:state.media,items:state.items,layers:state.layers},stem + '-annotations.json')
  } else if (kind === 'pose-config') {
    const names = new Map(state.items.filter(item => item.type === 'pose').map(item => [item.classId ?? 0,item.label || 'person']))
    if (!names.size) names.set(0,'person')
    const classes = [...names.entries()].sort(([a],[b]) => a - b).map(([id,name]) => '  ' + id + ': ' + JSON.stringify(name))
    const config = ['kpt_shape: [17, 3]','flip_idx: [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]','names:',...classes,''].join('\n')
    download(config,stem + '-coco17.yaml','text/yaml')
  } else if (kind === 'detection' || kind === 'pose') {
    const labels = yoloLabels(state.items,state.media,kind === 'detection' ? 'box' : 'pose')
    if (!labels) throw new Error('Нет подходящих аннотаций для этого формата')
    download(labels + '\n',stem + (kind === 'pose' ? '-pose' : '') + '.txt','text/plain')
  } else {
    const sizes = {'native':[state.media.width,state.media.height], '1080':[1920,1080], '4k':[3840,2160]}
    const [width,height] = sizes[kind]
    const blob = await preview.exportPNG(width,height)
    download(blob,stem + '-' + width + 'x' + height + '.png')
  }
  log('success','export','FILE_EXPORTED','Экспорт готов · ' + kind)
}
function openDialog(kind, options = {}) {
  const modal = $('#modal')
  const {title,html} = dialogContent(kind,{...state,...options})
  modal.innerHTML = '<header class="dialog-header"><h2 id="modal-heading">' + title + '</h2><button class="icon-button" data-action="close-dialog" type="button" aria-label="Закрыть">' + icon('close') + '</button></header><div class="dialog-body">' + html + '</div>'
  if (!modal.open) modal.showModal()
}
function restoreWorkspace(payload) {
  const allowedTypes = new Set([...Object.keys(itemLayers),'ray','track','text'])
  if (payload.version !== 1 || !Array.isArray(payload.items) || payload.items.length > 10000) throw new Error('Неподдерживаемая версия рабочего пространства')
  if (payload.media?.width !== state.media.width || payload.media?.height !== state.media.height) throw new Error('Откройте кадр такого же размера, как в файле разметки')
  const validPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y)
  const checked = new Set()
  for (const item of payload.items) {
    if (!allowedTypes.has(item?.type) || typeof item.id !== 'string' || checked.has(item.id) || !layerDefaults.some(layer => layer.id === item.layer)) throw new Error('Неизвестный тип, слой или идентификатор аннотации')
    if (item.type === 'box' && (!validPoint(item) || !Number.isFinite(item.w) || !Number.isFinite(item.h) || item.w < 1 || item.h < 1)) throw new Error('Некорректная геометрия рамки')
    if (['line','vector','ray','track','pose','polygon'].includes(item.type) && (!Array.isArray(item.points) || item.points.some(point => !validPoint(point)) || item.points.length > 10000)) throw new Error('Некорректные точки аннотации')
    if (['keypoint','heat','marker','text'].includes(item.type) && !validPoint(item)) throw new Error('Некорректная координата аннотации')
    checked.add(item.id)
  }
  if (Array.isArray(payload.layers) && payload.layers.length === layerDefaults.length && new Set(payload.layers.map(layer => layer?.id)).size === layerDefaults.length &&
    payload.layers.every(layer => typeof layer.name === 'string' && layerDefaults.some(standard => standard.id === layer.id))) state.layers = payload.layers
  if (payload.metadata && typeof payload.metadata === 'object') state.metadata = payload.metadata
  if (['monitor','annotate'].includes(payload.mode)) state.mode = payload.mode
  state.selected = []
  commit(payload.items)
}
async function importFile(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Размер файла JSON превышает 20 МБ')
  const payload = JSON.parse(await file.text())
  if (['nros-vision-workspace','nros-vision-annotations'].includes(payload?.format)) {
    restoreWorkspace(payload)
    log('success','import','WORKSPACE_IMPORTED','Разметка восстановлена',null,file.name)
  } else if (Array.isArray(payload?.heatmap)) {
    const points = readHeatmap(payload,state.media)
    state.layers = state.layers.map(layer => layer.id === 'heat' ? {...layer,visible:true} : layer)
    commit([...state.items,...points])
    log('success','import','HEATMAP_IMPORTED','Импортировано точек: ' + points.length,null,file.name)
  } else {
    const result = readUltralyticsResults(payload,state.media)
    state.metadata = {...result.metadata}
    commit([...state.items.filter(item => item.source === 'manual'),...result.items])
    setTab('detections')
    log('success','import','RESULTS_IMPORTED','Загружены результаты · ' + result.items.length + ' элементов',result.items[0]?.id,file.name)
  }
}
function changeLayer(action,id) {
  const index = state.layers.findIndex(layer => layer.id === id)
  const layer = state.layers[index]
  if (!layer) return
  if (action === 'rename') { openDialog('layer-rename',{renameId:id}); return }
  if (action === 'up' || action === 'down') {
    const next = index + (action === 'up' ? -1 : 1)
    if (next < 0 || next >= state.layers.length) return
    ;[state.layers[index],state.layers[next]] = [state.layers[next],state.layers[index]]
  }
  if (action === 'visible') layer.visible = !layer.visible
  if (action === 'lock') layer.locked = !layer.locked
  render()
  log('info','layers','LAYER_' + action.toUpperCase(),'Слой «' + layer.name + '» обновлён',null,(action === 'visible' ? (layer.visible ? 'Видимость включена.' : 'Слой скрыт.') : action === 'lock' ? (layer.locked ? 'Защита от редактирования включена.' : 'Защита от редактирования снята.') : 'Изменён порядок отображения.'))
}
async function fullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else if (app.requestFullscreen) await app.requestFullscreen()
  else state.clean = !state.clean
  render()
}
const modalActions = new Set(['export','settings','overview','recordings','analytics','sources'])
const panelByNavigation = {cameras:'camera',models:'models',events:'events',monitor:'detections'}

async function act(node) {
  const {action,id} = node.dataset
  if (action.startsWith('tab-')) {setTab(action.slice(4)); return}
  if (action.startsWith('tool-')) {setTool(action.slice(5)); return}
  if (action.startsWith('layer-')) {changeLayer(action.slice(6),id); return}
  if (action.startsWith('export-')) {await exportFile(action.slice(7)); $('#modal').close(); return}
  if (action.startsWith('nav-')) {
    const name = action.slice(4)
    if (panelByNavigation[name]) {
      if (name === 'monitor') changeMode('monitor')
      if (name === 'events') state.journal = true
      setTab(panelByNavigation[name])
    } else openDialog(name)
    return
  }
  if (modalActions.has(action)) {openDialog(action); return}
  if (['rail','inspector','journal'].includes(action)) {state[action] = !state[action]; render(); persist(); return}
  const video = videoElement()
  switch (action) {
    case 'load': $('#modal').close(); $('#media-file').click(); break
    case 'import-results': $('#modal').close(); $('#json-file').click(); break
    case 'close-dialog': $('#modal').close(); break
    case 'demo': $('#modal').close(); await loadSource(null,'demo'); break
    case 'camera': $('#modal').close(); await loadSource(null,'camera'); break
    case 'stop-camera':
      $('#modal').close()
      if (state.media.kind === 'camera') {
        log('info','source','CAMERA_STOPPED','Камера устройства отключена')
        await loadSource(null,'empty')
      }
      break
    case 'overlay':
      state.overlays = !state.overlays
      render()
      log('info','layers','OVERLAY_VISIBILITY',state.overlays ? 'Аннотации показаны' : 'Аннотации скрыты')
      break
    case 'follow':
      state.follow = !state.follow
      node.setAttribute('aria-pressed',state.follow)
      if (state.follow) $('#journal-body').scrollTop = 0
      persist()
      break
    case 'monitor': case 'annotate': changeMode(action); break
    case 'undo': case 'redo': restoreHistory(action); break
    case 'zoom-in': preview.zoomBy(1.2); break
    case 'zoom-out': preview.zoomBy(1 / 1.2); break
    case 'fit': preview.fit(); break
    case 'actual': preview.actualSize(); break
    case 'clean':
      state.clean = !state.clean
      render()
      if (state.clean) $('#clean-exit').focus()
      else $('.stage-actions [data-action="clean"]').focus()
      break
    case 'full': await fullscreen(); break
    case 'select-item': markSelected(id); break
    case 'select-event': selectEvent(id); break
    case 'select-event-target': markSelected(id || state.events.find(event => event.id === state.selectedEvent)?.target); break
    case 'delete': deleteItems(); break
    case 'save-log': download(state.events,'nros-event-log.json'); notice('Журнал выгружен'); break
    case 'play':
      if (!video) break
      if (video.paused) await video.play()
      else video.pause()
      log('info','source',video.paused ? 'PLAYBACK_PAUSED' : 'PLAYBACK_STARTED',video.paused ? 'Видео приостановлено' : 'Воспроизведение начато')
      break
    case 'previous': case 'next':
      if (video && Number.isFinite(video.duration)) {
        const step = Number.isFinite(state.media.fps) ? 1 / state.media.fps : .04
        video.pause()
        video.currentTime = Math.min(video.duration,Math.max(0,video.currentTime + (action === 'next' ? step : -step)))
      }
      break
  }
}

function handleAction(node) {
  act(node).catch(error => log('error','workspace','ACTION_FAILED','Действие не выполнено',null,error.message))
}
document.addEventListener('click',event => {
  const node = event.target.closest('[data-action]')
  if (node) handleAction(node)
  if (event.target === $('#modal')) $('#modal').close()
})
document.addEventListener('keydown',event => {
  const tab = event.target.closest('.inspector-tabs [role="tab"]')
  if (tab && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
    const list = [...$$('.inspector-tabs [role="tab"]')]
    const position = list.indexOf(tab)
    const next = event.key === 'Home' ? list[0] : event.key === 'End' ? list.at(-1) : list[(position + (event.key === 'ArrowLeft' ? -1 : 1) + list.length) % list.length]
    event.preventDefault()
    handleAction(next)
    next.focus()
    return
  }
  if (event.target.matches('.event-row') && ['Enter',' '].includes(event.key)) {
    event.preventDefault(); handleAction(event.target); return
  }
  if ($('#modal').open || event.target.closest('input,textarea,select,[contenteditable=true]')) return
  const command = event.metaKey || event.ctrlKey
  const key = event.key.toLowerCase()
  if (command && event.shiftKey && key === 'e') {event.preventDefault(); changeMode(state.mode === 'monitor' ? 'annotate' : 'monitor'); return}
  if (command && key === 'z') { event.preventDefault(); restoreHistory(event.shiftKey ? 'redo' : 'undo'); return }
  if (command && key === 'y') { event.preventDefault(); restoreHistory('redo'); return }
  if (event.key === 'Escape' && state.clean) { state.clean = false; render(); $('.stage-actions [data-action=clean]').focus(); return }
  if (state.mode !== 'annotate' || (!command && event.target.closest('button,a'))) return
  if (key === 'delete' || key === 'backspace') { event.preventDefault(); deleteItems(); return }
  if (command && (key === 'c' || key === 'd')) {
    if (!state.selected.length) return
    event.preventDefault()
    clipboard = clone(state.items.filter(item => state.selected.includes(item.id)))
    if (key === 'd') pasteItems()
    else notice('Выделенные объекты скопированы')
    return
  }
  if (!command && !event.altKey) {
    const tool = toolsMeta.find(entry => entry[3].toLowerCase() === key)
    if (tool) setTool(tool[0])
  }
})
document.addEventListener('paste',event => {
  if (event.target.closest('input,textarea,select,[contenteditable=true]')) return
  const image = [...(event.clipboardData?.files ?? [])].find(file => file.type.startsWith('image/'))
  if (image) {event.preventDefault(); loadSource(image)}
  else if (state.mode === 'annotate' && clipboard.length) {event.preventDefault(); pasteItems()}
})
$('#media-file').addEventListener('change',event => {
  const [file] = event.target.files
  if (file) loadSource(file)
  event.target.value = ''
})
$('#json-file').addEventListener('change',event => {
  const [file] = event.target.files
  if (file) importFile(file).catch(error => log('error','import','IMPORT_REJECTED','JSON не загружен',null,error.message))
  event.target.value = ''
})
for (const control of ['#journal-search','#journal-level']) $(control).addEventListener('input',renderEvents)
$('#source-picker').addEventListener('change',event => {
  const value = event.target.value
  event.target.selectedIndex = 0
  if (value === 'camera' || value === 'stop-camera') handleAction({dataset:{action:value}})
  else if (value === 'open') $('#media-file').click()
  else if (value === 'empty') loadSource(null,'empty')
  else if (value === 'demo' && state.media.kind !== 'demo') loadSource(null,'demo')
})
$('#seek').addEventListener('input',event => {
  const video = videoElement()
  if (video && Number.isFinite(video.duration)) video.currentTime = Number(event.target.value)
})
if (control) {
  $('#seek').addEventListener('change',() => {
    const video = videoElement()
    if (video && Number.isFinite(video.duration)) log('info','source','PLAYHEAD_MOVED','Позиция записи изменена',null,seconds(video.currentTime))
  })
  $('#monitor-speed').addEventListener('change',event => {
    const video = videoElement()
    if (!video) return
    video.playbackRate = Number(event.target.value)
    log('info','source','PLAYBACK_RATE_CHANGED','Скорость воспроизведения · ' + event.target.value + '×')
  })
}
const well = $('.viewport-shell')
well.addEventListener('dragover',event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); well.classList.add('drag-over') } })
well.addEventListener('dragleave',event => { if (!well.contains(event.relatedTarget)) well.classList.remove('drag-over') })
well.addEventListener('drop',event => {
  event.preventDefault()
  well.classList.remove('drag-over')
  const file = event.dataTransfer.files[0]
  if (!file) return
  if (file.name.toLowerCase().endsWith('.json')) importFile(file).catch(error => log('error','import','IMPORT_REJECTED','JSON не загружен',null,error.message))
  else loadSource(file)
})
document.addEventListener('submit',event => {
  if (!event.target.matches('form#rename-layer')) return
  event.preventDefault()
  const entry = new FormData(event.target)
  const layer = state.layers.find(item => item.id === entry.get('id'))
  const name = String(entry.get('name') ?? '').trim().slice(0,80)
  if (!layer || !name) return
  const previous = layer.name
  layer.name = name
  $('#modal').close()
  render()
  log('info','layers','LAYER_RENAMED','Слой «' + previous + '» переименован',null,'Новое название: ' + name)
})
$('#inspector-content').addEventListener('change',event => {
  const {property,point,pointProperty} = event.target.dataset
  if (!property && !pointProperty) return
  const id = event.target.dataset.id ?? state.selected[0]
  const item = state.items.find(entry => entry.id === id)
  if (!item || !unlocked(item) || state.mode !== 'annotate') return
  const changed = {...item,source:'manual',originalSource:item.originalSource ?? item.source}
  const raw = event.target.value
  const key = property || pointProperty
  const numeric = ['width','classId','trackId','opacity','radius','intensity','visibility','joint','x','y','confidence','w','h'].includes(key)
  const value = event.target.type === 'checkbox' ? event.target.checked : numeric ? (raw === '' ? undefined : Number(raw)) : raw.slice(0,100)
  if (numeric && raw !== '' && !Number.isFinite(value)) return
  if (pointProperty && changed.points?.[Number(point)] != null) {
    changed.points = changed.points.map((entry,index) => index === Number(point) ? {...entry,[pointProperty]:value} : entry)
  } else if (property) changed[property] = value
  const open = $('#inspector-content details[open]')?.className
  commit(state.items.map(entry => entry.id === id ? changed : entry))
  if (open) [...$$('#inspector-content details')].find(element => element.className === open)?.setAttribute('open','')
  log('success','annotation','PROPERTY_UPDATED','Обновлено свойство объекта',id,key + ': ' + (value ?? '—'))
})
const grip = $('#inspector-resize')
function layoutResize(pointer, keyboard = false) {
  const box = $('#inspector').getBoundingClientRect()
  const container = $('.workspace').getBoundingClientRect()
  const shelf = variant === 'trace' && matchMedia('(min-width:1001px)').matches
  const fromLeft = box.left + box.width / 2 < container.width / 2
  if (shelf) {
    const value = keyboard ? box.height + pointer : container.bottom - pointer.clientY
    state.inspectorHeight = Math.round(Math.max(120,Math.min(390,value)))
    app.style.setProperty('--trace-inspector-h',state.inspectorHeight + 'px')
    grip.setAttribute('aria-valuenow',state.inspectorHeight)
  } else {
    const value = keyboard ? box.width + pointer : fromLeft ? pointer.clientX - box.left : box.right - pointer.clientX
    state.inspectorWidth = Math.round(Math.max(258,Math.min(500,container.width * .42,value)))
    app.style.setProperty('--inspector-w',state.inspectorWidth + 'px')
    grip.setAttribute('aria-valuenow',state.inspectorWidth)
  }
}
grip.addEventListener('pointerdown',event => { if (event.button === 0) grip.setPointerCapture(event.pointerId) })
grip.addEventListener('pointermove',event => { if (grip.hasPointerCapture(event.pointerId)) layoutResize(event) })
grip.addEventListener('lostpointercapture',persist)
grip.addEventListener('keydown',event => {
  if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return
  event.preventDefault()
  layoutResize(event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -12 : 12,true)
  persist()
})
window.addEventListener('pagehide',() => {
  writeState()
  if (state.media.kind === 'camera') {
    videoAbort?.abort()
    cancelVideoFrame()
    mediaSession?.dispose()
  }
})
window.addEventListener('pageshow',event => {
  if (event.persisted && state.media.kind === 'camera') loadSource(null,'empty')
})
boot()
