import { demoEvents, demoFrame } from './data.js'

export const captureEpoch = Date.parse(demoEvents.find(event => event.code === 'FRAME_DECODED').time)
export function frameNumber(seconds, fps, duration = Infinity) {
  const offset = Math.min(Math.floor(seconds * fps + .00001),Math.round(duration * fps) - 1)
  return String(demoFrame.frame + Math.max(0,offset)).padStart(6,'0')
}
const markers = [
  {at:2.5,level:'info',source:'tracking',code:'REPLAY_TRACK_VISIBLE',message:'Трек #41 проходит по ленте',target:'det-041',detail:'Контрольная точка размеченной демозаписи. Рамка привязана к положению коробки в этом кадре.'},
  {at:5.5,level:'success',source:'source',code:'REPLAY_CHECKPOINT',message:'Контрольный кадр упаковочной линии',target:'det-017',detail:'Контрольная точка архива CAM-04. Выберите событие, чтобы остановить запись на этом кадре.'},
]
export function monitorEvents(fps) {
  const cues = markers.map((event,index) => ({
    ...event,id:'replay-marker-' + index,origin:'demo',mediaId:demoFrame.id,
    time:new Date(captureEpoch + event.at * 1000).toISOString(),
    frame:frameNumber(event.at,fps),
  }))
  return [...cues.reverse(),...demoEvents.map(event => ({...event,at:event.code === 'POSE_POINT_OCCLUDED' ? .08 : 0}))]
}
