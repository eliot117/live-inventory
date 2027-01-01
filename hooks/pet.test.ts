import { expect, test } from 'claude-code/testing'
import { CLAWD } from './pet-clawd'
import { POSES, isTestCommand, kindOf, petPose, petPose2Svg, poseExpires } from './pet'

test('every one of the pet\'s animations is there, and only the pet', () => {
  expect(Object.keys(CLAWD.animations).sort()).toEqual(
    ['alert', 'dance', 'done', 'fail', 'hop', 'idle', 'idle2', 'idle3', 'juggle', 'pant', 'pant-walk', 'pant-walk-left', 'scrunch', 'sleep', 'walk', 'walk-left', 'work-dance', 'working'].sort(),
  )
  expect(Object.keys(CLAWD).sort()).toEqual(['animations', 'h', 'palette', 'w'])
})

test('each pose draws, animates its frames and fits the picture limit', () => {
  for (const p of POSES) {
    const svg = petPose2Svg(p, 75, 80, 4.5)
    expect(svg, p).toMatch(/@keyframes li-[\w-]+\{[^<]*visibility:/)
    expect(svg, `${p} has no SVG timing`).not.toContain('<animate')
    expect(svg.length, p).toBeLessThan(120_000)
    expect(petPose2Svg(p, 75, 80, 4.5), `${p} is the same every time`).toBe(svg)
  }
  // Once poses stop on their last frame; loops run on.
  expect(petPose2Svg('hop', 75, 80, 4.5)).toContain('step-end 1 forwards')
  expect(petPose2Svg('idle', 75, 80, 4.5)).toContain('step-end infinite')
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
