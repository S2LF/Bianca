import { FL_PORT } from '../../shared/fl.ts'

let access: Promise<MIDIAccess> | null = null
const find = (a: MIDIAccess): MIDIOutput | undefined => [...a.outputs.values()].find((p) => p.state === 'connected' && (p.name ?? '').toLowerCase().includes(FL_PORT.toLowerCase()))

/** Port virtuel vers FL Studio, s'il existe. */
export async function flPort(): Promise<MIDIOutput | undefined> {
  access ??= navigator.requestMIDIAccess({ sysex: true })
  try { return find(await access) } catch { access = null; return undefined }
}
/** Renvoie false si le port n'existe pas. */
export async function sendToFl(bytes: number[]): Promise<boolean> {
  const port = await flPort()
  if (!port) return false
  await port.open()
  port.send(bytes)
  return true
}
