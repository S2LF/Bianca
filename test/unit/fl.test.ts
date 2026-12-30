import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { FlStudio } from '../../src/main/fl-studio.ts'
import { flPattern } from '../../src/shared/fl.ts'
import { GRIDS } from '../../src/shared/drums.ts'
import type { Idea } from '../../src/shared/types.ts'

const idea: Idea = { id: '1', name: 'Été', mood: '', kind: 'Batterie', key: '', bpm: 124, fav: false, createdAt: '', notes: [], grid: GRIDS.find((g) => g.name === 'House')!.grid }
const script = await readFile(new URL('../../src/main/fl/device_Bianca.py', import.meta.url), 'utf8')

test('installation du script, et mise à jour repérée', async () => {
  const docs = await mkdtemp(join(tmpdir(), 'été-')), fl = new FlStudio(docs, script), dir = join(docs, 'Image-Line', 'FL Studio', 'Settings')
  assert.equal(await fl.install(), 'sans-fl')
  await mkdir(dir, { recursive: true })
  assert.equal(await fl.status(), 'à-installer'); assert.equal(await fl.install(), 'ok'); assert.equal(await fl.status(), 'ok')
  await writeFile(join(dir, 'Hardware', 'Bianca', 'device_Bianca.py'), '# ancienne version')
  assert.equal(await fl.status(), 'à-installer')
  assert.match(script, /^# name=Bianca\r?\n/); assert.match(script, /^[\x00-\x7f]*$/)
})
test('le message pour FL reste un SysEx valide, même avec des accents', () => {
  const m = flPattern(idea)
  assert.deepEqual([m[0], m.at(-1)], [0xf0, 0xf7]); assert.ok(m.slice(1, -1).every((x) => x >= 0 && x < 128))
  assert.equal(JSON.parse(String.fromCharCode(...m.slice(4, -1))).name, 'Été')
})
test('le script FL se comporte bien dans un faux FL Studio', (t) => {
  const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0)
  if (!python) return t.skip('Python absent')
  const r = spawnSync(python, [new URL('../fl/test_device.py', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')], { encoding: 'utf8', env: { ...process.env, BIANCA_SYSEX: JSON.stringify(flPattern(idea)) } })
  assert.equal(r.status, 0, r.stderr)
})
