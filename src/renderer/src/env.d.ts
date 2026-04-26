/// <reference types="vite/client" />

import type { ImuFrame, StatusFrame, HeartbeatFrame, LogEntry, LinkStatus, PortInfo, SourceMode } from '../../shared/types'

type Unsubscribe = () => void

interface GcsAPI {
  onImuFrame:    (cb: (f: ImuFrame)       => void) => Unsubscribe
  onStatusFrame: (cb: (f: StatusFrame)    => void) => Unsubscribe
  onHeartbeat:   (cb: (f: HeartbeatFrame) => void) => Unsubscribe
  onLog:         (cb: (e: LogEntry)       => void) => Unsubscribe
  onLinkStatus:  (cb: (s: LinkStatus)     => void) => Unsubscribe
  listPorts:     () => Promise<PortInfo[]>
  setMode:       (mode: SourceMode, serialPath?: string) => Promise<{ ok: boolean; error?: string }>
  disconnect:    () => Promise<{ ok: boolean }>
}

declare global {
  interface Window {
    gcsAPI: GcsAPI
  }
}
