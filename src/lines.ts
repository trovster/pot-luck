/** Every remark, by what has just happened. The excuses are the point. */
export const LINES = {
  first: ['Loser buys the crisps.', 'No feet on the table.', 'Whose chalk is this?'],
  miss: ['Somebody moved the table.', 'The chalk was damp.', 'I was going for the other one.', 'The light was in my eyes.', 'It’s this cue.', 'I was leaving it for later.', 'Somebody coughed.', 'That’s the slope.'],
  rattle: ['It was in, then it wasn’t.', 'The pocket flinched.', 'They’ve made those smaller.', 'It changed its mind.'],
  white: ['It was following its friend.', 'Technically, I potted something.', 'The white’s had enough.'],
  wrong: ['They all look the same from here.', 'I was being friendly.', 'I thought we were sharing.'],
  air: ['I was testing the cushions.', 'That was a warning.', 'It’s a tactical nothing.'],
  break: ['Nicely spread out. Like jam.', 'Everybody mingle.'],
  pot: ['Never in doubt.', 'Meant every inch of that.', 'Chalk it up.', 'That one listened.'],
  double: ['Two for one. Like Tuesdays.', 'Buy one, get one.'],
  fluke: ['Exactly as planned.', 'Look surprised later.', 'Nobody ask which one I meant.'],
  theirPot: ['They’ve done this before.', 'Jammy.', 'Clap politely.'],
  theirMiss: ['Say “unlucky”. Don’t smile.', 'Unlucky. Hah.', 'The table’s on your side.'],
  theirFoul: ['They’ll blame the chalk.', 'That’s a foul. Be gracious.'],
  onBlack: ['On the black. No pressure.', 'It can see you coming.'],
  nothing: ['There isn’t one. Hit it and look confident.', 'Nothing on. Aim, and hope.'],
  spot: ['The 9 wants to go again.'],
  rerack: ['The black, off the break. Start again.'],
  won: ['Do try to be modest.', 'Put that on the slate.', 'Quick, before they ask for best of three.'],
  early: ['You potted the black. They’re buying you nothing.', 'Right ball. Wrong time.'],
  friends: ['Shake hands. Nicely.', 'One of you is buying.'],
  practice: ['All of them. And nobody saw.', 'Now do it with somebody watching.'],
} as const
export type When = keyof typeof LINES
/** The ones that are excuses. */
export const EXCUSES: readonly When[] = ['miss', 'rattle', 'white', 'wrong', 'air']

const last = new Map<When, string>()
/** Something to say, and never the same thing twice running. */
export function remark(when: When, random: () => number = Math.random): string {
  const all: readonly string[] = LINES[when], others = all.length > 1 ? all.filter(l => l !== last.get(when)) : all, line = others[Math.floor(random() * others.length)]!
  last.set(when, line)
  return line
}
/** Somebody else's excuse, told back to them. */
export const toldBack = (excuse: string) => excuse.replace(/\bmy\b/g, 'your').replace(/\bI was\b/g, 'You were').replace(/\bI thought\b/g, 'You thought').replace(/\bI potted\b/g, 'you potted')
/** The button that starts another, which has heard it before. */
export const again = (games: number) => games >= 3 ? 'You said that an hour ago.' : 'One more game'
