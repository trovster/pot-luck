import { CLOTHS } from './sim/Cloths.ts'
import type { Cloth } from './sim/Cloths.ts'
import { GAMES } from './sim/Rules.ts'
import type { Kind } from './sim/Rules.ts'
import { LEVELS } from './sim/Shots.ts'
import type { Level } from './sim/Shots.ts'

const NS = 'pot-luck:'
const read = (key: string) => { try { return localStorage.getItem(NS + key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(NS + key, value) } catch { /* Storage may be full or switched off. */ } }

/** Who's playing: the computer, somebody else on this device, or nobody. */
export type Who = Level | 'friend' | 'nobody'
export const PLAYERS: readonly Who[] = [...LEVELS, 'friend', 'nobody']
export const readWho = (): Who => PLAYERS.find(l => l === read('who')) ?? 'easy'
export const saveWho = (who: Who) => write('who', who)
export const readKind = (): Kind => GAMES.find(g => g.id === read('rules'))?.id ?? 'uk'
export const saveKind = (kind: Kind) => write('rules', kind)
export const readCloth = (): Cloth => CLOTHS.find(c => c.id === read('cloth')) ?? CLOTHS[0]
export const saveCloth = (cloth: Cloth) => write('cloth', cloth.id)
export const readCrazy = () => read('crazy') === '1'
export const saveCrazy = (crazy: boolean) => write('crazy', crazy ? '1' : '0')
export const readMuted = () => read('muted') === '1'
export const saveMuted = (muted: boolean) => write('muted', muted ? '1' : '0')
