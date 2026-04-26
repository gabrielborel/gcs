import { useState, useEffect, useRef } from 'react'
import type { LogEntry } from '../../../shared/types'
import styles from './LogPanel.module.css'

type Filter = 'ALL' | 'SYS' | 'RX' | 'TX' | 'WARN' | 'ERR'

const FILTERS: Filter[] = ['ALL', 'SYS', 'RX', 'TX', 'WARN', 'ERR']

const TYPE_COLOR: Record<string, string> = {
  SYS:  'var(--text-dim)',
  RX:   'var(--teal)',
  TX:   'var(--purple)',
  WARN: 'var(--amber)',
  ERR:  'var(--red)'
}

interface Props {
  entries: LogEntry[]
  onClear: () => void
}

export default function LogPanel({ entries, onClear }: Props): JSX.Element {
  const [filter, setFilter] = useState<Filter>('ALL')
  const [autoScroll, setAutoScroll] = useState(true)
  const bottomRef = useRef<HTMLDivElement>(null)

  const counts: Record<string, number> = { SYS: 0, RX: 0, TX: 0, WARN: 0, ERR: 0 }
  for (const e of entries) counts[e.type] = (counts[e.type] ?? 0) + 1

  const visible = filter === 'ALL' ? entries : entries.filter(e => e.type === filter)

  useEffect(() => {
    if (autoScroll) bottomRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [visible.length, autoScroll])

  return (
    <div className={styles.wrapper}>
      <div className={styles.header}>
        <span className={styles.title}>LOG SERIAL</span>
        <div className={styles.filters}>
          {FILTERS.map(f => (
            <button
              key={f}
              className={filter === f ? styles.filterActive : styles.filterBtn}
              onClick={() => setFilter(f)}
              style={f !== 'ALL' ? { color: filter === f ? TYPE_COLOR[f] : undefined } : undefined}
            >
              {f}
              {f !== 'ALL' && counts[f] > 0 && (
                <span className={styles.count}>{counts[f]}</span>
              )}
            </button>
          ))}
        </div>
        <div className={styles.controls}>
          <button
            className={autoScroll ? styles.filterActive : styles.filterBtn}
            onClick={() => setAutoScroll(v => !v)}
            title="Auto-scroll"
          >⬇</button>
          <button className={styles.filterBtn} onClick={onClear}>Limpar</button>
          <span className={styles.total}>{entries.length} msgs</span>
        </div>
      </div>
      <div className={styles.list}>
        {visible.map((e, i) => (
          <div key={i} className={styles.entry}>
            <span className={styles.ts}>{formatTs(e.ts)}</span>
            <span className={styles.type} style={{ color: TYPE_COLOR[e.type] }}>{e.type}</span>
            <span className={styles.msg}>{e.message}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}

function formatTs(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  const ms = String(d.getMilliseconds()).padStart(3, '0')
  return `${hh}:${mm}:${ss}.${ms}`
}
