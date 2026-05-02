import { useEffect, useRef } from 'react'
import type { ImuFrame } from '../../../shared/types'
import styles from './Drone3D.module.css'

interface Props { imu: ImuFrame | null }

type Vec3 = [number, number, number]

const W = 260
const H = 180
const CX = W / 2
const CY = 92

const SCALE = 180
const PERSP_D = 3.0
const DEG = Math.PI / 180
const F = Math.SQRT1_2   // arm tip at 45° (= cos45° = sin45°)
const MOTOR_R = 0.25
const BODY_R = 0.16
const N = 20             // polygon vertices per circle

const CAM_AZ   =  25 * DEG
const CAM_ELEV = -35 * DEG

interface MotorDef { pos: Vec3; color: string }
const MOTORS: MotorDef[] = [
  { pos: [ F, -F, 0], color: '#22c55e' },  // front-right  (green)
  { pos: [ F,  F, 0], color: '#ef4444' },  // front-left   (red)
  { pos: [-F,  F, 0], color: '#666680' },  // rear-left
  { pos: [-F, -F, 0], color: '#666680' },  // rear-right
]

function rotX([x, y, z]: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a)
  return [x, y * c - z * s, y * s + z * c]
}
function rotY([x, y, z]: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a)
  return [x * c + z * s, y, -x * s + z * c]
}
function rotZ([x, y, z]: Vec3, a: number): Vec3 {
  const c = Math.cos(a), s = Math.sin(a)
  return [x * c - y * s, x * s + y * c, z]
}

function applyAttitude(v: Vec3, roll: number, pitch: number, yaw: number): Vec3 {
  // ZYX extrinsic: roll→X, pitch→Y (negated: +pitch = nose up), yaw→Z
  return rotZ(rotY(rotX(v, roll), -pitch), yaw)
}

function applyCamera(v: Vec3): Vec3 {
  return rotX(rotZ(v, -CAM_AZ), CAM_ELEV)
}

function project([x, y, z]: Vec3): [number, number] {
  const p = SCALE / (z + PERSP_D)
  return [CX + x * p, CY - y * p]
}

function xf(v: Vec3, roll: number, pitch: number, yaw: number): [number, number] {
  return project(applyCamera(applyAttitude(v, roll, pitch, yaw)))
}

function camZ(v: Vec3, roll: number, pitch: number, yaw: number): number {
  return applyCamera(applyAttitude(v, roll, pitch, yaw))[2]
}

function circle(cx: number, cy: number, cz: number, r: number, roll: number, pitch: number, yaw: number): Array<[number, number]> {
  return Array.from({ length: N }, (_, i) => {
    const t = (i / N) * 2 * Math.PI
    return xf([cx + r * Math.cos(t), cy + r * Math.sin(t), cz], roll, pitch, yaw)
  })
}

function polygon(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>): void {
  if (!pts.length) return
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.closePath()
}

export default function Drone3D({ imu }: Props): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frameRef  = useRef(imu)
  const rafRef    = useRef<number>(0)

  useEffect(() => { frameRef.current = imu }, [imu])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!

    function draw(): void {
      const f    = frameRef.current
      const roll  = f ? f.roll  * DEG : 0
      const pitch = f ? f.pitch * DEG : 0
      const yaw   = f ? f.yaw   * DEG : 0

      ctx.clearRect(0, 0, W, H)

      // Faint reference ring
      ctx.beginPath()
      ctx.arc(CX, CY, 84, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255,255,255,0.04)'
      ctx.lineWidth = 1
      ctx.stroke()

      const centerPt = xf([0, 0, 0], roll, pitch, yaw)
      const nosePt   = xf([BODY_R * 2.4, 0, 0], roll, pitch, yaw)

      // Build motor data with depth info for painter's sort
      const motors = MOTORS.map(m => ({
        color: m.color,
        pt:    xf(m.pos, roll, pitch, yaw),
        z:     camZ(m.pos, roll, pitch, yaw),
        disc:  circle(m.pos[0], m.pos[1], m.pos[2], MOTOR_R, roll, pitch, yaw),
      }))

      // Draw farthest first
      motors.sort((a, b) => a.z - b.z).forEach(({ pt, z, disc, color }) => {
        const alpha = Math.max(0.35, Math.min(1, 0.7 + z * 0.45))

        // Arm
        ctx.globalAlpha = alpha
        ctx.beginPath()
        ctx.moveTo(centerPt[0], centerPt[1])
        ctx.lineTo(pt[0], pt[1])
        ctx.strokeStyle = color
        ctx.lineWidth = 3
        ctx.stroke()

        // Propeller disc fill
        polygon(ctx, disc)
        ctx.fillStyle = color
        ctx.globalAlpha = alpha * 0.18
        ctx.fill()

        // Propeller disc outline
        ctx.globalAlpha = alpha * 0.65
        ctx.strokeStyle = color
        ctx.lineWidth = 1.5
        ctx.stroke()

        // Nav light
        ctx.beginPath()
        ctx.arc(pt[0], pt[1], 3.5, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.globalAlpha = alpha
        ctx.fill()

        ctx.globalAlpha = 1
      })

      // Center body
      polygon(ctx, circle(0, 0, 0, BODY_R, roll, pitch, yaw))
      ctx.fillStyle = '#141420'
      ctx.fill()
      ctx.strokeStyle = '#00d4b4'
      ctx.lineWidth = 1.5
      ctx.stroke()

      // Nose indicator
      ctx.beginPath()
      ctx.moveTo(centerPt[0], centerPt[1])
      ctx.lineTo(nosePt[0], nosePt[1])
      ctx.strokeStyle = '#00d4b4'
      ctx.lineWidth = 2
      ctx.stroke()

      rafRef.current = requestAnimationFrame(draw)
    }

    rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [])

  return (
    <div className={styles.wrapper}>
      <div className={styles.title}>DRONE 3D</div>
      <canvas ref={canvasRef} width={W} height={H} className={styles.canvas} />
    </div>
  )
}
