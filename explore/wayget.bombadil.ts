import { always, eventually } from '@antithesishq/bombadil'
import { CharSet } from '@antithesishq/bombadil/actions'
import { actions, extract, weighted } from '@antithesishq/bombadil/terminal'

// exitSuccess, noReplacementChars and typeBasicInput (random Unicode and control keys).
export * from '@antithesishq/bombadil/terminal/defaults'

// The fixture in run.mjs writes this many sessions with at least one prompt.
const FIXTURE_SESSIONS = 5

const screen = extract((state) => {
  const rows: string[] = []
  for (let i = 0; i < state.grid.size.rows; i++) rows.push(state.grid.rowText(i))
  return { columns: state.grid.size.columns, rows }
})

const top = () => screen.current.rows[0] ?? ''
const status = () => screen.current.rows[screen.current.rows.length - 1] ?? ''
const anywhere = (s: string) => screen.current.rows.some((r) => r.includes(s))
// The tips box, the help box and the right-click menu draw over everything.
const overlay = () =>
  anywhere('wayget · tips') || anywhere('wayget · keys and mouse') || anywhere('Resume in new tab')

// wayget never stays off screen: after a quit or resume the loop in run.mjs
// restarts it, and every view draws the top bar.
export const topBarComesBack = always(eventually(() => top().includes('◆ wayget')).within(5, 'seconds'))

// Filters, search, done marks and views change what's listed, never the total.
export const totalIsFixtureCount = always(
  () =>
    !top().includes('◆ wayget') ||
    overlay() ||
    screen.current.columns < 60 ||
    top().includes(`  ${FIXTURE_SESSIONS} sessions`),
)

// On the board (status line starts with the resume hint), with room for all
// three panes and no overlay open, the three pane titles are drawn. View
// changes and resizes play a short scramble effect that redraws every 33 ms;
// run.mjs sets a 40 ms quiescence timeout so states are sampled after it ends.
const panesExpected = () => {
  const { columns, rows } = screen.current
  const onBoard = status().startsWith(' ↵ resume')
  return onBoard && !overlay() && columns >= 100 && rows.length >= 20
}
const panesDrawn = () => {
  const titles = screen.current.rows[1] ?? ''
  return titles.includes('╭ Projects ') && titles.includes(' · ') && titles.includes('╭ Where it left off ')
}
export const boardShowsPanes = always(() => !panesExpected() || panesDrawn())

// wayget's own keys, so exploration reaches its views more often than random
// typing would. q quits; run.mjs restarts it.
const keys = CharSet.fromLiterals(
  'j', 'k', 'g', 'G', '\t', '/', 'w', 'd', 't', 'c', 's', 'm', '?', 'x', 'e', 'n', 'p', ' ', 'R',
  '\x1b', '\r', '\x1b[A', '\x1b[B', '\x1b[C', '\x1b[D', '\x1b[5~', '\x1b[6~',
)
const size = extract((state) => state.grid.size)

export const waygetKeys = weighted([
  [20, actions(() => [{ TypeText: { CharSet: keys } }])],
  [1, actions(() => [{ TypeText: { CharSet: CharSet.fromLiterals('q') } }])],
])

export const mouse = weighted([
  [6, actions(() => [{ Click: { row: [0, size.current.rows - 1], column: [0, size.current.columns - 1] } }])],
  [2, actions(() => [{ ScrollUp: {} }])],
  [2, actions(() => [{ ScrollDown: {} }])],
])

export const resize = weighted([[1, actions(() => [{ Resize: { columns: [30, 220], rows: [8, 60] } }])]])
