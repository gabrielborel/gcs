export type FlightMode = 'stabilize' | 'althold' | 'emergency'

export interface DroneFlags {
  armed: boolean
  inFlight: boolean
  rcLost: boolean
  imuError: boolean
  baroError: boolean
  batLow: boolean
  flightMode: FlightMode
}

export interface ImuFrame {
  roll: number      // degrees (converted from centidegrees)
  pitch: number
  yaw: number
  gyroX: number     // °/s (converted from ×10)
  gyroY: number
  gyroZ: number
  loopHz: number
  flags: DroneFlags
  seq: number
}

export interface StatusFrame {
  vbatMv: number
  altitudeMm: number
  motors: [number, number, number, number]  // % 0–100
  rssi: number
  seq: number
}

export interface HeartbeatFrame {
  uptimeMs: number
  seq: number
}

export interface ParseError {
  reason: 'bad_crc' | 'bad_start' | 'bad_len' | 'unknown_id'
  raw?: number[]
}

export interface LogEntry {
  ts: number          // Date.now()
  type: 'SYS' | 'RX' | 'TX' | 'WARN' | 'ERR'
  message: string
}

export interface PortInfo {
  path: string
  manufacturer?: string
}

export type SourceMode = 'simulator' | 'serial'

export type LinkStatus = 'connected' | 'lost' | 'disconnected'
