import { icon } from './icons.js'
import { toolsMeta, variants } from './data.js'

export const iconButton = (action, symbol, label, extra = '') =>
  '<button class="icon-button" type="button" data-action="' + action + '" title="' + label + '" aria-label="' + label + '" ' + extra + '>' + icon(symbol) + '</button>'
export const button = (action, symbol, label, extra = '') =>
  '<button class="button" type="button" data-action="' + action + '" ' + extra + '>' + icon(symbol) + '<span>' + label + '</span></button>'
export const tabs = { camera:'Камера', models:'Модель', detections:'Объекты', events:'События', layers:'Слои' }
const navigation = [
  ['overview','overview','Обзор'], ['monitor','video','Мониторинг'], ['cameras','camera','Камеры'],
  ['recordings','record','Записи'], ['analytics','chart','Аналитика'], ['models','model','Модели'],
  ['events','journal','Журнал событий'],
]
const mark = '<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>'

export function mountShell(name) {
  const title = variants[name].title
  const control = name === 'control'
  const brand = control
    ? '<a class="brand brand-industrial" href="../" aria-label="NROS Industrial, рабочие области"><span class="brand-industrial-art"><img src="../assets/nros-industrial.jpg" alt="NROS Industrial"></span></a>'
    : '<a class="brand" href="../" aria-label="NROS Vision, выбрать вариант">' + mark + '<span><b>NROS</b> Vision</span></a>'
  const slider = '<input type="range" min="0" max="1" step=".001" value="0" id="seek" aria-label="Позиция видео">'
  document.title = (control ? 'NROS Industrial' : 'NROS Vision') + ' / ' + title
  document.body.innerHTML = `
    <a class="skip-link" href="#viewport">Перейти к кадру</a>
    <div id="workspace" class="app">
      <header class="topbar">
        ${brand}
        <span class="workspace-name" title="Вариант интерфейса">${title}</span>
        <label class="top-source">${icon('camera')}<select id="source-picker" aria-label="Источник кадра"><option value="demo">CAM-04 / Линия упаковки</option><option value="open">Открыть файл…</option><option value="empty">Очистить кадр</option></select></label>
        ${control ? '<div class="feed-state" data-state="loading" role="status"><i class="signal-dot"></i><span id="feed-state">Открываем запись</span></div>' : ''}
        <span class="top-spacer"></span>
        <div class="mode-switch" role="group" aria-label="Режим работы">
          ${button('monitor','video','Мониторинг','aria-pressed="true" aria-label="Мониторинг" title="Мониторинг"')}
          ${button('annotate','edit','Разметка','aria-pressed="false" aria-label="Разметка" title="Разметка"')}
        </div>
        <div class="top-actions">
          ${iconButton('settings','settings','Настройки')}
          ${iconButton('full','full','Полноэкранный режим')}
        </div>
      </header>
      <main class="workspace">
        <nav class="rail" aria-label="Рабочее пространство">
          <div class="rail-main">${navigation.map(([action,symbol,label]) => '<button class="rail-button" data-action="nav-' + action + '" type="button" title="' + label + '" aria-label="' + label + '">' + icon(symbol) + '<span>' + label + '</span></button>').join('')}</div>
          <div class="rail-foot">${iconButton('settings','settings','Настройки')}${iconButton('rail','expand','Раскрыть навигацию','aria-expanded="false"')}</div>
        </nav>
        <section class="stage" aria-labelledby="camera-title">
          <header class="stage-head">
            <div class="stage-identity"><div class="stage-kicker"><span class="source-code mono">CAM-04</span><span id="source-kind" class="tag">Демо-кадр</span></div>
              <h1 class="stage-title" id="camera-title">Упаковочная линия</h1>
              <p class="stage-subtitle"><span id="stage-subtitle">Архив инспекции / 7 декабря 2026</span></p>
            </div>
            <div class="stage-actions">
              ${control ? button('sources','camera','Источники','aria-haspopup="dialog"').replace('class="button"','class="button monitor-source-action"') : button('load','upload','Открыть файл')}
              ${button('export','download','Экспорт','aria-haspopup="dialog"')}
              ${iconButton('clean','clean','Чистый просмотр','aria-pressed="false"')}
              ${iconButton('inspector','panel','Инспектор','aria-expanded="true" aria-controls="inspector"')}
            </div>
          </header>
          <div class="metrics" aria-label="Сведения о кадре">
            <div class="metric"><span>Разрешение</span><b class="mono" id="metric-resolution">1672 × 941</b></div>
            ${control ? '<div class="metric"><span>Частота кадров</span><b class="mono" id="metric-fps">—</b></div>' : ''}
            <div class="metric"><span>Объекты</span><b class="mono" id="metric-objects">5</b></div>
            <div class="metric"><span>Скелеты</span><b class="mono" id="metric-poses">2</b></div>
            <div class="metric"><span>Задержка модели</span><b class="mono" id="metric-latency">—</b></div>
          </div>
          <div class="viewport-shell">
            <canvas id="viewport" tabindex="0" aria-label="Кадр и аннотации"></canvas>
            <div id="empty-view" class="empty-view" hidden>
              ${icon('upload')}<strong>Откройте кадр</strong><p>Перетащите файл или вставьте изображение из буфера обмена.</p>
              ${button('load','folder','Выбрать файл','data-primary="true"')}
              ${button('demo','camera','Загрузить демо-кадр')}
            </div>
            <div class="viewport-badges">
              <span class="view-label"><i></i><span id="view-label">АРХИВ CAM-04</span></span>
              <span id="view-frame" class="view-frame mono">FRAME 001284</span>
            </div>
            ${control ? '<time class="monitor-date mono" id="monitor-date" hidden></time>' : ''}
            <div class="viewport-coordinates mono" id="coordinates">X — &nbsp; Y —</div>
            <div class="viewport-key" id="tool-hint" hidden></div>
            ${iconButton('clean','close','Выйти из чистого просмотра','id="clean-exit"')}
          </div>
          <div class="transport">
            ${control ? `<div class="monitor-timeline" id="monitor-timeline" hidden>
              <div class="monitor-clock mono"><span id="timeline-id">CAM-04</span><span id="timeline-mode">Запись</span></div>
              <div class="timeline-track">${slider}<div class="timeline-markers" id="timeline-markers"></div></div>
              <div class="timeline-ticks mono" id="timeline-ticks"></div>
            </div>` : ''}
            <div id="annotation-tools" class="annotation-tools" role="toolbar" aria-label="Инструменты разметки" hidden>
              ${toolsMeta.map(([tool, symbol, label, key]) => iconButton('tool-' + tool, symbol, label + ' (' + key + ')','aria-pressed="false"')).join('')}
              <span class="divider"></span>${iconButton('undo','undo','Отменить действие')}${iconButton('redo','redo','Повторить действие')}
            </div>
            <div class="transport-main">
              <div id="playback" class="playback" hidden>
                ${iconButton('previous','previous','Назад на 40 мс')}${iconButton('play','play','Воспроизвести')}${iconButton('next','next','Вперёд на 40 мс')}
                ${control ? '' : slider}
              </div>
              <div id="caption" class="frame-caption mono"><span>#001284</span><span>12:42:18.540 UTC</span></div>
              ${control ? `<div class="monitor-tools"><label class="monitor-speed" hidden><select id="monitor-speed" aria-label="Скорость воспроизведения"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label>${iconButton('overlay','layers','Показать или скрыть аннотации','aria-pressed="true"')}</div>` : ''}
              <div class="transport-actions">
                ${iconButton('zoom-out','zoom-out','Уменьшить масштаб')}<output id="zoom-output" class="mono" aria-label="Масштаб">—</output>${iconButton('zoom-in','zoom-in','Увеличить масштаб')}
                ${button('actual','actual','100%')}${button('fit','fit','Вписать')}${iconButton('full','full','Полноэкранный режим')}
              </div>
            </div>
          </div>
        </section>
        <aside class="inspector" id="inspector" aria-label="Инспектор">
          <div class="inspector-resize" id="inspector-resize" role="separator" aria-label="Размер инспектора" aria-orientation="vertical" aria-valuemin="258" aria-valuemax="500" aria-valuenow="320" tabindex="0"></div>
          <header class="inspector-head"><h2>${icon('panel')}Инспектор</h2>${iconButton('inspector','close','Свернуть инспектор','aria-controls="inspector"')}</header>
          <div class="inspector-tabs" role="tablist" aria-label="Инспектор">
          ${Object.entries(tabs).map(([id,label]) => '<button type="button" id="tab-' + id + '" role="tab" data-action="tab-' + id + '" aria-selected="false" aria-controls="inspector-content">' + label + '</button>').join('')}
          </div>
          <div class="inspector-body" id="inspector-content" role="tabpanel"></div>
        </aside>
        <section class="journal" id="journal" aria-labelledby="journal-title">
          <header class="journal-head">
            <h2 id="journal-title">${icon('journal')}<span>Журнал событий</span><span class="journal-count mono" id="journal-count">5</span></h2>
            <div class="journal-controls">
              <label class="search-field">${icon('search')}<input id="journal-search" type="search" placeholder="Поиск по журналу" aria-label="Поиск по журналу"></label>
              ${control ? '<button class="button monitor-follow" data-action="follow" type="button" aria-pressed="true" title="Оставаться на последних записях">Следить</button>' : ''}
              <select id="journal-level" aria-label="Уровень события"><option value="all">Все уровни</option><option value="info">INFO</option><option value="success">OK</option><option value="warn">WARN</option><option value="error">ERROR</option></select>
              ${iconButton('save-log','download','Выгрузить журнал JSON')}${iconButton('journal','collapse','Свернуть журнал','aria-expanded="true" aria-controls="journal-body"')}
            </div>
          </header>
          <div class="journal-body" id="journal-body" tabindex="0">
            <table class="event-table" role="table">
              <thead role="rowgroup"><tr role="row"><th role="columnheader">Время UTC</th><th role="columnheader">Уровень</th><th role="columnheader">Модуль</th><th role="columnheader">Событие</th><th role="columnheader">Кадр</th></tr></thead>
              <tbody id="events" role="rowgroup"></tbody>
            </table>
            <p class="panel-empty" id="no-events" hidden>События по этому фильтру не найдены.</p>
          </div>
          <footer class="journal-foot"><span>Единая шкала UTC</span><span id="journal-foot-count" class="mono">5 событий</span></footer>
        </section>
      </main>
      <footer class="statusbar"><span class="status-local"><i></i><span id="session-tag">Локальное демо</span></span><span class="status-item">Данные обрабатываются в браузере</span><span class="status-item" id="status-action" role="status" aria-live="polite"></span><span id="save-state" class="save-state"></span><span class="status-version mono">${control ? 'NROS INDUSTRIAL / CONTROL' : 'NROS VISION / PREVIEW'}</span></footer>
    </div>
    <input type="file" id="media-file" accept="image/png,image/jpeg,image/webp,video/*" hidden>
    <input type="file" id="json-file" accept=".json,application/json" hidden>
    <dialog id="modal" aria-labelledby="modal-heading"></dialog>
  `
}
