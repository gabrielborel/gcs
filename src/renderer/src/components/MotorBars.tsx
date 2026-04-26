import type { StatusFrame } from '../../../shared/types'
import styles from './MotorBars.module.css'

interface Props { status: StatusFrame | null }

// X-frame layout: M1=FL, M2=FR, M3=BL, M4=BR
const MOTOR_LABELS = ['M1\nFL', 'M2\nFR', 'M3\nBL', 'M4\nBR']
const MOTOR_LAYOUT = [
  { col: 1, row: 1 },  // FL top-left
  { col: 3, row: 1 },  // FR top-right
  { col: 1, row: 3 },  // BL bottom-left
  { col: 3, row: 3 }   // BR bottom-right
]

export default function MotorBars({ status }: Props): JSX.Element {
  const motors = status?.motors ?? [0, 0, 0, 0]

  return (
    <div className={styles.wrapper}>
      <div className={styles.title}>MOTORES</div>

      {/* X diagram */}
      <div className={styles.xDiagram}>
        {[0, 1, 2, 3].map(i => (
          <div
            key={i}
            className={styles.xSlot}
            style={{ gridColumn: MOTOR_LAYOUT[i].col, gridRow: MOTOR_LAYOUT[i].row }}
          >
            <div className={styles.barContainer}>
              <div
                className={styles.barFill}
                style={{ height: `${motors[i]}%` }}
              />
            </div>
            <span className={styles.motorLabel}>{MOTOR_LABELS[i].split('\n')[0]}</span>
            <span className={styles.motorPos}>{MOTOR_LABELS[i].split('\n')[1]}</span>
            <span className={styles.motorPct}>{motors[i]}%</span>
          </div>
        ))}

        {/* X lines in the centre */}
        <div className={styles.xCenter} style={{ gridColumn: 2, gridRow: 2 }}>
          <svg viewBox="0 0 40 40" className={styles.xSvg}>
            <line x1="0" y1="0" x2="40" y2="40" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
            <line x1="40" y1="0" x2="0" y2="40" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
            <circle cx="20" cy="20" r="4" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />
          </svg>
        </div>
      </div>

      {/* Average throttle */}
      <div className={styles.avgRow}>
        <span className={styles.avgLabel}>AVG</span>
        <span className={styles.avgVal} style={{ color: throttleColor(avgThrottle(motors)) }}>
          {avgThrottle(motors)}%
        </span>
      </div>
    </div>
  )
}

function avgThrottle(motors: readonly number[]): number {
  return Math.round(motors.reduce((a, b) => a + b, 0) / motors.length)
}

function throttleColor(pct: number): string {
  if (pct > 80) return 'var(--red)'
  if (pct > 60) return 'var(--amber)'
  if (pct > 0)  return 'var(--teal)'
  return 'var(--text-dim)'
}
