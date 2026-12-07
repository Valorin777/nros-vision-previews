const CAMERA_PERMISSION_TIMEOUT = 30_000;
const CAMERA_FRAME_TIMEOUT = 12_000;

function stopStream(stream) {
  stream.getTracks().forEach(track => track.stop());
}

function cameraError(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new Error('Браузер заблокировал доступ к камере. Разрешите его в настройках сайта и подключитесь снова.');
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return new Error('Камера не найдена. Подключите устройство и повторите подключение.');
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return new Error('Камера занята или недоступна. Закройте другие приложения, которые её используют, и повторите подключение.');
    default:
      return new Error('Браузер не смог открыть камеру. Проверьте устройство и разрешения.');
  }
}

function requestStream(devices) {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timeout = setTimeout(() => {
      expired = true;
      reject(new Error('Истекло время ожидания разрешения на камеру. Повторите подключение.'));
    }, CAMERA_PERMISSION_TIMEOUT);

    Promise.resolve().then(() => devices.getUserMedia({
      audio: false,
      video: {width: {ideal: 1280}, height: {ideal: 720}},
    })).then(stream => {
      clearTimeout(timeout);
      if (expired) stopStream(stream);
      else resolve(stream);
    }, error => {
      clearTimeout(timeout);
      reject(cameraError(error));
    });
  });
}

function startCamera(video, stream, track) {
  return new Promise((resolve, reject) => {
    const listeners = new AbortController();
    const options = {signal: listeners.signal};
    let playing = false;
    const finish = error => {
      clearTimeout(timeout);
      listeners.abort();
      if (error) reject(error);
      else resolve();
    };
    const timeout = setTimeout(() => {
      finish(new Error('Камера не передала первый кадр. Проверьте подключение и повторите попытку.'));
    }, CAMERA_FRAME_TIMEOUT);
    const ready = () => {
      if (track.readyState === 'ended') {
        finish(new Error('Камера отключилась до получения первого кадра.'));
      } else if (playing && video.readyState >= 2 && video.videoWidth && video.videoHeight) {
        finish();
      }
    };
    track.addEventListener('ended', ready, options);
    video.addEventListener('loadeddata', ready, options);
    video.addEventListener('resize', ready, options);
    video.addEventListener('error', () => finish(new Error('Браузер не смог воспроизвести поток камеры.')), options);
    video.srcObject = stream;
    video.play().then(() => {
      playing = true;
      ready();
    }, () => finish(new Error('Браузер остановил воспроизведение камеры. Повторите подключение.')));
  });
}

export async function openLocalCamera() {
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia) {
    throw new Error('Камера доступна в браузере с поддержкой видеозахвата по защищённому соединению.');
  }

  const stream = await requestStream(devices);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    video.pause();
    video.srcObject = null;
    stopStream(stream);
  }

  try {
    const [track] = stream.getVideoTracks();
    if (!track || track.readyState === 'ended') throw new Error('Камера не передала видеопоток.');
    await startCamera(video, stream, track);
    const fps = track.getSettings?.().frameRate;
    return {
      drawable: video,
      info: {
        kind: 'camera',
        id: 'LOCAL-CAM',
        name: 'Камера устройства',
        file: 'Камера устройства',
        width: video.videoWidth,
        height: video.videoHeight,
        fps: Number.isFinite(fps) && fps > 0 ? fps : null,
        mime: 'MediaStream',
      },
      stream,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
