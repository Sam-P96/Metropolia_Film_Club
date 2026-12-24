import { useEffect, useState } from 'react'
import SettingRow, { OnOffSwitch } from './SettingRow'
import { PUSH_KINDS, PUSH_SECTIONS, pushSettings } from '../../../../shared/push/kinds.js'
import { pushHere, pushSupport, SUPPORT_TEXT, turnOffPushHere, turnOnPushHere } from '../../utils/push'
import { sendTestPush } from '../../services/push'

// Edit profile's push notifications (backend/utils/push.js): off to start
// with. Turning them on asks this browser for permission and sets this
// device up, then every kind of notification has its own switch
// (shared/push/kinds.js). They save with the rest of the profile. The
// account's setting covers every device; each device is set up once.

const SMALL_BUTTON =
  'inline-flex min-h-9 items-center rounded-md border border-white/20 bg-white/5 px-3 text-xs font-medium text-white transition-colors hover:border-brand-gold/60 hover:bg-white/10 disabled:opacity-50'

export default function PushSettings({ push, extra, onChange }) {
  const settings = pushSettings(push)
  // This device's subscription: undefined until we know, null for none.
  const [here, setHere] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const support = pushSupport()

  useEffect(() => {
    pushHere()
      .then(setHere)
      .catch(() => setHere(null))
  }, [])

  const setUpHere = async () => {
    setBusy(true)
    setNote(null)
    try {
      setHere(await turnOnPushHere())
      return true
    } catch (error) {
      setNote({ bad: true, text: error.message })
      return false
    } finally {
      setBusy(false)
    }
  }

  const setEnabled = async (on) => {
    setNote(null)
    if (!on) return onChange({ ...settings, enabled: false })
    if (await setUpHere()) onChange({ ...settings, enabled: true })
  }

  const stopHere = async () => {
    setBusy(true)
    await turnOffPushHere()
    setHere(null)
    setBusy(false)
    setNote({ text: "This device won't get them any more. Your other devices still do." })
  }

  const test = async () => {
    setBusy(true)
    setNote(null)
    try {
      await sendTestPush(here.endpoint)
      setNote({ text: 'Sent. It should show in a moment, wherever your notifications show.' })
    } catch (error) {
      setNote({ bad: true, text: error.message })
    } finally {
      setBusy(false)
    }
  }

  const setKind = (key, on) => onChange({ ...settings, kinds: { ...settings.kinds, [key]: on } })
  const setAll = (on) => onChange({ ...settings, kinds: Object.fromEntries(PUSH_KINDS.map((kind) => [kind.key, on])) })
  const sections = PUSH_SECTIONS.filter(([section]) => section !== 'extra' || extra)

  return (
    <div className="space-y-4">
      <SettingRow
        label="Push notifications"
        description={
          settings.enabled
            ? 'Kino Kaverit sends the kinds you leave on below to your phone or computer, even when the site is closed.'
            : 'Off: nothing is sent to your phone or computer. Turn them on to pick which kinds of notification you get.'
        }
        on={settings.enabled}
        onChange={busy ? () => {} : setEnabled}
      />

      {support !== 'ok' && !here && <p className="rounded-md border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/60">{SUPPORT_TEXT[support]}</p>}

      {settings.enabled && (
        <div className="space-y-4 rounded-xl border border-white/10 bg-ink/40 p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
            {here ? (
              <>
                <span className="mr-auto">This device gets them.</span>
                <button type="button" className={SMALL_BUTTON} onClick={test} disabled={busy}>
                  Send a test
                </button>
                <button type="button" className={SMALL_BUTTON} onClick={stopHere} disabled={busy}>
                  Stop on this device
                </button>
              </>
            ) : here === null ? (
              <>
                <span className="mr-auto">This device doesn't get them yet.</span>
                {support === 'ok' && (
                  <button type="button" className={SMALL_BUTTON} onClick={setUpHere} disabled={busy}>
                    Turn on for this device
                  </button>
                )}
              </>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm font-medium text-white/70">Which kinds</p>
            <button type="button" className={SMALL_BUTTON} onClick={() => setAll(true)}>
              All on
            </button>
            <button type="button" className={SMALL_BUTTON} onClick={() => setAll(false)}>
              All off
            </button>
          </div>

          {sections.map(([section, title]) => (
            <fieldset key={section} className="space-y-2">
              <legend className="mb-1 text-xs font-semibold tracking-widest text-brand-gold uppercase">{title}</legend>
              {PUSH_KINDS.filter((kind) => kind.section === section).map((kind) => (
                <div key={kind.key} className="flex items-center justify-between gap-4">
                  <span className="text-sm text-white/70">{kind.label}</span>
                  <span className="shrink-0">
                    <OnOffSwitch on={settings.kinds[kind.key]} onChange={(on) => setKind(kind.key, on)} label={kind.label} />
                  </span>
                </div>
              ))}
            </fieldset>
          ))}
          <p className="text-xs text-white/40">Save to keep your choices.</p>
        </div>
      )}

      {note && (
        <p role="status" className={`text-xs ${note.bad ? 'text-red-300' : 'text-white/60'}`}>
          {note.text}
        </p>
      )}
    </div>
  )
}
