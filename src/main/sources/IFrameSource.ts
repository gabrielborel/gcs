import { EventEmitter } from 'events'
import type { ImuFrame, StatusFrame, HeartbeatFrame, ParseError } from '../../shared/types'

export interface IFrameSource extends EventEmitter {
  start(): void
  stop(): void
  on(event: 'imu-frame',    listener: (frame: ImuFrame)       => void): this
  on(event: 'status-frame', listener: (frame: StatusFrame)    => void): this
  on(event: 'heartbeat',    listener: (frame: HeartbeatFrame) => void): this
  on(event: 'parse-error',  listener: (err: ParseError)       => void): this
  on(event: 'connected',    listener: () => void): this
  on(event: 'disconnected', listener: () => void): this
}
