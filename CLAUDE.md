# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # Start dev server + Electron (hot reload)
npm run build     # Compile + package for current platform
npm run build:mac # → .dmg
npm run build:win # → .exe
npm run build:linux # → .AppImage
```

Build output goes to `out/`, packaged installers go to `release/`.

## Architecture

Three physical blocks: **PC** (this app) ──USB Serial──► **Ground Bridge** (STM32+NRF24, relay firmware) ──2.4GHz──► **Drone FC** (STM32F411). The GCS is read-only in v1 — it only receives telemetry.

### Process split (Electron)

| Layer | Path | Role |
|---|---|---|
| Main process | `src/main/` | Serial I/O, frame parsing, CRC, IPC, alert thresholds |
| Preload | `src/preload/index.ts` | `contextBridge` — exposes `window.gcsAPI` to renderer |
| Renderer | `src/renderer/src/` | React UI — ADI canvas, telemetry cards, motor bars, log panel |
| Shared types | `src/shared/types.ts` | `ImuFrame`, `StatusFrame`, `HeartbeatFrame`, `DroneFlags`, etc. — imported by both main and renderer |

Data flows one way: `SerialSource`/`SimulatorSource` → `FrameParser` → `ipcMain` → `ipcRenderer` → React state.

### Frame source abstraction

`src/main/sources/IFrameSource.ts` defines the `IFrameSource` interface (extends `EventEmitter`). Both `SerialSource` and `SimulatorSource` implement it. The main process instantiates one at runtime via `gcs:set-mode` IPC — the rest of the app is unaware of which is active.

`SimulatorSource` cycles IDLE→ARMED→FLYING→IDLE, drains vbat, injects ~3% packet loss and ~1% CRC errors. Use it for all development without hardware.

### Binary protocol

Frames: `0xAA | msg_id | seq(roll) | len | payload[N] | CRC-8/MAXIM`. Max 32 bytes (NRF24 limit). Little-endian.

| ID | Name | Rate | Key fields |
|---|---|---|---|
| `0x01` | `TELEMETRY_IMU` | 50 Hz | roll/pitch/yaw (÷100 → °), gyro (÷10 → °/s), loopHz, flags bitmask |
| `0x02` | `TELEMETRY_STATUS` | 10 Hz | vbatMv, altitudeMm, motors[4] (%), rssi |
| `0x7F` | `HEARTBEAT` | 1 Hz | uptimeMs |

`FrameParser` (`src/main/parser/FrameParser.ts`) accumulates raw bytes, scans for `0xAA`, validates length ≤ 27, verifies CRC, deserialises into typed objects and emits events.

### Alert thresholds (main process)

| Condition | Action |
|---|---|
| No HEARTBEAT > 3 s | `gcs:link-status` → `'lost'`, ERR log |
| `Δseq > 1` | WARN log |
| `vbat < 14.0 V` | WARN log |
| `vbat < 13.2 V` | ERR log |
| CRC/parse error | ERR log |

### IPC channels

All channels prefixed `gcs:`. Main → renderer: `gcs:imu-frame`, `gcs:status-frame`, `gcs:heartbeat`, `gcs:log`, `gcs:link-status`. Renderer → main (invoke/handle): `gcs:list-ports`, `gcs:set-mode`, `gcs:disconnect`.

### Renderer state

`App.tsx` owns all top-level state and subscribes to all `window.gcsAPI.on*` events. Components are presentational. ADI uses `requestAnimationFrame` reading a `useRef` (not state) to avoid render bottleneck at 50 Hz.

## v1 / v2 boundary

**v1 (implemented):** Telemetry visualization, simulator, serial read-only.  
**v2 (not implemented):** `CMD_ARM` (0x10), `CMD_DISARM` (0x11), `CMD_SET_PID` (0x20), bidirectional HEARTBEAT. ARM/DISARM buttons exist in the UI but are `disabled`.
