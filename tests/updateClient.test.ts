import assert from 'node:assert/strict'
import test from 'node:test'
import { AUTO_CHECK_INTERVAL_MS, shouldAutoCheck } from '../src/updateClient'

test('automatic update check runs once a day and only when switched on', () => {
  const now = 1_800_000_000_000
  assert.equal(shouldAutoCheck(false, null, now), false, 'switch off means never')
  assert.equal(shouldAutoCheck(true, null, now), true, 'never checked before')
  assert.equal(shouldAutoCheck(true, now - 60_000, now), false, 'checked a minute ago')
  assert.equal(shouldAutoCheck(true, now - AUTO_CHECK_INTERVAL_MS + 1000, now), false, 'just under a day')
  assert.equal(shouldAutoCheck(true, now - AUTO_CHECK_INTERVAL_MS, now), true, 'a day later')
  assert.equal(shouldAutoCheck(true, now + 86_400_000, now), true, 'clock moved backwards')
})
