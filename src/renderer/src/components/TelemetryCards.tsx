import type { ImuFrame, StatusFrame } from '../../../shared/types'
import styles from './TelemetryCards.module.css'

interface Props {
  imu: ImuFrame | null
  status: StatusFrame | null
}

export default function TelemetryCards({ imu, status }: Props): JSX.Element {
  const vbatV   = status ? (status.vbatMv / 1000).toFixed(2) : '--'
  const cellV   = status ? (status.vbatMv / 1000 / 4).toFixed(2) : '--'
  const altM    = status ? (status.altitudeMm / 1000).toFixed(2) : '--'
  const loopHz  = imu ? String(imu.loopHz) : '--'
  const rssiPct = status ? Math.round(status.rssi / 255 * 100) : null
  const flags   = imu?.flags

  const vbatV_num = status ? status.vbatMv / 1000 : null
  const vbatColor = vbatV_num === null ? 'var(--text)' :
    vbatV_num < 13.2 ? 'var(--red)' :
    vbatV_num < 14.0 ? 'var(--amber)' : 'var(--green)'

  return (
    <div className={styles.wrapper}>
      <div className={styles.title}>TELEMETRIA</div>

      <div className={styles.grid}>
        <Card label="TENSÃO BATERIA" color={vbatColor}>
          <span className={styles.bigVal} style={{ color: vbatColor }}>{vbatV}</span>
          <span className={styles.unit}>V</span>
          <span className={styles.sub}>{cellV} V/célula</span>
        </Card>

        <Card label="ALTITUDE">
          <span className={styles.bigVal}>{altM}</span>
          <span className={styles.unit}>m</span>
        </Card>

        <Card label="LOOP FC">
          <span className={styles.bigVal}>{loopHz}</span>
          <span className={styles.unit}>Hz</span>
        </Card>

        <Card label="RSSI">
          <span className={styles.bigVal} style={{ color: rssiColor(rssiPct) }}>
            {rssiPct !== null ? rssiPct : '--'}
          </span>
          <span className={styles.unit}>%</span>
          <div className={styles.rssiBar}>
            <div
              className={styles.rssiFill}
              style={{ width: `${rssiPct ?? 0}%`, background: rssiColor(rssiPct) }}
            />
          </div>
        </Card>

        <Card label="GIROSCÓPIO">
          <div className={styles.gyroGrid}>
            <span className={styles.gyroLabel}>X</span>
            <span className={styles.gyroVal}>{imu ? imu.gyroX.toFixed(1) : '--'}</span>
            <span className={styles.unit}>°/s</span>
            <span className={styles.gyroLabel}>Y</span>
            <span className={styles.gyroVal}>{imu ? imu.gyroY.toFixed(1) : '--'}</span>
            <span className={styles.unit}>°/s</span>
            <span className={styles.gyroLabel}>Z</span>
            <span className={styles.gyroVal}>{imu ? imu.gyroZ.toFixed(1) : '--'}</span>
            <span className={styles.unit}>°/s</span>
          </div>
        </Card>

        <Card label="MODO DE VOO">
          <span className={styles.modeVal} style={{ color: modeColor(flags?.flightMode) }}>
            {flags ? flags.flightMode.toUpperCase() : '--'}
          </span>
        </Card>
      </div>

      {/* ARM / DISARM buttons — placeholder, disabled in v1 */}
      <div className={styles.cmdRow}>
        <button disabled className={styles.cmdBtn} title="Disponível em v2">ARM</button>
        <button disabled className={styles.cmdBtn} title="Disponível em v2">DISARM</button>
        <span className={styles.v2note}>v2</span>
      </div>
    </div>
  )
}

function Card({ label, children, color }: {
  label: string; children: React.ReactNode; color?: string
}): JSX.Element {
  return (
    <div className={styles.card} style={{ borderColor: color ? `${color}40` : undefined }}>
      <span className={styles.cardLabel}>{label}</span>
      <div className={styles.cardBody}>{children}</div>
    </div>
  )
}

function rssiColor(pct: number | null): string {
  if (pct === null) return 'var(--text)'
  if (pct < 25) return 'var(--red)'
  if (pct < 50) return 'var(--amber)'
  return 'var(--green)'
}

function modeColor(mode: string | undefined): string {
  if (!mode) return 'var(--text-dim)'
  if (mode === 'emergency') return 'var(--red)'
  if (mode === 'althold')   return 'var(--sky)'
  return 'var(--teal)'
}
