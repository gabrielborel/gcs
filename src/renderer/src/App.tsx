import { useState, useEffect, useRef, useCallback } from 'react'
import type { ImuFrame, StatusFrame, HeartbeatFrame, LogEntry, LinkStatus, PortInfo, SourceMode } from '../../shared/types'
import Toolbar from './components/Toolbar'
import ADI from './components/ADI'
import TelemetryCards from './components/TelemetryCards'
import MotorBars from './components/MotorBars'
import LogPanel from './components/LogPanel'
import Drone3D from './components/Drone3D'
import styles from './App.module.css'

const MAX_LOG = 1000

export default function App(): JSX.Element {
  const [imu, setImu] = useState<ImuFrame | null>(null)
  const [status, setStatus] = useState<StatusFrame | null>(null)
  const [heartbeat, setHeartbeat] = useState<HeartbeatFrame | null>(null)
  const [linkStatus, setLinkStatus] = useState<LinkStatus>('disconnected')
  const [log, setLog] = useState<LogEntry[]>([])
  const [ports, setPorts] = useState<PortInfo[]>([])
  const [mode, setMode] = useState<SourceMode>('simulator')
  const [selectedPort, setSelectedPort] = useState('')
  const [connected, setConnected] = useState(false)

  const addLog = useCallback((entry: LogEntry) => {
    setLog(prev => {
      const next = [...prev, entry]
      return next.length > MAX_LOG ? next.slice(next.length - MAX_LOG) : next
    })
  }, [])

  // Refresh serial ports list
  const refreshPorts = useCallback(async () => {
    const list = await window.gcsAPI.listPorts()
    setPorts(list)
    if (list.length > 0 && !selectedPort) setSelectedPort(list[0].path)
  }, [selectedPort])

  useEffect(() => { refreshPorts() }, [])

  // Subscribe to IPC events
  useEffect(() => {
    const unsubs = [
      window.gcsAPI.onImuFrame(setImu),
      window.gcsAPI.onStatusFrame(setStatus),
      window.gcsAPI.onHeartbeat(setHeartbeat),
      window.gcsAPI.onLog(addLog),
      window.gcsAPI.onLinkStatus((s) => {
        setLinkStatus(s)
        if (s === 'disconnected') setConnected(false)
      })
    ]
    return () => unsubs.forEach(u => u())
  }, [addLog])

  const handleConnect = useCallback(async () => {
    const result = await window.gcsAPI.setMode(mode, mode === 'serial' ? selectedPort : undefined)
    if (result.ok) {
      setConnected(true)
      addLog({ ts: Date.now(), type: 'SYS', message: `Iniciando em modo ${mode}${mode === 'serial' ? ` (${selectedPort})` : ''}` })
    } else {
      addLog({ ts: Date.now(), type: 'ERR', message: `Erro ao conectar: ${result.error}` })
    }
  }, [mode, selectedPort, addLog])

  const handleDisconnect = useCallback(async () => {
    await window.gcsAPI.disconnect()
    setConnected(false)
    setLinkStatus('disconnected')
  }, [])

  return (
    <div className={styles.root}>
      <Toolbar
        mode={mode}
        onModeChange={setMode}
        ports={ports}
        selectedPort={selectedPort}
        onPortChange={setSelectedPort}
        connected={connected}
        linkStatus={linkStatus}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onRefreshPorts={refreshPorts}
        imu={imu}
        heartbeat={heartbeat}
      />
      <div className={styles.main}>
        <div className={styles.left}>
          <ADI imu={imu} />
          <Drone3D imu={imu} />
        </div>
        <div className={styles.center}>
          <TelemetryCards imu={imu} status={status} />
        </div>
        <div className={styles.right}>
          <MotorBars status={status} />
        </div>
      </div>
      <div className={styles.bottom}>
        <LogPanel entries={log} onClear={() => setLog([])} />
      </div>
    </div>
  )
}
