import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2, VolumeX } from 'lucide-react'
import type { Band } from './data'
import { useCover } from './Correspondence'
import { live } from './mode'
export function Photo({ id }: { id: number }) {
  const cover = useCover(id)
  const [broken, failed] = useState('')
  if (live && cover && broken !== cover)
    return (
      <img
        className="photo bandPhoto"
        src={cover}
        alt=""
        loading="lazy"
        onError={() => failed(cover)}
      />
    )
  if (live)
    return (
      <span
        className="photo livePhoto"
        style={{
          filter: 'hue-rotate(' + ((id * 137 + 14) % 360) + 'deg)',
          backgroundPosition:
            ((id * 71) % 100) + '% ' + ((id * 31) % 100) + '%',
          backgroundSize: 'auto, 175% 160%',
        }}
      />
    )
  return (
    <span
      aria-hidden
      className={id === 8 ? 'photo sunset' : 'photo'}
      style={{
        backgroundPosition:
          (id % 3) * 50 + '% ' + Math.floor(id / 3) * 50 + '%',
      }}
    />
  )
}
const clock = (s: number) =>
  Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const length = (id: number) => (64 * 60) / (120 - id * 4)
// A small, offline instrumental sketch for each fictional artist.
function render(ctx: AudioContext, id: number) {
  const rate = 24000,
    beat = length(id) / 64,
    sound = ctx.createBuffer(1, Math.floor(length(id) * rate), rate)
  const out = sound.getChannelData(0),
    tau = Math.PI * 2
  const progression = [
    [0, -4, 3, -2],
    [0, 3, -4, -4],
    [-4, -2, 0, 3],
  ][id % 3]
  const notes = [0, 7, 12, 15, 12, 7, 10, 7]
  for (let j = 0; j < 128; j++) {
    const start = Math.floor((j * beat * rate) / 2),
      root = 55 * 2 ** ((progression[(j >> 3) % 4] + (id % 5)) / 12)
    const pitch = root * 4 * 2 ** (notes[(j + id + (j > 63 ? 2 : 0)) % 8] / 12)
    let prev = 0
    for (let i = 0; i < rate * beat * 2 && start + i < out.length; i++) {
      const t = i / rate,
        noise = Math.random() * 2 - 1,
        ph = tau * t * root,
        a = tau * t * pitch
      let x = (noise - prev) * 0.048 * Math.exp(-t * (j % 2 ? 25 : 60))
      prev = noise
      if (j % 4 === 0 || j % 8 === 5)
        x +=
          0.49 *
          Math.sin(290 * t + 24 * (1 - Math.exp(-45 * t))) *
          Math.exp(-10 * t)
      if (j % 4 === 2)
        x += (0.19 * noise + 0.15 * Math.sin(t * 1120)) * Math.exp(-15 * t)
      x +=
        0.24 *
        Math.tanh(1.7 * Math.sin(ph) + 0.6 * Math.sin(2 * ph)) *
        Math.exp(-6 * t)
      if (j % 8 === 0)
        x +=
          0.065 *
          (Math.sin(ph * 4) + Math.sin(ph * 6.01) + Math.sin(ph * 8.02)) *
          Math.sin((Math.PI * t) / (2 * beat))
      if (j % 4 !== 1)
        x +=
          0.105 *
          (Math.sin(a) + 0.4 * Math.sin(a * 2.005) + 0.23 * Math.sin(a * 3)) *
          Math.exp(-4 * t)
      out[start + i] += x * Math.min(1, i / 70)
    }
  }
  const delay = Math.floor(rate * beat * 0.75)
  for (let i = delay; i < out.length; i++)
    out[i] =
      (out[i] + out[i - delay] * 0.25) * Math.min(1, (out.length - i) / rate)
  return sound
}
export function Player({ band: b }: { band: Band }) {
  const ref = useRef<{
    ctx: AudioContext
    sound: AudioBuffer
    source?: AudioBufferSourceNode
    origin: number
    gain: GainNode
  } | null>(null)
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [mute, setMute] = useState(false)
  const duration = length(b.id)
  function start(at: number) {
    window.dispatchEvent(new Event('bucko-audio-start'))
    if (!ref.current) {
      const ctx = new AudioContext(),
        gain = ctx.createGain()
      gain.connect(ctx.destination)
      ref.current = { ctx, sound: render(ctx, b.id), gain, origin: 0 }
    }
    const p = ref.current
    p.ctx.resume()
    p.gain.gain.value = mute ? 0 : 0.65
    p.source?.stop()
    p.source = p.ctx.createBufferSource()
    p.source.buffer = p.sound
    p.source.connect(p.gain)
    p.origin = p.ctx.currentTime - at
    p.source.start(0, at)
    setPlaying(true)
  }
  useEffect(() => {
    const stop = () => {
      ref.current?.source?.stop()
      setPlaying(false)
    }
    window.addEventListener('bucko-audio-start', stop)
    return () => {
      window.removeEventListener('bucko-audio-start', stop)
      ref.current?.ctx.close()
    }
  }, [])
  useEffect(() => {
    if (!playing) return
    const timer = setInterval(() => {
      const p = ref.current!
      const t = p.ctx.currentTime - p.origin
      if (t >= duration) {
        setTime(0)
        setPlaying(false)
      } else setTime(t)
    }, 50)
    return () => clearInterval(timer)
  }, [playing, duration])
  return (
    <div className="player">
      <div className="cover">
        <Photo id={b.id === 0 ? 8 : b.id} />
      </div>
      <div className="track">
        <div className="flex">
          <strong>{b.song}</strong>
          <span className="subtle"> {b.name}</span>
          <button
            className="sound"
            aria-label={mute ? 'Ton einschalten' : 'Stummschalten'}
            onClick={() => {
              if (ref.current) ref.current.gain.gain.value = mute ? 0.65 : 0
              setMute(!mute)
            }}
          >
            {mute ? <VolumeX /> : <Volume2 />}
          </button>
        </div>
        <div className="flex controls">
          <button
            className="play"
            aria-label={playing ? 'Pause' : 'Hörprobe abspielen'}
            onClick={() => {
              if (playing) {
                ref.current?.source?.stop()
                setPlaying(false)
              } else start(time)
            }}
          >
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <div className="wave">
            {Array.from({ length: 104 }, (_, i) => (
              <i
                key={i}
                style={{
                  height:
                    12 +
                    Math.abs(
                      Math.sin(i * 12.11 + b.id) * Math.cos(i * 0.077) * 38,
                    ) +
                    Math.abs(Math.sin(i * 0.22) * Math.cos(i * 2.11)) * 48 +
                    '%',
                  background:
                    i <= (time / duration) * 104 ? 'var(--accent)' : undefined,
                }}
              />
            ))}
            <input
              type="range"
              min="0"
              max={duration - 0.01}
              step=".01"
              value={time}
              aria-label="Wiedergabeposition"
              onChange={(e) => {
                setTime(+e.target.value)
                if (playing) start(+e.target.value)
              }}
            />
          </div>
          <small>
            {clock(time)} / {clock(duration)}
          </small>
        </div>
      </div>
    </div>
  )
}
