import { EventEmitter } from 'events'
import type { ImuFrame, StatusFrame, HeartbeatFrame, ParseError, DroneFlags, FlightMode } from '../../shared/types'

const START_BYTE = 0xaa
const MAX_PAYLOAD = 27
const HEADER_LEN = 4  // start + msg_id + seq + len

const MSG_IMU = 0x01
const MSG_STATUS = 0x02
const MSG_HEARTBEAT = 0x7f

// CRC-8/MAXIM — poly 0x31, reflected (RefIn=true, RefOut=true)
const CRC_TABLE: number[] = (() => {
  const table: number[] = []
  for (let i = 0; i < 256; i++) {
    let crc = i
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0x8c : crc >>> 1
    }
    table.push(crc)
  }
  return table
})()

function crc8(buf: Buffer, len: number): number {
  let crc = 0
  for (let i = 0; i < len; i++) {
    crc = CRC_TABLE[crc ^ buf[i]]
  }
  return crc
}

function parseFlags(byte: number): DroneFlags {
  const modeRaw = (byte >> 6) & 0x03
  const flightMode: FlightMode =
    modeRaw === 0 ? 'stabilize' : modeRaw === 1 ? 'althold' : 'emergency'
  return {
    armed:     !!(byte & 0x01),
    inFlight:  !!(byte & 0x02),
    rcLost:    !!(byte & 0x04),
    imuError:  !!(byte & 0x08),
    baroError: !!(byte & 0x10),
    batLow:    !!(byte & 0x20),
    flightMode
  }
}

export class FrameParser extends EventEmitter {
  private buf = Buffer.alloc(128)
  private bufLen = 0

  feed(data: Buffer): void {
    for (let i = 0; i < data.length; i++) {
      if (this.bufLen >= this.buf.length) this.bufLen = 0
      this.buf[this.bufLen++] = data[i]
      this.tryParse()
    }
  }

  private tryParse(): void {
    // Scan for start byte
    let start = -1
    for (let i = 0; i < this.bufLen; i++) {
      if (this.buf[i] === START_BYTE) { start = i; break }
    }
    if (start < 0) { this.bufLen = 0; return }
    if (start > 0) {
      this.buf.copyWithin(0, start, this.bufLen)
      this.bufLen -= start
    }

    // Need at least 4 header bytes
    if (this.bufLen < HEADER_LEN) return

    const msgId = this.buf[1]
    const seq   = this.buf[2]
    const len   = this.buf[3]

    if (len > MAX_PAYLOAD) {
      this.emit('parse-error', { reason: 'bad_len', raw: [...this.buf.slice(0, 4)] } as ParseError)
      this.consume(1)
      return
    }

    const frameLen = HEADER_LEN + len + 1  // +1 for CRC
    if (this.bufLen < frameLen) return      // wait for more bytes

    const expectedCrc = crc8(this.buf, HEADER_LEN + len)
    const actualCrc   = this.buf[HEADER_LEN + len]

    if (expectedCrc !== actualCrc) {
      this.emit('parse-error', { reason: 'bad_crc' } as ParseError)
      this.consume(1)
      return
    }

    const payload = this.buf.slice(HEADER_LEN, HEADER_LEN + len)
    this.dispatchFrame(msgId, seq, payload)
    this.consume(frameLen)
  }

  private dispatchFrame(msgId: number, seq: number, payload: Buffer): void {
    if (msgId === MSG_IMU && payload.length >= 15) {
      const frame: ImuFrame = {
        roll:    payload.readInt16LE(0) / 100,
        pitch:   payload.readInt16LE(2) / 100,
        yaw:     payload.readInt16LE(4) / 100,
        gyroX:   payload.readInt16LE(6) / 10,
        gyroY:   payload.readInt16LE(8) / 10,
        gyroZ:   payload.readInt16LE(10) / 10,
        loopHz:  payload.readUInt16LE(12),
        flags:   parseFlags(payload[14]),
        seq
      }
      this.emit('imu-frame', frame)
    } else if (msgId === MSG_STATUS && payload.length >= 11) {
      const frame: StatusFrame = {
        vbatMv:      payload.readUInt16LE(0),
        altitudeMm:  payload.readInt32LE(2),
        motors:      [payload[6], payload[7], payload[8], payload[9]],
        rssi:        payload[10],
        seq
      }
      this.emit('status-frame', frame)
    } else if (msgId === MSG_HEARTBEAT && payload.length >= 4) {
      const frame: HeartbeatFrame = {
        uptimeMs: payload.readUInt32LE(0),
        seq
      }
      this.emit('heartbeat', frame)
    } else {
      this.emit('parse-error', { reason: 'unknown_id', raw: [msgId] } as ParseError)
    }
  }

  private consume(n: number): void {
    this.buf.copyWithin(0, n, this.bufLen)
    this.bufLen -= n
    if (this.bufLen > 0) this.tryParse()
  }
}
