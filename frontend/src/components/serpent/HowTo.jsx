import { BACK_SHARE, ENDURANCE, SERPENT, payoutFor, speedText } from '../../../../shared/serpent/rules.js'

const Dot = ({ color }) => (
  <span aria-hidden="true" className="inline-block size-[0.75em] shrink-0 rounded-full align-[-0.05em]" style={{ background: color, boxShadow: `0 0 0.5em ${color}` }} />
)

// The orbs, in a line: on the game's menu (sized to the stage) and in the
// How to Play box.
export function OrbLegend({ className = '' }) {
  return (
    <div className={`flex flex-wrap justify-center text-white/85 ${className}`}>
      <span className="inline-flex items-center gap-[0.4em]">
        <Dot color="#ffd23f" /> grow
      </span>
      <span className="inline-flex items-center gap-[0.4em]">
        <Dot color="#4cc9ff" /> 3 s safe from chasers
      </span>
      <span className="inline-flex items-center gap-[0.4em]">
        <Dot color="#ff3b4e" /> avoid
      </span>
    </div>
  )
}

// The rules, as a list: the How to Play box on the start page.
export function HowToList({ className = '' }) {
  return (
    <ul className={`flex list-disc flex-col gap-1.5 pl-5 text-[#ece6ff]/85 ${className}`}>
      <li>
        Steer with the <b>arrow keys</b> or <b>WASD</b>, or the arrows under the game: left and right on the left, up and down on the right. You only ever move in straight
        lines, and you can&apos;t turn straight back on yourself.
      </li>
      <li>
        <b>Hold</b> the arrow you&apos;re heading in (key or button) to go <b>30% faster</b> than your current speed, for as long as you hold it.
        Chasers don&apos;t speed up with you.
      </li>
      <li>
        The edges are wormholes: leave one side and you come out the other. Chasers can&apos;t use them: they hit the wall and curve back toward you.
      </li>
      <li>
        <Dot color="#ffd23f" /> <b>Yellow orb:</b> a white orb joins your tail and you get faster. Every yellow orb also drops a sleeping red orb.
      </li>
      <li>
        <Dot color="#ff3b4e" /> <b>Red orb:</b> touch a sleeping one and the run is over. Biting your own tail ends it too.
      </li>
      <li>
        From the 16th yellow orb, every one you eat wakes the oldest red orb into a <b>chaser</b> (sometimes two, and soon always two; after that, every yellow orb drops more and more sleeping red orbs). A chaser that catches your head ends
        the run; one that hits your tail dies and takes a tail orb with it. Chasers pull sleeping red orbs near them their way; any moving red orb (a chaser, or one being pulled) that crashes into another red orb destroys both.
      </li>
      <li>
        <Dot color="#4cc9ff" /> <b>Blue orb:</b> each yellow orb has a 10% chance of bringing one. Eat it and your arrow head turns blue: for 3 seconds
        red orbs can&apos;t hurt you. Any red orb (sleeping or chasing) that touches your head or tail is destroyed: no shortening, no death. Biting your own tail still counts.
      </li>
      <li>Space or P pauses. Switching away from the tab pauses too.</li>
    </ul>
  )
}

// Endurance Mode's rules, as a list: the How to Play box.
export function EnduranceList({ className = '' }) {
  const per = ENDURANCE.entry + ENDURANCE.houseMatch
  return (
    <ul className={`flex list-disc flex-col gap-1.5 pl-5 text-[#ece6ff]/85 ${className}`}>
      <li>
        The same serpent, with <b>no red orbs</b> (and no blue ones): a run ends when you bite your own tail, or after {ENDURANCE.minutes} minutes.
      </li>
      <li>
        Every run costs <b>{ENDURANCE.entry.toLocaleString('en-US')} PP</b> (PP first, then P-PP), and the house adds {ENDURANCE.houseMatch.toLocaleString('en-US')} PP more:
        each run puts {per.toLocaleString('en-US')} PP in the pot, however many people play.
      </li>
      <li>
        The <b>longest serpent</b> takes the whole pot, in P-PP. Your best run is the one that counts. Tied lengths go to whoever got there sooner.
      </li>
      <li>
        The pot pays out every {ENDURANCE.roundDays / 7} weeks, on a <b>Monday at 12:00</b>. Then a new round starts. {ENDURANCE.playsPerDay} runs a day, from 12:00.
      </li>
      <li>See the round&apos;s standings with the Endurance toggle on Longest serpents. Every member hears who won.</li>
    </ul>
  )
}

// What a run pays, in a line.
export function PayLine({ className = '' }) {
  return (
    <p className={className}>
      You&apos;re paid on your <b>top speed</b> (the SPEED at the top, without holding to speed up) × your <b>longest length</b> × {BACK_SHARE} × your
      bet. Top speed {speedText(18)}× and longest length 12 on a 100 PP bet: {speedText(18)} × 12 × {BACK_SHARE} × 100 = {payoutFor(100, 12, 18)} PP.
      Bets {SERPENT.bets[0]} to {SERPENT.maxBet} PP.
    </p>
  )
}
