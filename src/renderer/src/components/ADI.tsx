import { useEffect, useRef } from 'react'
import type { ImuFrame } from '../../../shared/types'
import styles from './ADI.module.css'

interface Props { imu: ImuFrame | null }

const W = 260
const H = 260
const CX = W / 2
const CY = H / 2

export default function ADI({ imu }: Props): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frameRef  = useRef(imu)
  const rafRef    = useRef<number>(0)

  useEffect(() => { frameRef.current = imu }, [imu])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!

    function draw(): void {
      const f = frameRef.current
      const roll  = f ? f.roll  * (Math.PI / 180) : 0
      const pitch = f ? f.pitch : 0

      ctx.clearRect(0, 0, W, H)

      // Clip to circle
      ctx.save()
      ctx.beginPath()
      ctx.arc(CX, CY, CX - 2, 0, Math.PI * 2)
      ctx.clip()

      // Rotate canvas around centre by roll
      ctx.save()
      ctx.translate(CX, CY)
      ctx.rotate(roll)

      // Pitch offset: 2px per degree
      const pitchOffset = pitch * 2

      // Sky
      ctx.fillStyle = '#1a3a6b'
      ctx.fillRect(-W, -H + pitchOffset, W * 2, H)

      // Ground
      ctx.fillStyle = '#5a3a1a'
      ctx.fillRect(-W, pitchOffset, W * 2, H)

      // Horizon line
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(-W, pitchOffset)
      ctx.lineTo(W, pitchOffset)
      ctx.stroke()

      // Pitch ladder — every 10°
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'
      ctx.fillStyle = 'rgba(255,255,255,0.7)'
      ctx.lineWidth = 1
      ctx.font = '10px monospace'
      ctx.textAlign = 'right'
      for (let deg = -40; deg <= 40; deg += 10) {
        if (deg === 0) continue
        const y = pitchOffset - deg * 2
        const w = deg % 20 === 0 ? 40 : 24
        ctx.beginPath()
        ctx.moveTo(-w, y)
        ctx.lineTo(w, y)
        ctx.stroke()
        if (deg % 20 === 0) {
          ctx.fillText(String(Math.abs(deg)), -w - 4, y + 4)
        }
      }

      ctx.restore() // undo rotate

      // Fixed reticle (yellow, not rotated)
      ctx.strokeStyle = '#fbbf24'
      ctx.lineWidth = 2
      // Left arm
      ctx.beginPath(); ctx.moveTo(CX - 60, CY); ctx.lineTo(CX - 20, CY); ctx.stroke()
      // Right arm
      ctx.beginPath(); ctx.moveTo(CX + 20, CY); ctx.lineTo(CX + 60, CY); ctx.stroke()
      // Centre dot
      ctx.beginPath(); ctx.arc(CX, CY, 3, 0, Math.PI * 2)
      ctx.fillStyle = '#fbbf24'; ctx.fill()
      // Centre gap line
      ctx.beginPath(); ctx.moveTo(CX - 10, CY + 8); ctx.lineTo(CX + 10, CY + 8); ctx.stroke()

      // Roll indicator arc
      ctx.strokeStyle = '#fbbf24'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(CX, CY, CX - 12, -Math.PI * 0.75, -Math.PI * 0.25)
      ctx.stroke()

      // Roll pointer (rotates with roll)
      ctx.save()
      ctx.translate(CX, CY)
      ctx.rotate(roll)
      ctx.beginPath()
      ctx.moveTo(0, -(CX - 12))
      ctx.lineTo(-5, -(CX - 22))
      ctx.lineTo( 5, -(CX - 22))
      ctx.closePath()
      ctx.fillStyle = '#fbbf24'
      ctx.fill()
      ctx.restore()

      // Border
      ctx.strokeStyle = 'rgba(255,255,255,0.15)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(CX, CY, CX - 2, 0, Math.PI * 2)
      ctx.stroke()

      ctx.restore() // undo clip

      rafRef.current = requestAnimationFrame(draw)
    }

    rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [])

  const roll  = imu ? imu.roll.toFixed(1)  : '--'
  const pitch = imu ? imu.pitch.toFixed(1) : '--'
  const yaw   = imu ? imu.yaw.toFixed(1)   : '--'

  return (
    <div className={styles.wrapper}>
      <div className={styles.title}>ATITUDE</div>
      <canvas ref={canvasRef} width={W} height={H} className={styles.canvas} />
      <div className={styles.readouts}>
        <Readout label="ROLL"  value={roll}  unit="°" />
        <Readout label="PITCH" value={pitch} unit="°" />
        <Readout label="YAW"   value={yaw}   unit="°" />
      </div>
    </div>
  )
}

function Readout({ label, value, unit }: { label: string; value: string; unit: string }): JSX.Element {
  return (
    <div className={styles.readout}>
      <span className={styles.readoutLabel}>{label}</span>
      <span className={styles.readoutValue}>{value}<span className={styles.unit}>{unit}</span></span>
    </div>
  )
}
