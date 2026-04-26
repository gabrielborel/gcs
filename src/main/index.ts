import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'path'
import type { IFrameSource } from './sources/IFrameSource'
import { SimulatorSource } from './sources/SimulatorSource'
import { SerialSource } from './sources/SerialSource'
import type { ImuFrame, StatusFrame, HeartbeatFrame, ParseError, SourceMode } from '../shared/types'

// -- Heartbeat watchdog -------------------------------------------------------
const HEARTBEAT_TIMEOUT_MS = 3000
let heartbeatTimer: ReturnType<typeof setTimeout> | null = null

function resetHeartbeatWatchdog(win: BrowserWindow): void {
  if (heartbeatTimer) clearTimeout(heartbeatTimer)
  heartbeatTimer = setTimeout(() => {
    win.webContents.send('gcs:link-status', 'lost')
    win.webContents.send('gcs:log', { ts: Date.now(), type: 'ERR', message: 'LINK PERDIDO — sem HEARTBEAT por 3s' })
  }, HEARTBEAT_TIMEOUT_MS)
}

// -- Packet loss tracker ------------------------------------------------------
let lastSeq = -1
let totalFrames = 0
let lostFrames = 0
const LOSS_WINDOW = 100

function trackSeq(seq: number, win: BrowserWindow): void {
  if (lastSeq >= 0) {
    const delta = (seq - lastSeq + 256) & 0xff
    if (delta > 1) {
      lostFrames += delta - 1
      win.webContents.send('gcs:log', {
        ts: Date.now(), type: 'WARN',
        message: `Packet loss: Δseq=${delta - 1} (seq ${lastSeq}→${seq})`
      })
    }
  }
  lastSeq = seq
  totalFrames++

  if (totalFrames % LOSS_WINDOW === 0) {
    const pct = (lostFrames / (totalFrames + lostFrames) * 100).toFixed(1)
    if (lostFrames > 0) {
      win.webContents.send('gcs:log', {
        ts: Date.now(), type: 'WARN',
        message: `Perda acumulada últimos ${LOSS_WINDOW} frames: ${pct}%`
      })
    }
    lostFrames = 0
  }
}

// -- Source management --------------------------------------------------------
let activeSource: IFrameSource | null = null

function attachSource(source: IFrameSource, win: BrowserWindow): void {
  source.on('imu-frame', (frame: ImuFrame) => {
    trackSeq(frame.seq, win)
    win.webContents.send('gcs:imu-frame', frame)
    win.webContents.send('gcs:log', { ts: Date.now(), type: 'RX', message: `IMU seq=${frame.seq} roll=${frame.roll.toFixed(1)}°` })

    // Vbat alerts come from status frames, but flag alerts come from IMU
    if (frame.flags.batLow) {
      win.webContents.send('gcs:log', { ts: Date.now(), type: 'WARN', message: 'Bateria baixa (bat_low flag)' })
    }
  })

  source.on('status-frame', (frame: StatusFrame) => {
    win.webContents.send('gcs:status-frame', frame)
    const vbatV = frame.vbatMv / 1000
    if (vbatV < 13.2) {
      win.webContents.send('gcs:log', { ts: Date.now(), type: 'ERR', message: `Bateria CRÍTICA: ${vbatV.toFixed(2)}V` })
    } else if (vbatV < 14.0) {
      win.webContents.send('gcs:log', { ts: Date.now(), type: 'WARN', message: `Bateria baixa: ${vbatV.toFixed(2)}V` })
    }
  })

  source.on('heartbeat', (frame: HeartbeatFrame) => {
    win.webContents.send('gcs:heartbeat', frame)
    resetHeartbeatWatchdog(win)
  })

  source.on('parse-error', (err: ParseError) => {
    win.webContents.send('gcs:log', { ts: Date.now(), type: 'ERR', message: `Parse error: ${err.reason}` })
  })

  source.on('connected', () => {
    win.webContents.send('gcs:link-status', 'connected')
    win.webContents.send('gcs:log', { ts: Date.now(), type: 'SYS', message: 'Fonte conectada' })
  })

  source.on('disconnected', () => {
    if (heartbeatTimer) clearTimeout(heartbeatTimer)
    win.webContents.send('gcs:link-status', 'disconnected')
    win.webContents.send('gcs:log', { ts: Date.now(), type: 'SYS', message: 'Fonte desconectada' })
  })
}

// -- Window -------------------------------------------------------------------
function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0d0d0f',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  win.on('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

// -- IPC handlers -------------------------------------------------------------
function registerIpc(win: BrowserWindow): void {
  ipcMain.handle('gcs:list-ports', async () => {
    return SerialSource.listPorts()
  })

  ipcMain.handle('gcs:set-mode', async (_e, mode: SourceMode, serialPath?: string) => {
    if (activeSource) { activeSource.stop(); activeSource = null }
    lastSeq = -1; totalFrames = 0; lostFrames = 0

    if (mode === 'simulator') {
      activeSource = new SimulatorSource()
    } else if (mode === 'serial' && serialPath) {
      activeSource = new SerialSource(serialPath)
    } else {
      return { ok: false, error: 'Serial path required' }
    }

    attachSource(activeSource, win)
    ;(activeSource as any).start()
    return { ok: true }
  })

  ipcMain.handle('gcs:disconnect', async () => {
    if (activeSource) { activeSource.stop(); activeSource = null }
    lastSeq = -1; totalFrames = 0; lostFrames = 0
    if (heartbeatTimer) clearTimeout(heartbeatTimer)
    return { ok: true }
  })
}

// -- App lifecycle ------------------------------------------------------------
app.whenReady().then(() => {
  const win = createWindow()
  registerIpc(win)
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
