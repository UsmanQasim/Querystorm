/** The simulator side of the AI text format: open text as a board, copy the board as text or a flowchart. */
import { parseDesign, toMermaid, writeDesign, designLink } from './ai/dsl'
import { useApp, useSim } from './store'

const copy = (text: string, ok: string) => {
  const toast = useApp.getState().showToast
  navigator.clipboard?.writeText(text).then(() => toast(ok), () => toast('Could not reach the clipboard'))
}

/** Open Querystorm text on the board. Returns the parser's warnings. */
export function openDesignText(text: string): string[] {
  const { design, warnings } = parseDesign(text)
  if (!design.nodes.length) return warnings.length ? warnings : ['Nothing to open: no components found']
  const s = useApp.getState()
  s.setProvider(design.provider)
  s.loadGraph(design, { title: design.title })
  useApp.setState({ past: [] })
  return warnings
}

export function copyDesignText() {
  const s = useApp.getState()
  copy(writeDesign({ title: s.title, nodes: s.nodes, edges: s.edges }), 'Design copied as text. Paste it into any AI assistant.')
}

export function copyDesignTextLink() {
  const s = useApp.getState()
  copy(designLink(`${location.origin}${location.pathname}`, writeDesign({ title: s.title, nodes: s.nodes, edges: s.edges })), 'Readable link copied')
}

export function copyMermaid() {
  const s = useApp.getState()
  const res = useSim.getState().result ?? undefined
  copy('```mermaid\n' + toMermaid({ nodes: s.nodes, edges: s.edges }, res) + '\n```', 'Flowchart copied as Mermaid')
}
