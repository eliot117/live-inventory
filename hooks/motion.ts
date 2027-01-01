// Everything that moves in a picture moves by CSS. The app draws some pictures in sandboxed frames,
// where SVG's own <animate> does not always start, and then stays still; a CSS animation does start.
// `phased` (art.ts) reads the `animation:` shorthand written here.

/** The named steps of an animation, for a <style> in the same picture. */
export const keyframes = (name: string, steps: string) => `<style>@keyframes ${name}{${steps}}</style>`

/** The style attribute of an element that runs it over and over; `also` is set on the element too. */
export const looping = (name: string, seconds: number, timing: 'linear' | 'step-end' = 'linear', also = '') =>
  `style="${also}animation:${name} ${seconds}s ${timing} infinite"`

/** A stroke's dashes travelling along it: the offset runs from `from` to nothing. */
export const dashes = (name: string, from: number) => keyframes(name, `from{stroke-dashoffset:${from}}to{stroke-dashoffset:0}`)

/** Whole turns, about the element's own origin. */
export const TURN = keyframes('li-turn', 'to{transform:rotate(360deg)}')
