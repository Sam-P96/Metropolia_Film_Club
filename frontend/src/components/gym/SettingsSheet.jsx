import { SUPPORT_TEXT } from '../../utils/push'
import { Segments, Sheet } from './GymParts'

// Gym Kaverit's settings: haptic feedback, and how the rest timer tells you
// rest is over (the bell, its buzz, and a push notification for when the
// page isn't in front). From the gear at the top, and in the rest timer's
// sheet during a workout.

const ON_OFF = [
  [true, 'On'],
  [false, 'Off'],
]

// Rest notifications (public/sw.js): `push` is { on (the account has them,
// with Gym Kaverit's rest timer), here (this device gets them: undefined
// until known), support (utils/push.js pushSupport), busy, error }.
function RestNotifications({ push, act }) {
  if (push.on && push.here) {
    return (
      <p className="dim sm">
        When this page isn't in front (another tab, another app such as YouTube, the phone locked), a notification tells you rest is over. Whether it buzzes and makes a sound is up
        to your phone's notification settings for Kino Kaverit.
      </p>
    )
  }
  const canAsk = push.support === 'ok'
  return (
    <div className="stack" style={{ gap: 10 }}>
      <p className="dim sm">
        {push.on
          ? "Rest notifications are on, but this device doesn't get them yet, so it can only ring and buzz while this page is in front."
          : 'This page can only ring and buzz while it’s in front. To hear and feel when rest is over from another tab or app (YouTube, say), or with the phone locked, turn on rest notifications.'}
      </p>
      {canAsk ? (
        <button type="button" className="btn" onClick={act.turnOnRestPush} disabled={push.busy}>
          {push.busy ? 'Turning on…' : push.on ? 'Turn on for this device' : 'Turn on rest notifications'}
        </button>
      ) : (
        <p className="dim sm">{SUPPORT_TEXT[push.support]}</p>
      )}
      {push.error && (
        <p className="err" role="alert">
          {push.error}
        </p>
      )}
    </div>
  )
}

export function GymSettings({ log, push, act }) {
  return (
    <>
      <div>
        <span className="lab">Ring when rest is over</span>
        <Segments
          options={[
            ['bell', 'Bell'],
            ['beep', 'Beeps'],
            ['off', 'Silent'],
          ]}
          value={log.sound}
          onChange={act.setSound}
        />
      </div>
      <div>
        <span className="lab">Buzz when rest is over</span>
        <Segments options={ON_OFF} value={log.restBuzz !== false} onChange={act.setRestBuzz} />
      </div>
      <RestNotifications push={push} act={act} />
      <div>
        <span className="lab">Haptic feedback</span>
        <Segments options={ON_OFF} value={log.haptics !== false} onChange={act.setHaptics} />
        <p className="dim sm" style={{ marginTop: 8 }}>
          A light buzz as you tap, and a stronger one as you log a set. Android phones buzz; an iPhone can only give a light tick, and only on some versions of iOS.
        </p>
      </div>
    </>
  )
}

export default function SettingsSheet({ log, push, act }) {
  return (
    <Sheet title="Settings" onClose={act.closeSheet} closeOnBackdrop>
      <GymSettings log={log} push={push} act={act} />
    </Sheet>
  )
}
