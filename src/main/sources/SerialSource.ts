import { EventEmitter } from 'events'
import type { IFrameSource } from './IFrameSource'
import { FrameParser } from '../parser/FrameParser'

export class SerialSource extends EventEmitter implements IFrameSource {
  private port: import('serialport').SerialPort | null = null
  private parser = new FrameParser()

  constructor(private readonly path: string, private readonly baudRate = 115200) {
    super()
    this.parser.on('imu-frame',    (f) => this.emit('imu-frame', f))
    this.parser.on('status-frame', (f) => this.emit('status-frame', f))
    this.parser.on('heartbeat',    (f) => this.emit('heartbeat', f))
    this.parser.on('parse-error',  (e) => this.emit('parse-error', e))
  }

  async start(): Promise<void> {
    const { SerialPort } = await import('serialport')
    this.port = new SerialPort({ path: this.path, baudRate: this.baudRate })

    this.port.on('open', () => this.emit('connected'))
    this.port.on('data', (data: Buffer) => this.parser.feed(data))
    this.port.on('error', (err: Error) => {
      this.emit('parse-error', { reason: 'bad_start', raw: [] })
      console.error('[SerialSource]', err.message)
    })
    this.port.on('close', () => this.emit('disconnected'))
  }

  stop(): void {
    this.port?.close()
    this.port = null
  }

  static async listPorts(): Promise<{ path: string; manufacturer?: string }[]> {
    const { SerialPort } = await import('serialport')
    return SerialPort.list()
  }
}
