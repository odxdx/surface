/**
 * Scout has no voice: each line plays a few soft sonar pings made on the spot with Web Audio
 * (no audio files). Silent until the visitor has clicked, tapped or pressed a key, and when muted.
 */
const MUTE_KEY = 'surface-guide-muted'

let unlocked = false
const UNLOCK = ['pointerdown', 'keydown', 'touchstart'] as const
const unlock = () => {
  unlocked = true
  for (const e of UNLOCK) window.removeEventListener(e, unlock, true)
}
for (const e of UNLOCK) window.addEventListener(e, unlock, { capture: true, passive: true })

export const isMuted = () => localStorage.getItem(MUTE_KEY) === '1'
export function setMuted(m: boolean) {
  if (m) localStorage.setItem(MUTE_KEY, '1')
  else localStorage.removeItem(MUTE_KEY)
}

let ctx: AudioContext | null = null
export function ping(text: string) {
  if (!unlocked || isMuted()) return
  try {
    ctx ??= new AudioContext()
  } catch {
    return
  }
  void ctx.resume()
  const n = Math.min(4, Math.max(2, Math.ceil(text.split(/\s+/).length / 4)))
  let t = ctx.currentTime + 0.02
  for (let i = 0; i < n; i++) {
    // a sonar ping: a pure tone with a soft echo a moment later
    const f = 880 + Math.random() * 300 + (i === n - 1 ? 220 : 0)
    for (const [delay, level] of [
      [0, 0.06],
      [0.09, 0.02],
    ]) {
      const osc = ctx.createOscillator()
      const env = ctx.createGain()
      const s = t + delay
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, s)
      osc.frequency.exponentialRampToValueAtTime(f * 0.97, s + 0.25)
      env.gain.setValueAtTime(0.0001, s)
      env.gain.exponentialRampToValueAtTime(level, s + 0.008)
      env.gain.exponentialRampToValueAtTime(0.0001, s + 0.28)
      osc.connect(env).connect(ctx.destination)
      osc.start(s)
      osc.stop(s + 0.3)
    }
    t += 0.18 + Math.random() * 0.06
  }
}
