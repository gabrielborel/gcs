# GCS Design Specification
**Projeto:** Drone FC custom — STM32F411 Black Pill  
**Documento:** Especificação do Ground Control Station (GCS)  
**Status:** Planejamento / escopo v1 definido  
**Escopo atual:** Visualização de telemetria — controle avançado reservado para v2

---

## 1. Visão geral do sistema

```
PC (GCS software) ──USB Serial──► Ground Bridge ──NRF24 2.4GHz──► Drone FC
   Electron + React         STM32F411 Black Pill          STM32F411 Black Pill
```

| Bloco | Hardware | Responsabilidade |
|---|---|---|
| PC / GCS | Qualquer computador | Interface do operador, display de telemetria, log |
| Ground Bridge | STM32F411 Black Pill + NRF24L01+ | Relay transparente USB ↔ RF |
| Drone FC | STM32F411 Black Pill | Flight controller, telemetria, execução de comandos |

**Fluxo de dados (v1 — somente leitura):**
- Telemetria: `Drone FC → (RF) → Ground Bridge → (USB serial) → PC`
- Comandos: reservado para v2

---

## 2. Hardware do drone (referência)

| Componente | Modelo | Interface |
|---|---|---|
| MCU | STM32F411 Black Pill @ 96 MHz | — |
| IMU | ICM-42688 | SPI1, CS = PA4 |
| Barômetro | BME280 | I2C1, addr 0x76 |
| Rádio | NRF24L01+ | SPI1, CS = PB12 |
| ESCs | 4× 40A | DSHOT600, TIM1 CH1–CH4 |
| PDB | Matek Mini Hub V3 | — |
| Bateria | 4S LiPo | ADC Vbat = PB0 |

---

## 3. Protocolo de comunicação

### 3.1 Frame structure

```
 Byte 0      Byte 1     Byte 2    Byte 3     Bytes 4..4+N-1    Byte 4+N
┌──────────┬──────────┬─────────┬──────────┬─────────────────┬─────────┐
│ start    │ msg_id   │ seq     │ len      │    payload      │  CRC8   │
│ 0xAA     │ uint8    │ uint8   │ uint8    │    N bytes      │ uint8   │
└──────────┴──────────┴─────────┴──────────┴─────────────────┴─────────┘
```

| Campo | Tipo | Valor / Descrição |
|---|---|---|
| `start_byte` | `uint8` | Sempre `0xAA` — âncora de sincronização |
| `msg_id` | `uint8` | Tipo da mensagem — ver tabela 3.2 |
| `seq` | `uint8` | Contador rolling 0–255. `Δseq > 1` = packet loss |
| `len` | `uint8` | Bytes do payload (sem header e sem CRC) |
| `payload` | N bytes | Dados do frame. Máximo 27 bytes. Little-endian. |
| `crc8` | `uint8` | CRC-8/MAXIM sobre bytes `[0 .. 4+len-1]` inclusive |

**Constantes de framing:**
```ts
const FRAME_START_BYTE  = 0xAA
const FRAME_HEADER_SIZE = 4      // start + msg_id + seq + len
const FRAME_CRC_SIZE    = 1
const FRAME_MAX_PAYLOAD = 27     // 32 (NRF24 max) - 4 (header) - 1 (CRC)
const FRAME_MAX_TOTAL   = 32
```

**Algoritmo CRC-8/MAXIM (Dallas/iButton):**
```ts
// Poly: 0x31 | Init: 0x00 | RefIn: true | RefOut: true | XorOut: 0x00
function crc8Maxim(buf: Buffer, len: number): number {
  let crc = 0x00
  for (let i = 0; i < len; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x01) ? ((crc >> 1) ^ 0x8C) : (crc >> 1)
    }
  }
  return crc
}
```

---

### 3.2 Tipos de mensagem

#### Mensagens ativas em v1

| ID | Nome | Direção | Frequência | Payload (bytes) | Total (bytes) |
|---|---|---|---|---|---|
| `0x01` | `TELEMETRY_IMU` | Drone → PC | 50 Hz | 15 | 20 |
| `0x02` | `TELEMETRY_STATUS` | Drone → PC | 10 Hz | 11 | 16 |
| `0x7F` | `HEARTBEAT` | Drone → PC | 1 Hz | 4 | 9 |

#### Mensagens reservadas para v2

| ID | Nome | Direção | Descrição |
|---|---|---|---|
| `0x10` | `CMD_ARM` | PC → Drone | Magic `0xBEEF` |
| `0x11` | `CMD_DISARM` | PC → Drone | Magic `0xDEAD` |
| `0x20` | `CMD_SET_PID` | PC → Drone | Ganhos PID por eixo |

---

### 3.3 TELEMETRY_IMU — `0x01`

**Frequência:** 50 Hz | **Payload:** 15 bytes | **Frame total:** 20 bytes

| Offset | Campo | Tipo C | Tipo TS | Escala | Unidade final |
|---|---|---|---|---|---|
| 4 | `roll` | `int16_t` | `number` | ÷ 100 | graus (±180.00°) |
| 6 | `pitch` | `int16_t` | `number` | ÷ 100 | graus (±90.00°) |
| 8 | `yaw` | `int16_t` | `number` | ÷ 100 | graus (0–360.00°) |
| 10 | `gyro_x` | `int16_t` | `number` | ÷ 10 | °/s |
| 12 | `gyro_y` | `int16_t` | `number` | ÷ 10 | °/s |
| 14 | `gyro_z` | `int16_t` | `number` | ÷ 10 | °/s |
| 16 | `loop_hz` | `uint16_t` | `number` | × 1 | Hz |
| 18 | `flags` | `uint8_t` | `number` | bitmask | ver tabela flags |

**Deserialização TypeScript:**
```ts
function parseImuFrame(buf: Buffer, offset: number): ImuFrame {
  return {
    roll:    buf.readInt16LE(offset + 4)  / 100,
    pitch:   buf.readInt16LE(offset + 6)  / 100,
    yaw:     buf.readInt16LE(offset + 8)  / 100,
    gyroX:   buf.readInt16LE(offset + 10) / 10,
    gyroY:   buf.readInt16LE(offset + 12) / 10,
    gyroZ:   buf.readInt16LE(offset + 14) / 10,
    loopHz:  buf.readUInt16LE(offset + 16),
    flags:   parseFlags(buf.readUInt8(offset + 18)),
  }
}
```

**Tabela de flags (byte `flags`):**

| Bit | Máscara | Nome | Descrição |
|---|---|---|---|
| 0 | `0x01` | `armed` | 1 = drone armado |
| 1 | `0x02` | `inFlight` | 1 = em voo |
| 2 | `0x04` | `rcLost` | 1 = link de rádio perdido |
| 3 | `0x08` | `imuError` | 1 = erro de leitura IMU |
| 4 | `0x10` | `baroError` | 1 = erro de leitura barômetro |
| 5 | `0x20` | `batLow` | 1 = tensão < 3.5V/célula |
| 6–7 | `0xC0` | `flightMode` | `0b00` stabilize · `0b01` althold · `0b11` emergency |

```ts
function parseFlags(byte: number): DroneFlags {
  return {
    armed:      !!(byte & 0x01),
    inFlight:   !!(byte & 0x02),
    rcLost:     !!(byte & 0x04),
    imuError:   !!(byte & 0x08),
    baroError:  !!(byte & 0x10),
    batLow:     !!(byte & 0x20),
    flightMode: ((byte & 0xC0) >> 6) as 0 | 1 | 3,
  }
}
```

---

### 3.4 TELEMETRY_STATUS — `0x02`

**Frequência:** 10 Hz | **Payload:** 11 bytes | **Frame total:** 16 bytes

| Offset | Campo | Tipo C | Tipo TS | Unidade | Observação |
|---|---|---|---|---|---|
| 4 | `vbat` | `uint16_t` | `number` | mV | 4S cheio ≈ 16800 mV |
| 6 | `altitude` | `int32_t` | `number` | mm | BME280, ±2.147M mm |
| 10 | `motor_1` | `uint8_t` | `number` | % | FL — 0..100 |
| 11 | `motor_2` | `uint8_t` | `number` | % | FR — 0..100 |
| 12 | `motor_3` | `uint8_t` | `number` | % | BL — 0..100 |
| 13 | `motor_4` | `uint8_t` | `number` | % | BR — 0..100 |
| 14 | `rssi` | `uint8_t` | `number` | 0–255 | qualidade link NRF24 |

**Deserialização TypeScript:**
```ts
function parseStatusFrame(buf: Buffer, offset: number): StatusFrame {
  return {
    vbatMv:      buf.readUInt16LE(offset + 4),
    altitudeMm:  buf.readInt32LE(offset + 6),
    motors:      [
      buf.readUInt8(offset + 10),
      buf.readUInt8(offset + 11),
      buf.readUInt8(offset + 12),
      buf.readUInt8(offset + 13),
    ],
    rssi: buf.readUInt8(offset + 14),
  }
}
```

---

### 3.5 HEARTBEAT — `0x7F`

**Frequência:** 1 Hz | **Payload:** 4 bytes | **Frame total:** 9 bytes

| Offset | Campo | Tipo C | Tipo TS | Unidade |
|---|---|---|---|---|
| 4 | `uptime_ms` | `uint32_t` | `number` | ms desde o boot |

```ts
function parseHeartbeat(buf: Buffer, offset: number): Heartbeat {
  return { uptimeMs: buf.readUInt32LE(offset + 4) }
}
```

**Lógica de timeout:**
- GCS não recebe HEARTBEAT por > `HEARTBEAT_TIMEOUT_MS` → emite evento `'link-lost'`
- Em v1 o GCS não envia HEARTBEAT (somente leitura)

```ts
const HEARTBEAT_TIMEOUT_MS = 3000
```

---

### 3.6 Scheduling de transmissão (Drone FC)

```ts
const TX_INTERVAL_IMU_MS    = 20    //  50 Hz
const TX_INTERVAL_STATUS_MS = 100   //  10 Hz
const TX_INTERVAL_HB_MS     = 1000  //   1 Hz
```

**Budget de banda @ 250 kbps:** ~1.17 KB/s → ~4% de utilização

---

## 4. Tipos TypeScript compartilhados

> Estes tipos devem viver em `src/shared/types.ts` e ser importados tanto pelo main process quanto pelo renderer.

```ts
// src/shared/types.ts

export type FlightMode = 0 | 1 | 3  // 0=stabilize, 1=althold, 3=emergency

export interface DroneFlags {
  armed:      boolean
  inFlight:   boolean
  rcLost:     boolean
  imuError:   boolean
  baroError:  boolean
  batLow:     boolean
  flightMode: FlightMode
}

export interface ImuFrame {
  roll:    number   // graus
  pitch:   number   // graus
  yaw:     number   // graus
  gyroX:   number   // °/s
  gyroY:   number   // °/s
  gyroZ:   number   // °/s
  loopHz:  number   // Hz
  flags:   DroneFlags
}

export interface StatusFrame {
  vbatMv:     number              // mV
  altitudeMm: number              // mm
  motors:     [number, number, number, number]  // % cada
  rssi:       number              // 0–255
}

export interface Heartbeat {
  uptimeMs: number
}

export interface ParseError {
  reason: 'crc_mismatch' | 'invalid_start' | 'invalid_len' | 'timeout'
  raw?: Buffer
}

// IPC channel names — usados em ipcMain.on() e ipcRenderer.on()
export const IPC = {
  IMU_FRAME:    'imu-frame',
  STATUS_FRAME: 'status-frame',
  HEARTBEAT:    'heartbeat',
  PARSE_ERROR:  'parse-error',
  LINK_LOST:    'link-lost',
  LINK_OK:      'link-ok',
  SOURCE_MODE:  'source-mode',   // 'serial' | 'simulator'
} as const
```

---

## 5. GCS Software — v1

### 5.1 Stack tecnológica

**Electron + TypeScript + React**

| Camada | Tecnologia | Função |
|---|---|---|
| App container | Electron | Multiplataforma — macOS / Windows / Linux |
| Main process | Node.js + TypeScript | Serial, parser, CRC, alertas |
| Serial | `serialport` (npm) | Leitura da porta USB |
| Renderer | React + TypeScript | Toda a UI |
| IPC | Electron `ipcMain` / `ipcRenderer` | Dados main → renderer |
| Build | `electron-builder` | Gera `.dmg`, `.exe`, `.AppImage` |

```bash
npm install
npm run dev        # hot reload
npm run build      # instalador para plataforma atual
npm run build:mac  # .dmg
npm run build:win  # .exe
npm run build:linux # .AppImage
```

---

### 5.2 Estrutura de pastas

```
gcs/
├── src/
│   ├── shared/
│   │   └── types.ts              ← tipos e constantes IPC compartilhados
│   │
│   ├── main/                     ← Node.js / Electron main process
│   │   ├── index.ts              ← entry point, janela, IPC handlers
│   │   ├── sources/
│   │   │   ├── IFrameSource.ts   ← interface abstrata
│   │   │   ├── SerialSource.ts   ← implementação serial real
│   │   │   └── SimulatorSource.ts← implementação simulada
│   │   └── parser/
│   │       └── FrameParser.ts    ← CRC-8/MAXIM, framing, deserialização
│   │
│   └── renderer/                 ← React app (Chromium)
│       ├── index.tsx             ← entry point React
│       ├── App.tsx               ← layout principal
│       ├── components/
│       │   ├── Toolbar.tsx       ← conexão, badges, toggle simulador
│       │   ├── ADI.tsx           ← horizonte artificial (Canvas API)
│       │   ├── TelemetryCards.tsx← vbat, altitude, loop Hz, RSSI
│       │   ├── StatusFlags.tsx   ← badges armed/in_flight/rc_lost/...
│       │   ├── MotorBars.tsx     ← 4 barras verticais + diagrama X
│       │   └── LogPanel.tsx      ← log serial com filtros e cores
│       └── hooks/
│           ├── useTelemetry.ts   ← estado global dos frames recebidos
│           └── useAlerts.ts      ← limiares e geração de entradas WARN/ERR
├── package.json
├── tsconfig.json
└── electron-builder.yml
```

---

### 5.3 Abstração `IFrameSource`

```ts
// src/main/sources/IFrameSource.ts
import { EventEmitter } from 'events'
import { ImuFrame, StatusFrame, Heartbeat, ParseError } from '../../shared/types'

export interface IFrameSource extends EventEmitter {
  start(): void
  stop(): void
  on(event: 'imu-frame',    listener: (frame: ImuFrame)    => void): this
  on(event: 'status-frame', listener: (frame: StatusFrame) => void): this
  on(event: 'heartbeat',    listener: (frame: Heartbeat)   => void): this
  on(event: 'parse-error',  listener: (err: ParseError)    => void): this
  on(event: 'link-lost',    listener: ()                   => void): this
  on(event: 'link-ok',      listener: ()                   => void): this
}
```

O `index.ts` do main process instancia `SerialSource` ou `SimulatorSource` dependendo do modo selecionado, e registra os mesmos handlers em ambos os casos — o resto do código não muda.

---

### 5.4 SimulatorSource — comportamento esperado

```ts
// src/main/sources/SimulatorSource.ts
```

**Geração de dados:**

| Frame | Frequência | Comportamento |
|---|---|---|
| `TELEMETRY_IMU` | 50 Hz | roll = `8 * sin(t * 0.8)` + ruído ±0.5°; pitch = `5 * cos(t * 0.55)` + ruído ±0.3°; yaw deriva +0.18°/tick; loopHz = 997–1000 aleatorio |
| `TELEMETRY_STATUS` | 10 Hz | vbat drena linearmente de 16800 mV → 10000 mV ao longo de ~5 min; altitude = `10000 + 3000 * sin(t * 0.38)` mm em voo; motors variam ±3% em torno de 62% em voo |
| `HEARTBEAT` | 1 Hz | uptimeMs incrementa 1000 por tick |

**Máquina de estados interna do simulador:**

```ts
type SimState = 'idle' | 'armed' | 'flying' | 'landing'
```

| Estado | flags.armed | flags.inFlight | motors | altitude |
|---|---|---|---|---|
| `idle` | false | false | [0,0,0,0] | 0 |
| `armed` | true | false | [10,10,10,10] | 0 |
| `flying` | true | true | [~62%] | senoidal ~10m |
| `landing` | true | true | decrescente | cai até 0 |

Transições do simulador são disparadas via IPC pelo toggle da UI (botões Armar / Decolar / Pousar / Desarmar).

**Injeção de falhas:**

| Falha | Probabilidade por frame | Comportamento |
|---|---|---|
| Packet loss | 0.2% | `seq` salta +2 em vez de +1 |
| CRC error | 0.1% | emite `parse-error` com `reason: 'crc_mismatch'` |
| bat_low | automático | quando vbat < 14000 mV, `flags.batLow = true` |
| FAILSAFE | automático | quando vbat < 13200 mV, `flags.flightMode = 3` |

---

### 5.5 FrameParser — comportamento esperado

```ts
// src/main/parser/FrameParser.ts
```

O parser mantém um **buffer circular** interno. A cada chunk de bytes recebido do serial (ou do simulador raw), executa:

1. Append dos bytes no buffer
2. Busca por `0xAA` — descarta bytes anteriores
3. Verifica se há ao menos 4 bytes (header completo)
4. Lê `len` — verifica se há `4 + len + 1` bytes disponíveis
5. Calcula CRC sobre bytes `[0 .. 4+len-1]` — compara com byte `4+len`
6. Se CRC ok → deserializa pelo `msg_id` → emite evento tipado
7. Se CRC fail → emite `parse-error` → avança 1 byte e recomeça
8. Avança o buffer além do frame consumido

---

### 5.6 Layout da interface

```
┌─────────────────────────────────────────────────────────────────────┐
│ TOOLBAR: porta · baud · [Conectar] · [Simulador/Serial] · badges    │
├─────────────────┬─────────────────────────────┬────────────────────┤
│   ATITUDE       │   TELEMETRIA                 │   MOTORES          │
│   ADI canvas    │   Vbat (V + V/célula)        │   M1 M2 M3 M4      │
│   180×180 px    │   Altitude (m)               │   barras verticais │
│                 │   Loop Hz                    │   + diagrama X     │
│   roll / pitch  │   RSSI (%)                   │   FL FR BL BR      │
│   yaw numérico  │   badges de status           │                    │
│                 │   [ARM*] [DISARM*]           │                    │
│                 │   *desabilitados em v1        │                    │
├─────────────────┴─────────────────────────────┴────────────────────┤
│ LOG: [Todos][SYS][RX][TX][WARN][ERR] · auto-scroll · [Limpar]       │
│ (área 200px altura, scroll, entradas coloridas)                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

### 5.7 ADI (Attitude Direction Indicator)

**Implementação:** Canvas API (`<canvas>` 180×180 px, `useRef` + `useEffect`)

**Renderização a cada frame IMU:**
1. Salva contexto, aplica clip circular (raio 83 px)
2. Translada `cy = pitch * 3` pixels (pitch para cima/baixo)
3. Rotaciona `-roll` graus em torno do centro
4. Preenche metade superior com `#1b5fa8` (céu)
5. Preenche metade inferior com `#6b3d14` (terra)
6. Linha do horizonte branca na divisão
7. Linhas de referência de pitch (±10°, ±20°) em branco semitransparente
8. Restaura contexto (fora do clip) — desenha reticle fixo amarelo
9. Círculo de borda cinza

**Escala pitch:** 3 px por grau → ±30° = ±90 px (cobre o raio do ADI)

---

### 5.8 Painel de log — esquema de cores

| Tipo | Cor da borda esquerda | Badge background | Evento |
|---|---|---|---|
| `SYS` | `#888` | cinza | conexão, boot, modo |
| `RX` | `#085041` | teal | frames recebidos |
| `TX` | `#3C3489` | roxo | comandos enviados (v2) |
| `WARN` | `#633806` | âmbar | packet loss, bat_low |
| `ERR` | `#791F1F` | vermelho | CRC error, timeout, link lost |

Formato de cada linha:
```
[HH:MM:SS.mmm]  [TIPO]  mensagem
```

Highlights inline:
- `0x[0-9A-Fa-f]+` → cor info (azul)
- `\d+\.\d+°` → cor primary bold
- `seq:\d+` → opacidade 45% (metadado)

---

### 5.9 Limiares de alerta

```ts
// src/shared/types.ts — constantes de alerta
export const ALERT = {
  BAT_LOW_MV:          14000,   // 3.50 V/célula → WARN
  BAT_CRITICAL_MV:     13200,   // 3.30 V/célula → ERR
  PACKET_LOSS_WARN:    0.05,    // > 5% na janela de 100 frames → WARN
  HEARTBEAT_TIMEOUT_MS: 3000,   // sem HB por 3s → ERR + banner
} as const
```

| Condição | Limiar | Log | Ação UI |
|---|---|---|---|
| Packet loss pontual | `Δseq > 1` | `WARN` | — |
| Packet loss acumulado | > 5% / 100 frames | `WARN` | — |
| Bateria baixa | `vbatMv < 14000` | `WARN` | card vbat laranja |
| Bateria crítica | `vbatMv < 13200` | `ERR` | card vbat vermelho |
| Link perdido | sem HB por > 3 s | `ERR` | banner "LINK PERDIDO" |
| CRC inválido | qualquer frame | `ERR` | — |
| Frame inválido | start ≠ 0xAA ou len inválido | `ERR` | — |

---

## 6. Ground Bridge

### 6.1 Hardware

**MCU:** STM32F411 Black Pill — mesmo hardware do FC.

| Pin | Sinal | Destino |
|---|---|---|
| PA5 | SPI1_SCK | NRF24 SCK |
| PA6 | SPI1_MISO | NRF24 MISO |
| PA7 | SPI1_MOSI | NRF24 MOSI |
| PA4 | SPI1_CS | NRF24 CSN |
| PB10 | NRF24_CE | NRF24 CE |
| PA1 | NRF24_IRQ | NRF24 IRQ (EXTI) |
| PC13 | LED_STATUS | LED onboard |
| — | USB D+/D− | Conector USB-C nativo |

### 6.2 Papel no sistema

Relay transparente — não interpreta frames, apenas repassa bytes:

```
PC → USB CDC RX → buffer → NRF24 TX → Drone FC
Drone FC → NRF24 RX → buffer → USB CDC TX → PC
```

### 6.3 Configuração NRF24

```c
#define NRF24_CHANNEL       76
#define NRF24_PIPE_ADDR     0xE7E7E7E7E7
#define NRF24_SPEED         RF24_250KBPS
#define NRF24_DPL           true   // Dynamic Payload Length
#define NRF24_AUTO_ACK      true   // Enhanced ShockBurst
```

### 6.4 LED de status

| Padrão | Significado |
|---|---|
| Aceso fixo | USB conectado + NRF24 OK |
| Pisca 1 Hz | USB conectado, aguardando NRF24 |
| Pisca 5 Hz | Erro de inicialização NRF24 |
| Apagado | Sem alimentação |

### 6.5 Toolchain

STM32CubeIDE + HAL. Libs: `usbd_cdc`, SPI HAL, GPIO EXTI. Buffer circular para USB RX e NRF24 RX.

---

## 7. Máquina de estados do Drone FC

### 7.1 Diagrama

```
                         ┌─────────────┐
               boot OK   │             │  retorno de failsafe
           ┌────────────►│    IDLE     │◄──────────────────────┐
           │             │             │                       │
           │             └──────┬──────┘                       │
           │                    │ CMD_ARM                      │
           │                    ▼                              │
           │             ┌─────────────┐                       │
           │             │   ARMED     │── rc_lost > 3s ──────►│
           │             └──────┬──────┘                       │
           │                    │ throttle > 20% por > 500ms   │
           │                    ▼                              │
           │             ┌─────────────┐                       │
           │             │   FLYING    │── CMD_DISARM ─────────►│
           │             └──────┬──────┘                       │
           │          rc_lost   │ imu_error                    │
           │          > 1.5s    │ bat_critical                 │
           │                    ▼                              │
           │             ┌─────────────┐  altitude < 0.5m     │
           └─────────────│  FAILSAFE   │─────────────────────►─┘
                         └─────────────┘  motor cutoff
```

### 7.2 Estados

| Estado | `armed` | `inFlight` | `flightMode` | Motores |
|---|---|---|---|---|
| `IDLE` | false | false | `0` | desligados |
| `ARMED` | true | false | `0` | idle ~10% |
| `FLYING` | true | true | `0` ou `1` | PID ativo |
| `FAILSAFE` | true | true | `3` | descida controlada |

### 7.3 Sub-modos de failsafe

| Sub-modo | Gatilho | Comportamento |
|---|---|---|
| `rc_lost` | Sem RX > 1.5 s em voo | Descida −2% throttle / 100 ms até alt < 0.5 m → cutoff |
| `imu_error` | Erro IMU > 100 ms | Throttle fixo 30%, cutoff após 2 s |
| `bat_critical` | `vbat < 13.2 V` | Mesma descida do rc_lost; bloqueia novo arm até recarga |

### 7.4 Constantes do firmware FC

```c
#define TAKEOFF_THR_PCT       20
#define DESCENT_THR_PCT       40
#define DESCENT_FAST_THR_PCT  30
#define ARM_TIMEOUT_S         30
#define RC_LOST_FLYING_MS    1500
#define HEARTBEAT_TIMEOUT_MS 3000
#define BAT_LOW_MV          14000   // 3.50 V/célula
#define BAT_CRITICAL_MV     13200   // 3.30 V/célula
#define LAND_ALT_MM           500   // 0.5 m
```

---

## 8. Decisões de design

| Decisão | Escolha | Razão |
|---|---|---|
| Encoding de ângulos | `int16` × 100 | 0.01° em 2 bytes vs 4 bytes de float |
| Encoding de ganhos PID | `uint16` × 1000 | Cobre 0.000–65.535 em 2 bytes |
| Tensão em milivolts | `uint16` mV | 0.001 V sem float |
| Altitude em milímetros | `int32` mm | Margem para resolução do BME280 |
| Magic ARM/DISARM | `0xBEEF` / `0xDEAD` | Proteção contra arm acidental por frame corrompido |
| TELEMETRY em dois IDs | `0x01` + `0x02` | IMU a 50 Hz, status a 10 Hz |
| CRC | CRC-8/MAXIM | Suficiente para 27 bytes; 1 byte overhead |
| Endianness | Little-endian | Nativo STM32 |
| NRF24 speed | 250 kbps | Maior alcance; ~4% de utilização |
| GCS v1 somente leitura | Sem envio de comandos | Validar telemetria antes de adicionar controle |
| Stack GCS | Electron + TypeScript + React | Multiplataforma, UI flexível, TypeScript end-to-end |
| Abstração IFrameSource | Interface + EventEmitter | Desacopla serial e simulador — mesmo código para ambos |
| Ground Bridge | Relay transparente | Parser fica no Electron, bridge é stateless |

---

## 9. Roadmap

### v1 — Visualização (escopo atual)
- [x] Protocolo definido (frames, IDs, CRC, constantes)
- [x] Tipos TypeScript definidos (`ImuFrame`, `StatusFrame`, `DroneFlags`, `IPC`)
- [x] Máquina de estados do FC definida
- [x] Stack definida (Electron + TypeScript + React)
- [x] Ground Bridge planejado (STM32F411 Black Pill, relay transparente)
- [x] Scaffold do projeto Electron + TypeScript + React
- [x] `src/shared/types.ts` — tipos e constantes IPC
- [x] `FrameParser.ts` — CRC-8/MAXIM, buffer circular, deserialização
- [x] `IFrameSource.ts` — interface abstrata
- [x] `SimulatorSource.ts` — gerador de frames com estados e falhas
- [x] `SerialSource.ts` — integração serialport (somente leitura)
- [x] Main `index.ts` — janela, IPC handlers, instância da fonte ativa
- [x] `ADI.tsx` — horizonte artificial Canvas, roll/pitch/yaw
- [x] `TelemetryCards.tsx` — vbat, altitude, loop Hz, RSSI
- [x] `StatusFlags` — badges com lógica de cor por flag (embutido em `Toolbar.tsx`)
- [x] `MotorBars.tsx` — 4 barras verticais + diagrama X
- [x] `LogPanel.tsx` — log com filtros, cores e auto-scroll
- [x] `Toolbar.tsx` — porta, baud, conectar, toggle simulador/serial
- [x] Limiares de alerta e banner link lost (implementado em `main/index.ts`)

### v2 — Controle
- [ ] Envio de `CMD_ARM` / `CMD_DISARM` via IPC
- [ ] Painel de PID tuning + `CMD_SET_PID`
- [ ] HEARTBEAT bidirecional
- [ ] ACK de comandos
- [ ] Ground Bridge firmware (STM32CubeIDE + HAL USB CDC + NRF24 relay)

### v3 — Expansão
- [ ] Gráficos de série temporal (roll/pitch/gyro via recharts ou d3)
- [ ] Gravação de sessão em arquivo (JSON lines ou CSV)
- [ ] Modo althold
- [ ] Replay de log offline