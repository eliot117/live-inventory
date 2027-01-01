import { expect, test } from 'claude-code/testing'
import { CLAWD } from './pet-clawd'
import { POSES, isTestCommand, kindOf, petFrameSvg, petPose, petStep, poseExpires, type Pose } from './pet'

test('every one of the pet\'s animations is there, and only the pet', () => {
  expect(Object.keys(CLAWD.animations).sort()).toEqual(
    ['alert', 'dance', 'done', 'fail', 'hop', 'idle', 'idle2', 'idle3', 'juggle', 'pant', 'pant-walk', 'pant-walk-left', 'scrunch', 'sleep', 'walk', 'walk-left', 'work-dance', 'working'].sort(),
  )
  expect(Object.keys(CLAWD).sort()).toEqual(['animations', 'h', 'palette', 'w'])
})

test('each pose draws, moves from frame to frame and fits the picture limit', () => {
  const at = (p: Pose, ms: number) => petFrameSvg(p, petStep(p, ms), 75, 80, 4.5)
  for (const p of POSES) {
    const seen = new Set(Array.from({ length: 40 }, (_, i) => at(p, i * 200)))
    expect(seen.size, `${p} shows several frames`).toBeGreaterThan(2)
    for (const svg of seen) {
      expect(svg, `${p} leaves nothing for the app to play`).not.toMatch(/animation:|<animate|@keyframes|<style/)
      expect(svg.length, p).toBeLessThan(120_000)
    }
    expect(at(p, 1000), `${p} is the same every time`).toBe(at(p, 1000))
  }
})

test('a once pose stops on its last frame, and a loop runs on at its own speed', () => {
  const hop = CLAWD.animations.hop!.frames
  const length = hop.reduce((t, f) => t + f.ms, 0)
  expect(petStep('hop', 0)).toMatchObject({ frame: 0, left: hop[0]!.ms })
  expect(petStep('hop', hop[0]!.ms)).toMatchObject({ frame: 1, left: hop[1]!.ms })
  expect(petStep('hop', length * 5), 'held, with nothing more to come').toMatchObject({ frame: hop.length - 1, left: null })
  const sleep = CLAWD.animations.sleep!.frames
  const round = sleep.reduce((t, f) => t + f.ms, 0)
  expect(petStep('sleep', round + 10), 'round again').toMatchObject({ frame: 0, left: sleep[0]!.ms - 10 })
})

test('the pose follows what Claude is doing, as glowup does', () => {
  const now = 100_000
  const base = { working: false, needsYou: false }
  expect(petPose(base, now)).toBe('idle')
  expect(petPose({ ...base, working: true, kind: 'read' }, now)).toBe('walk')
  expect(petPose({ ...base, working: true, kind: 'edit' }, now)).toBe('working')
  expect(petPose({ ...base, working: true, kind: 'read', ctx: 85 }, now)).toBe('pant-walk')
  expect(petPose({ ...base, ctx: 85 }, now)).toBe('pant')
  expect(petPose({ ...base, needsYou: true, working: true }, now)).toBe('alert')
  expect(petPose({ ...base, lastTest: { passed: true, at: now - 500 } }, now)).toBe('hop')
  expect(petPose({ ...base, lastTest: { passed: false, at: now - 500 } }, now)).toBe('fail')
  expect(petPose({ ...base, compactAt: now - 500 }, now)).toBe('scrunch')
  expect(petPose({ ...base, doneAt: now - 1000 }, now)).toBe('done')
  expect(petPose({ ...base, doneAt: now - 1000, allDone: true }, now)).toBe('dance')
  expect(petPose({ ...base, agents: 3 }, now)).toBe('juggle')
  expect(petPose({ ...base, agents: 3, working: true, kind: 'agent' }, now)).toBe('work-dance')
  expect(petPose({ ...base, actAt: now - 61_000 }, now)).toBe('sleep')
  expect(poseExpires({ ...base, doneAt: now - 1000 }, now)).toBe(now + 3001)
})

test('tools and test commands are read the way glowup groups them', () => {
  expect(kindOf('Grep')).toBe('search')
  expect(kindOf('Bash')).toBe('shell')
  expect(kindOf('Agent')).toBe('agent')
  expect(isTestCommand('cd x && claude plugin test .')).toBe(true)
  expect(isTestCommand('npm test')).toBe(true)
  expect(isTestCommand('ls -la')).toBe(false)
})
