import assert from 'node:assert/strict'
import test from 'node:test'
import { demoEmail, demoPassword, demoRoles, signIn } from '../src/demo-auth.ts'

test('all eight demo accounts map to their own role', () => {
  for (const role of demoRoles) {
    assert.deepEqual(signIn(`  ${demoEmail(role).toUpperCase()}  `, demoPassword, {}), { ok: true, role })
  }
})

test('the fifth failed attempt locks only the matching demo email', () => {
  const email = demoEmail('Doctor')
  let attempts = {}
  for (let index = 1; index <= 5; index++) {
    const result = signIn(email, 'incorrect', attempts)
    assert.equal(result.ok, false)
    attempts = result.attempts
    assert.equal(attempts[email], index)
  }
  assert.match(signIn(email, demoPassword, attempts).message, /Too many failed attempts/)
  assert.equal(signIn(demoEmail('Nurse'), demoPassword, attempts).ok, true)
  assert.equal(signIn(email, demoPassword, {}).ok, true)
})

test('unknown emails do not sign into the demo', () => {
  assert.equal(signIn('unknown@example.com', demoPassword, {}).ok, false)
})
