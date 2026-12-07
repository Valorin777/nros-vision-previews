export const assetURL = name => new URL('./assets/' + name, import.meta.url).href
export const demoFrame = { id: 'CAM-04', frame: 1284, width: 1672, height: 941, name: 'Упаковочная линия', file: 'line-04.jpg', kind: 'demo' }
export const layerDefaults = [
  ['source', 'Исходный кадр', '#8d8d8d', true],
  ['detect', 'Границы объектов', '#18d8c6', true],
  ['pose', 'Поза и ключевые точки', '#a7b6ff', true],
  ['segments', 'Сегментация', '#e879f9', true],
  ['tracks', 'Траектории', '#78a9ff', true],
  ['vectors', 'Векторы движения', '#a7f044', true],
  ['regions', 'Зоны интереса', '#ffbc57', true],
  ['heat', 'Тепловая карта', '#fa725d', false],
  ['labels', 'Подписи и маркеры', '#be95ff', true],
].map(([id, name, color, visible]) => ({ id, name, color, visible, locked: false }))

const coords = pairs => pairs.map(([x, y, visibility]) => ({ x, y, visibility: visibility ?? 2 }))
const boxes = [
  { id: 'det-017', classId: 0, label: 'person', confidence: .96, trackId: 17, color: '#18d8c6', x: 398, y: 306, w: 108, h: 391 },
  { id: 'det-026', classId: 0, label: 'person', confidence: .89, trackId: 26, color: '#18d8c6', x: 1329, y: 246, w: 68, h: 184 },
  { id: 'det-041', classId: 1, label: 'carton', confidence: .98, trackId: 41, color: '#ffbc57', x: 1123, y: 580, w: 182, h: 115 },
  { id: 'det-042', classId: 1, label: 'carton', confidence: .94, trackId: 42, color: '#ffbc57', x: 880, y: 507, w: 124, h: 77 },
  { id: 'det-043', classId: 1, label: 'carton', confidence: .93, trackId: 43, color: '#ffbc57', x: 746, y: 459, w: 89, h: 57 },
]
const people = [
  [[475,349],[470,344],[465,345,0],[446,351],[457,352,0],[426,386],[477,383],[419,450],[486,444],[436,509],[492,502],[432,506],[470,504],[426,580],[462,577],[423,664],[469,657]],
  [[1374,268],[1370,265],[1376,265,0],[1360,268],[1380,269,0],[1348,287],[1381,287],[1344,316],[1387,318],[1339,341],[1392,344],[1354,336],[1377,336],[1348,374],[1379,373],[1347,415],[1381,415]],
]
export const demoItems = [
  ...boxes.map(item => ({ ...item, type: 'box', layer: 'detect', source: 'demo' })),
  ...people.map((points, index) => ({ id: 'pose-' + boxes[index].trackId, label: 'person', type: 'pose', layer: 'pose', source: 'demo', trackId: boxes[index].trackId, points: coords(points) })),
  { id: 'region-a', type:'polygon', layer:'regions', source:'demo', label:'ROI A', color:'#ffbc57', opacity:.065, dashed:true, points:coords([[624,616],[699,589],[1020,813],[905,890]]) },
]
const clock = time => '2026-12-07T' + time + 'Z'
export const demoEvents = [
  ['12:42:18.619','warn','pose','POSE_POINT_OCCLUDED','Track 26 · правый глаз перекрыт','det-026','Точка исключена из видимого скелета. В файле сохранён индекс сустава и статус видимости 0.'],
  ['12:42:18.607','success','tracking','TRACK_MATCHED','Привязаны 5 объектов к трекам','det-017','В демонстрационном пакете присутствуют треки 17, 26, 41, 42 и 43.'],
  ['12:42:18.591','info','inference','FRAME_RESULTS_READY','5 рамок · 2 скелета из 17 точек','det-017','Результаты подготовлены для демонстрационного кадра и загружены из встроенного набора.'],
  ['12:42:18.540','info','source','FRAME_DECODED','Кадр CAM-04 декодирован',null,'Размер тестового кадра 1672 × 941 px.'],
  ['12:42:18.502','info','workspace','REPLAY_OPENED','Открыт демонстрационный кадр CAM-04',null,'Источник — синтетическое изображение упаковочной линии.'],
].map(([time,level,source,code,message,target,detail], index) => ({id:'sample-' + index,time:clock(time),level,source,code,message,target,detail,frame:'001284',origin:'demo'}))

export const variants = {
  control: { title: 'Control', tab: 'detections' },
  panorama: { title: 'Panorama', tab: 'camera' },
  precision: { title: 'Precision', tab: 'layers', mode: 'annotate' },
  review: { title: 'Review', tab: 'events', event: 'sample-0' },
  trace: { title: 'Trace', tab: 'events', event: 'sample-1' },
}

export const toolsMeta = [
  ['select','cursor','Выделить','V'], ['pan','pan','Переместить кадр','H'],
  ['box','fit','Рамка','B'], ['keypoint','dot','Ключевая точка','K'],
  ['pose','pose','Шаблон COCO-17','P'], ['link','link','Связь точек','C'],
  ['line','line','Линия','L'], ['vector','arrow','Вектор','A'],
  ['polygon','polygon','Зона','G'], ['heat','heat','Точка тепловой карты','T'], ['marker','pin','Маркер','M'],
]
export const jointNames = ['Нос','Левый глаз','Правый глаз','Левое ухо','Правое ухо','Левое плечо','Правое плечо','Левый локоть','Правый локоть','Левое запястье','Правое запястье','Левое бедро','Правое бедро','Левое колено','Правое колено','Левая лодыжка','Правая лодыжка']
export const itemLayers = {box:'detect',keypoint:'pose',pose:'pose',link:'pose',line:'vectors',vector:'vectors',polygon:'regions',heat:'heat',marker:'labels'}
