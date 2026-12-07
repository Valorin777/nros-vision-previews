export const sampleReplay = Object.freeze({
  file: 'line-04-replay.webm',
  fallbackFile: 'line-04-replay.mp4',
  fps: 24,
  duration: 8,
  width: 1672,
  height: 942,
})

// These are the motion parameters used to animate cartons in the sample clip.
const cartonMotion = new Map([
  ['det-041', [66, 27, .034]],
  ['det-042', [46, 17, .032]],
  ['det-043', [37, 13, .030]],
])

export function replayItems(items, mediaTime) {
  const last = sampleReplay.fps * sampleReplay.duration - 1
  const frame = Math.min(last, Math.max(0, Math.round(mediaTime * sampleReplay.fps) || 0))
  const t = frame / last
  const travel = (t < .12 ? t * t / .24 : t - .06) / .94
  return items.map(item => {
    const motion = item.source === 'demo' && item.type === 'box' && cartonMotion.get(item.id)
    if (!motion) return item
    const [dx, dy, enlargement] = motion
    const growth = enlargement * travel
    return {
      ...item,
      x: item.x + dx * travel - item.w * growth / 2,
      y: item.y + dy * travel - item.h * growth,
      w: item.w * (1 + growth),
      h: item.h * (1 + growth),
    }
  })
}
