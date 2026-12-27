/** They are all open. `edge` is for the cushions. */
export const CLOTHS = [
  { id: 'green', name: 'Championship green', color: '#16895d' },
  { id: 'blue', name: 'Championship blue', color: '#1f7fc0' },
  { id: 'red', name: 'Red', color: '#8f1f2c' },
  { id: 'lilac', name: 'Lilac', color: '#a08cc8' },
  { id: 'steel', name: 'Steel grey', color: '#7c8794' },
  { id: 'charcoal', name: 'Charcoal', color: '#3a3e45' },
] as const
export type Cloth = (typeof CLOTHS)[number]
export const RED = '#d3202c', YELLOW = '#f6c11f', WHITE = '#fff8ea', INK = '#17181e'
/** 1 to 9, and which ones are striped. */
export const NUMBERS = ['#f2b81f', '#1f4fb4', '#d3202c', '#5a2d91', '#ee6a1f', '#127a49', '#7a1a22', '#17181e', '#f2b81f']
/** The outline of every ball. It has to show up on every cloth. */
export const RIM = '#fffaf0'
export const colorOf = (kind: 'uk' | 'nine', id: number) => !id ? WHITE : kind === 'nine' ? NUMBERS[id - 1]! : id === 8 ? INK : id < 8 ? RED : YELLOW
