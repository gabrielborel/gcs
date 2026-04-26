# GCS — Ground Control Station

Software de visualização de telemetria para drone FC customizado baseado em STM32F411.

```
PC (GCS)  ──USB Serial──►  Ground Bridge  ──NRF24 2.4GHz──►  Drone FC
Electron+React           STM32F411+NRF24                  STM32F411
```

## Pré-requisitos

- Node.js 20+
- npm

```bash
npm install
```

## Comandos

```bash
npm run dev          # Inicia dev server + Electron (hot reload)
npm run build        # Compila + empacota para a plataforma atual
npm run build:mac    # Gera .dmg
npm run build:win    # Gera .exe
npm run build:linux  # Gera .AppImage
```

Build intermediário vai para `out/`, instaladores finais vão para `release/`.

## Arquitetura

### Processos Electron

| Camada | Caminho | Papel |
|---|---|---|
| Main | `src/main/` | I/O serial, parser de frames, CRC, IPC, alertas |
| Preload | `src/preload/index.ts` | `contextBridge` — expõe `window.gcsAPI` ao renderer |
| Renderer | `src/renderer/src/` | UI React — ADI, cards de telemetria, barras de motor, log |
| Tipos compartilhados | `src/shared/types.ts` | `ImuFrame`, `StatusFrame`, `HeartbeatFrame`, `DroneFlags` |

### Fluxo de dados

```
SerialSource / SimulatorSource
        │
        ▼
   FrameParser  (CRC-8/MAXIM, buffer circular)
        │
        ▼
   ipcMain  ──►  ipcRenderer  ──►  React state  ──►  UI
```

### Abstração de fonte (`IFrameSource`)

O main process instancia uma fonte via IPC `gcs:set-mode`. O restante do código não sabe qual está ativa:

- **`SerialSource`** — lê a porta USB serial real
- **`SimulatorSource`** — cicla IDLE → ARMED → FLYING → IDLE, drena bateria, injeta ~3% de packet loss e ~1% de erros CRC

## Protocolo binário

Frame: `0xAA | msg_id | seq | len | payload[N] | CRC-8/MAXIM`

| ID | Nome | Taxa | Campos principais |
|---|---|---|---|
| `0x01` | `TELEMETRY_IMU` | 50 Hz | roll/pitch/yaw (÷100 → °), gyro (÷10 → °/s), loopHz, flags |
| `0x02` | `TELEMETRY_STATUS` | 10 Hz | vbatMv, altitudeMm, motors[4] (%), rssi |
| `0x7F` | `HEARTBEAT` | 1 Hz | uptimeMs |

CRC: **CRC-8/MAXIM** (poly `0x31`, RefIn/RefOut true). Calculado sobre todos os bytes do frame exceto o próprio CRC.

## Interface

```
┌─ TOOLBAR: modo · porta · [Conectar] · badges de status · link · uptime ─┐
├─ ADI ──────────┬─ TELEMETRIA ──────────────┬─ MOTORES ──────────────────┤
│ Horizonte art. │ Vbat · Altitude · Loop Hz  │ M1 M2 M3 M4 (barras + X)  │
│ roll/pitch/yaw │ RSSI · flags · ARM/DISARM* │ FL  FR  BL  BR             │
├────────────────┴───────────────────────────┴───────────────────────────┤
│ LOG: [Todos][SYS][RX][TX][WARN][ERR] · auto-scroll · [Limpar]           │
└─────────────────────────────────────────────────────────────────────────┘
```

*ARM/DISARM desabilitados em v1 (somente leitura).*

### Alertas

| Condição | Limiar | Ação |
|---|---|---|
| Bateria baixa | `vbat < 14.0 V` | WARN no log, card laranja |
| Bateria crítica | `vbat < 13.2 V` | ERR no log, card vermelho |
| Link perdido | sem HEARTBEAT > 3 s | ERR + banner "LINK PERDIDO" |
| Packet loss pontual | `Δseq > 1` | WARN no log |
| Erro CRC | qualquer frame | ERR no log |

## Roadmap

### v1 — Visualização (implementado)
- Protocolo binário completo (frames, CRC, deserialização)
- `SimulatorSource` com máquina de estados e injeção de falhas
- `SerialSource` para hardware real
- ADI (horizonte artificial em Canvas API)
- Cards de telemetria, barras de motor, painel de log com filtros
- Watchdog de heartbeat e rastreamento de packet loss

### v2 — Controle (planejado)
- Envio de `CMD_ARM` (0x10) / `CMD_DISARM` (0x11)
- Painel de PID tuning + `CMD_SET_PID` (0x20)
- HEARTBEAT bidirecional + ACK de comandos
- Firmware do Ground Bridge (STM32CubeIDE + HAL USB CDC + NRF24)

### v3 — Expansão (planejado)
- Gráficos de série temporal (roll/pitch/gyro)
- Gravação de sessão (JSON lines / CSV)
- Replay de log offline
