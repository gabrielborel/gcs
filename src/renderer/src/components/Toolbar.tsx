import type { ImuFrame, HeartbeatFrame, LinkStatus, PortInfo, SourceMode } from '../../../shared/types'
import styles from './Toolbar.module.css'

interface Props {
  mode: SourceMode
  onModeChange: (m: SourceMode) => void
  ports: PortInfo[]
  selectedPort: string
  onPortChange: (p: string) => void
  connected: boolean
  linkStatus: LinkStatus
  onConnect: () => void
  onDisconnect: () => void
  onRefreshPorts: () => void
  imu: ImuFrame | null
  heartbeat: HeartbeatFrame | null
}

const LINK_COLOR: Record<LinkStatus, string> = {
  connected:    'var(--green)',
  lost:         'var(--red)',
  disconnected: 'var(--text-dim)'
}

const LINK_LABEL: Record<LinkStatus, string> = {
  connected:    'LINK OK',
  lost:         'LINK PERDIDO',
  disconnected: 'DESCONECTADO'
}

export default function Toolbar(props: Props): JSX.Element {
  const { mode, onModeChange, ports, selectedPort, onPortChange,
          connected, linkStatus, onConnect, onDisconnect,
          onRefreshPorts, imu, heartbeat } = props

  const flags = imu?.flags
  const uptime = heartbeat ? formatUptime(heartbeat.uptimeMs) : '--:--'

  return (
    <div className={styles.toolbar}>
      {/* Mode toggle */}
      <div className={styles.group}>
        <span className={styles.label}>MODO</span>
        <button
          className={mode === 'simulator' ? styles.btnActive : styles.btn}
          onClick={() => !connected && onModeChange('simulator')}
          disabled={connected}
        >SIM</button>
        <button
          className={mode === 'serial' ? styles.btnActive : styles.btn}
          onClick={() => !connected && onModeChange('serial')}
          disabled={connected}
        >SERIAL</button>
      </div>

      {/* Serial port selector */}
      {mode === 'serial' && (
        <div className={styles.group}>
          <span className={styles.label}>PORTA</span>
          <select
            value={selectedPort}
            onChange={e => onPortChange(e.target.value)}
            disabled={connected}
          >
            {ports.length === 0
              ? <option value="">Nenhuma porta</option>
              : ports.map(p => (
                  <option key={p.path} value={p.path}>
                    {p.path}{p.manufacturer ? ` (${p.manufacturer})` : ''}
                  </option>
                ))
            }
          </select>
          <button onClick={onRefreshPorts} disabled={connected} title="Atualizar lista">↺</button>
        </div>
      )}

      {/* Connect / Disconnect */}
      <div className={styles.group}>
        {!connected
          ? <button className={styles.btnConnect} onClick={onConnect}>Conectar</button>
          : <button className={styles.btnDisconnect} onClick={onDisconnect}>Desconectar</button>
        }
      </div>

      <div className={styles.spacer} />

      {/* Status badges */}
      <div className={styles.badges}>
        {flags && (
          <>
            <Badge label="ARM"      active={flags.armed}     color="var(--red)"   />
            <Badge label="FLY"      active={flags.inFlight}  color="var(--green)" />
            <Badge label="RC LOST"  active={flags.rcLost}    color="var(--red)"   />
            <Badge label="IMU ERR"  active={flags.imuError}  color="var(--red)"   />
            <Badge label="BARO ERR" active={flags.baroError} color="var(--red)"   />
            <Badge label="BAT LOW"  active={flags.batLow}    color="var(--amber)" />
            <Badge label="FAILSAFE" active={flags.flightMode === 'emergency'} color="var(--red)" blink />
          </>
        )}
      </div>

      <div className={styles.spacer} />

      {/* Link status + uptime */}
      <div className={styles.group}>
        <span className={styles.linkStatus} style={{ color: LINK_COLOR[linkStatus] }}>
          ● {LINK_LABEL[linkStatus]}
        </span>
        <span className={styles.uptime}>UP {uptime}</span>
      </div>
    </div>
  )
}

function Badge({ label, active, color, blink }: {
  label: string; active: boolean; color: string; blink?: boolean
}): JSX.Element {
  return (
    <span
      className={styles.badge}
      style={{
        color:       active ? color : 'var(--text-muted)',
        borderColor: active ? color : 'var(--border)',
        animation:   active && blink ? 'blink 0.8s infinite' : 'none'
      }}
    >{label}</span>
  )
}

function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
