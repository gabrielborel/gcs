import { EventEmitter } from 'events'
import type { IFrameSource } from './IFrameSource'
import type { ImuFrame, StatusFrame, HeartbeatFrame, DroneFlags } from '../../shared/types'

type SimState = 'idle' | 'armed' | 'flying' | 'failsafe'

const STATE_DURATIONS: Record<SimState, number> = {
  idle:     3000,
  armed:    2000,
  flying:   20000,
  failsafe: 5000
}

const STATE_SEQUENCE: SimState[] = ['idle', 'armed', 'flying', 'idle']

export class SimulatorSource extends EventEmitter implements IFrameSource {
  private timers: ReturnType<typeof setInterval>[] = []
  private seq = 0
  private startTime = 0

  private state: SimState = 'idle'
  private stateEnteredAt = 0
  private stateIndex = 0

  private vbatMv = 16800
  private altitudeMm = 0
  private t = 0

  start(): void {
    this.startTime = Date.now()
    this.stateEnteredAt = this.startTime
    this.emit('connected')

    this.timers.push(setInterval(() => this.tickState(), 100))
    this.timers.push(setInterval(() => this.emitImu(), 20))
    this.timers.push(setInterval(() => this.emitStatus(), 100))
    this.timers.push(setInterval(() => this.emitHeartbeat(), 1000))
  }

  stop(): void {
    this.timers.forEach(clearInterval)
    this.timers = []
    this.emit('disconnected')
  }

  private tickState(): void {
    const now = Date.now()
    const elapsed = now - this.stateEnteredAt
    const duration = STATE_DURATIONS[this.state]

    if (elapsed >= duration) {
      this.stateIndex = (this.stateIndex + 1) % STATE_SEQUENCE.length
      this.state = STATE_SEQUENCE[this.stateIndex]
      this.stateEnteredAt = now

      if (this.state === 'idle') {
        this.vbatMv = 16800
        this.altitudeMm = 0
        this.t = 0
      }
    }

    // Drain battery while flying
    if (this.state === 'flying') {
      this.vbatMv = Math.max(12000, this.vbatMv - 2)
      this.altitudeMm = Math.round(5000 + 1000 * Math.sin(this.t * 0.3))
    }
  }

  private nextSeq(): number {
    // ~3% chance of packet loss (seq jump)
    if (Math.random() < 0.03) {
      this.seq = (this.seq + 2 + Math.floor(Math.random() * 3)) & 0xff
    } else {
      this.seq = (this.seq + 1) & 0xff
    }
    return this.seq
  }

  private buildFlags(): DroneFlags {
    const batLow = this.vbatMv < 14000
    const batCrit = this.vbatMv < 13200

    return {
      armed:     this.state !== 'idle',
      inFlight:  this.state === 'flying' || this.state === 'failsafe',
      rcLost:    false,
      imuError:  false,
      baroError: false,
      batLow,
      flightMode: batCrit || this.state === 'failsafe' ? 'emergency' : 'stabilize'
    }
  }

  private emitImu(): void {
    this.t += 0.02

    const inFlight = this.state === 'flying' || this.state === 'failsafe'
    const roll  = inFlight ? 15 * Math.sin(this.t * 0.8) : 0
    const pitch = inFlight ? 10 * Math.sin(this.t * 0.5 + 1) : 0
    const yaw   = inFlight ? (this.t * 8) % 360 : 0

    // Inject ~1% CRC-error frames (we just skip the emit to simulate a corrupted frame triggering parse-error)
    if (Math.random() < 0.01) {
      this.emit('parse-error', { reason: 'bad_crc' })
      return
    }

    const frame: ImuFrame = {
      roll,
      pitch,
      yaw,
      gyroX: inFlight ? 20 * Math.cos(this.t * 0.8) : 0,
      gyroY: inFlight ? 15 * Math.cos(this.t * 0.5) : 0,
      gyroZ: inFlight ? 5  * Math.sin(this.t * 0.3) : 0,
      loopHz: 495 + Math.floor(Math.random() * 10),
      flags: this.buildFlags(),
      seq: this.nextSeq()
    }
    this.emit('imu-frame', frame)
  }

  private emitStatus(): void {
    const inFlight = this.state === 'flying' || this.state === 'failsafe'
    const baseThrottle = inFlight ? 55 : this.state === 'armed' ? 5 : 0
    const wobble = () => Math.floor(Math.random() * 6 - 3)

    const frame: StatusFrame = {
      vbatMv: this.vbatMv,
      altitudeMm: this.altitudeMm,
      motors: [
        Math.max(0, Math.min(100, baseThrottle + wobble())),
        Math.max(0, Math.min(100, baseThrottle + wobble())),
        Math.max(0, Math.min(100, baseThrottle + wobble())),
        Math.max(0, Math.min(100, baseThrottle + wobble()))
      ],
      rssi: 180 + Math.floor(Math.random() * 40),
      seq: this.nextSeq()
    }
    this.emit('status-frame', frame)
  }

  private emitHeartbeat(): void {
    const frame: HeartbeatFrame = {
      uptimeMs: Date.now() - this.startTime,
      seq: this.nextSeq()
    }
    this.emit('heartbeat', frame)
  }
}
