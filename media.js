import {assetURL, demoFrame} from './data.js';

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const EXTENSIONS = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['webp', 'image/webp'],
  ['mp4', 'video/mp4'], ['m4v', 'video/mp4'], ['mov', 'video/quicktime'], ['webm', 'video/webm'],
  ['ogv', 'video/ogg'], ['ogg', 'video/ogg'], ['mkv', 'video/x-matroska'], ['avi', 'video/x-msvideo'],
]);
const MAX_IMAGE_BYTES = 80 * 1024 * 1024;
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const MAX_FRAME_SIDE = 16_384;
const MAX_FRAME_PIXELS = 64_000_000;
const CHUNK_BYTES = 16 * 1024 * 1024;
const DB_NAME = 'nros-vision-local-media';
const STORE_NAME = 'workspaces';
const pendingWrites = new Map();
let blobsSupported = true;

function mimeFor(file) {
  const type = file.type.split(';', 1)[0].toLowerCase();
  if (type && type !== 'application/octet-stream') return type === 'image/jpg' ? 'image/jpeg' : type;
  const extension = file.name?.split('.').at(-1)?.toLowerCase();
  return EXTENSIONS.get(extension);
}

function mediaId(name, file) {
  let hash = 2166136261;
  for (const char of [name, file.size, file.lastModified ?? 0].join('\0')) {
    hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  }
  return 'LOCAL-' + (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function checkFrame(width, height) {
  if (!width || !height) throw new Error('В файле нет доступного кадра.');
  if (width > MAX_FRAME_SIDE || height > MAX_FRAME_SIDE || width * height > MAX_FRAME_PIXELS) {
    throw new Error('Размер кадра превышает предел браузерного просмотра: 16 384 px на сторону и 64 Мп.');
  }
}

async function checkImageHeader(file, mime) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const startsWith = (signature, offset = 0) => signature.every((value, index) => bytes[offset + index] === value);
  const match = {
    'image/png': () => startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    'image/jpeg': () => startsWith([0xff, 0xd8, 0xff]),
    'image/webp': () => startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8),
  };
  if (!match[mime]()) throw new Error('Содержимое файла не соответствует формату изображения.');
}

function waitForFrame(element, url, kind) {
  const video = kind === 'video';
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const options = {signal: listeners.signal};
    const timeout = setTimeout(() => fail(new Error('Браузер не открыл кадр за 30 секунд.')), 30_000);
    function finish() {
      clearTimeout(timeout);
      listeners.abort();
    }
    function fail(error) {
      finish();
      reject(error);
    }
    element.addEventListener(video ? 'loadeddata' : 'load', () => {
      finish();
      resolve();
    }, options);
    element.addEventListener('error', () => {
      fail(new Error(video ? 'Браузер не поддерживает кодек этого видео или файл повреждён.' : 'Браузер не смог открыть изображение. Проверьте файл.'));
    }, options);
    element.src = url;
  });
}

export async function openMedia(file) {
  if (!(file instanceof Blob) || !file.size) throw new Error('Файл пуст или недоступен.');
  const mime = mimeFor(file);
  const video = mime?.startsWith('video/');
  if (!video && !IMAGE_TYPES.has(mime)) throw new Error('Выберите PNG, JPG, WebP или видео, поддерживаемое браузером.');
  if (file.size > (video ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) {
    throw new Error(video ? 'Максимальный размер локального видео — 1 ГиБ.' : 'Максимальный размер изображения — 80 МиБ.');
  }
  if (!video) await checkImageHeader(file, mime);

  const kind = video ? 'video' : 'image';
  const drawable = video ? document.createElement('video') : new Image();
  if (video) {
    drawable.playsInline = true;
    drawable.preload = 'auto';
  } else {
    drawable.decoding = 'async';
  }
  const url = URL.createObjectURL(file.type === mime ? file : file.slice(0, file.size, mime));
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (video) drawable.pause();
    drawable.removeAttribute('src');
    if (video) drawable.load();
    URL.revokeObjectURL(url);
  }
  try {
    await waitForFrame(drawable, url, kind);
    const width = video ? drawable.videoWidth : drawable.naturalWidth;
    const height = video ? drawable.videoHeight : drawable.naturalHeight;
    checkFrame(width, height);
    const name = file.name || 'Кадр из буфера обмена';
    const info = {kind, id: mediaId(name, file), name, file: name, width, height, mime, size: file.size};
    if (video && Number.isFinite(drawable.duration)) info.duration = drawable.duration;
    return {drawable, info, dispose, blob: file};
  } catch (error) {
    dispose();
    throw error;
  }
}

export async function openDemo() {
  const drawable = new Image();
  drawable.crossOrigin = 'anonymous';
  drawable.decoding = 'async';
  try {
    await waitForFrame(drawable, assetURL(demoFrame.file), 'image');
    const width = drawable.naturalWidth;
    const height = drawable.naturalHeight;
    checkFrame(width, height);
    return {
      drawable,
      info: {...demoFrame, width, height, mime: 'image/jpeg'},
      dispose: () => drawable.removeAttribute('src'),
    };
  } catch (error) {
    drawable.removeAttribute('src');
    throw error;
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('Локальное хранилище браузера недоступно.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, 1);
    request.addEventListener('upgradeneeded', () => request.result.createObjectStore(STORE_NAME));
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(new Error('Браузер не открыл локальное хранилище.')));
  });
}

async function accessStore(mode, operation) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      let result;
      let requestError;
      transaction.addEventListener('error', event => { requestError = event.target.error; });
      transaction.addEventListener('complete', () => resolve(result));
      transaction.addEventListener('abort', () => {
        const cause = requestError ?? transaction.error;
        const reason = cause?.name === 'QuotaExceededError'
          ? 'В браузере не хватает места, чтобы сохранить этот файл.'
          : 'Браузер не завершил операцию с локальным файлом.';
        reject(new Error(reason, {cause}));
      });
      operation(transaction.objectStore(STORE_NAME), value => { result = value; });
    });
  } finally {
    db.close();
  }
}

function chunkRange(workspace, token, length) {
  return IDBKeyRange.bound([workspace, token, 0], [workspace, token, Math.max(0, length - 1)]);
}

function replaceRecord(workspace, value) {
  return accessStore('readwrite', store => {
    const previous = store.get(workspace);
    previous.addEventListener('success', () => {
      const {token, chunks} = previous.result ?? {};
      const request = value ? store.put(value, workspace) : store.delete(workspace);
      if (token) request.addEventListener('success', () => store.delete(chunkRange(workspace, token, chunks)));
    });
  });
}

async function saveChunks(blob, workspace, metadata) {
  // Some WebKit storage modes reject Blobs. Publish the record only after its
  // binary chunks are written, and leave the previous file available on error.
  const token = crypto.randomUUID();
  const chunks = Math.ceil(blob.size / CHUNK_BYTES);
  try {
    for (let index = 0; index < chunks; index += 1) {
      const start = index * CHUNK_BYTES;
      const bytes = await blob.slice(start, start + CHUNK_BYTES).arrayBuffer();
      await accessStore('readwrite', store => store.put(bytes, [workspace, token, index]));
    }
    await replaceRecord(workspace, {...metadata, token, chunks});
  } catch (error) {
    await accessStore('readwrite', store => store.delete(chunkRange(workspace, token, chunks))).catch(() => {});
    throw error;
  }
}

async function writeLocalMedia(blob, workspace) {
  if (blob === null) {
    await replaceRecord(workspace, null);
    return;
  }
  if (!(blob instanceof Blob) || !blob.size) throw new Error('Локальный файл недоступен для сохранения.');
  const type = mimeFor(blob) ?? blob.type;
  const name = blob.name || 'Кадр из буфера обмена';
  const metadata = {name, type, lastModified: blob.lastModified ?? 0};
  if (blobsSupported) {
    try {
      await replaceRecord(workspace, {...metadata, blob});
      return;
    } catch (error) {
      if (error.cause?.name !== 'UnknownError' && error.cause?.name !== 'DataCloneError') throw error;
      blobsSupported = false;
    }
  }
  await saveChunks(blob, workspace, metadata);
}

export function saveLocalMedia(blob, workspace = 'default') {
  const previous = pendingWrites.get(workspace);
  const write = () => writeLocalMedia(blob, workspace);
  const next = previous ? previous.then(write, write) : write();
  pendingWrites.set(workspace, next);
  const clear = () => { if (pendingWrites.get(workspace) === next) pendingWrites.delete(workspace); };
  next.then(clear, clear);
  return next;
}

export async function restoreLocalMedia(workspace = 'default') {
  await pendingWrites.get(workspace)?.catch(() => {});
  const restored = await accessStore('readonly', (store, finish) => {
    const header = store.get(workspace);
    header.addEventListener('success', () => {
      const record = header.result;
      if (record?.blob instanceof Blob) {
        finish({record, parts: [record.blob]});
      } else if (record?.token) {
        const parts = store.getAll(chunkRange(workspace, record.token, record.chunks));
        parts.addEventListener('success', () => {
          if (parts.result.length === record.chunks) finish({record, parts: parts.result});
        });
      }
    });
  });
  if (!restored) return null;
  const {record, parts} = restored;
  return new File(parts, record.name, {type: record.type, lastModified: record.lastModified});
}

export async function openDemoReplay(replay) {
  const sources = [
    {file: replay.file, mime:'video/webm', codec:'video/webm; codecs="vp9"'},
    ...(replay.fallbackFile ? [{file: replay.fallbackFile, mime:'video/mp4', codec:'video/mp4; codecs="avc1.42E01E"'}] : []),
  ];
  for (const {file, mime, codec} of sources) {
    const video = document.createElement('video');
    if (!video.canPlayType(codec)) continue;
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.crossOrigin = 'anonymous';
    function dispose() {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    try {
      await waitForFrame(video, assetURL(file), 'video');
      checkFrame(video.videoWidth, video.videoHeight);
      const info = {...demoFrame, replay:true, file, mime, width:video.videoWidth, height:video.videoHeight, duration:video.duration, fps:replay.fps};
      return {drawable:video, info, dispose};
    } catch {
      dispose();
    }
  }
  throw new Error('Видеозапись недоступна в этом браузере');
}
