import { contextBridge, ipcRenderer } from 'electron'
import type { ImuFrame, StatusFrame, HeartbeatFrame, LogEntry, LinkStatus, SourceMode, PortInfo } from '../shared/types'

type Unsubscribe = () => void

function on<T>(channel: string, cb: (data: T) => void): Unsubscribe {
  const handler = (_: unknown, data: T): void => cb(data)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('gcsAPI', {
  onImuFrame:    (cb: (f: ImuFrame)       => void): Unsubscribe => on('gcs:imu-frame', cb),
  onStatusFrame: (cb: (f: StatusFrame)    => void): Unsubscribe => on('gcs:status-frame', cb),
  onHeartbeat:   (cb: (f: HeartbeatFrame) => void): Unsubscribe => on('gcs:heartbeat', cb),
  onLog:         (cb: (e: LogEntry)       => void): Unsubscribe => on('gcs:log', cb),
  onLinkStatus:  (cb: (s: LinkStatus)     => void): Unsubscribe => on('gcs:link-status', cb),

  listPorts: (): Promise<PortInfo[]> =>
    ipcRenderer.invoke('gcs:list-ports'),

  setMode: (mode: SourceMode, serialPath?: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('gcs:set-mode', mode, serialPath),

  disconnect: (): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('gcs:disconnect')
})
