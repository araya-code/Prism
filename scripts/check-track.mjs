// Checks one Learn course against the small-lesson rules. Usage: npx tsx scripts/check-track.mjs <trackId>
import { readFileSync } from 'node:fs'
import { validateTrack } from '../src/learn/types.ts'

const id = process.argv[2]
if (!id) { console.error('Usage: npx tsx scripts/check-track.mjs <trackId>'); process.exit(2) }
const track = JSON.parse(readFileSync(new URL(`../src/learn/tracks/${id}.json`, import.meta.url), 'utf8'))
const errors = validateTrack(track, id)
if (track.format !== 2) errors.push(`${id}: set "format": 2 on the track`)
for (const level of ['basic', 'medium']) {
  const count = track.levels[level].topics.length
  const groups = new Set(track.levels[level].topics.map(topic => topic.group)).size
  console.log(`${id} ${level}: ${count} lessons in ${groups} chapters, ${track.levels[level].interview.length} interview questions`)
}
if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s)`); process.exit(1) }
console.log('OK: the course follows every small-lesson rule.')
