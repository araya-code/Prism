import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { TRACK_IDS, validateTrack, type Track } from '../src/learn/types'

const dir = new URL('../src/learn/tracks/', import.meta.url)
const files = readdirSync(dir).filter(name => name.endsWith('.json'))

test('the Learn catalog includes all ten courses', () => {
  assert.deepEqual(files.slice().sort(), TRACK_IDS.map(id => `${id}.json`).sort())
})

for (const name of files) {
  test(`Learn track ${name} is complete and well-formed`, () => {
    const track = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as Track
    assert.deepEqual(validateTrack(track, name.replace(/\.json$/, '')), [])
    if (track.format !== 2) {
      assert.equal(track.levels.basic.topics.length, 12)
      assert.equal(track.levels.medium.topics.length, 10)
    }
    assert.equal(track.levels.basic.interview.length, 10)
    assert.equal(track.levels.medium.interview.length, 10)
  })
}
