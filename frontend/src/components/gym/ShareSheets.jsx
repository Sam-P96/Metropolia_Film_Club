import { useEffect, useState } from 'react'
import { newExercises, ownExercise, startingWeight, weighted } from '../../../../shared/gym/plans.js'
import { n2, parseKg, planText, unitOf } from '../../utils/gym/logic'
import { rank } from '../../utils/gym/search'
import { getGymFriends, getPlan } from '../../services/gym'
import MemberAvatar from '../profile/MemberAvatar'
import { Icon, Sheet } from './GymParts'

// Sharing workout plans with friends (backend/utils/gym.js): picking
// workouts and friends, and opening a plan a friend shared, to accept or
// decline.

const STATUS = { new: 'Waiting for an answer', accepted: 'Accepted', declined: 'Declined' }

export function ShareSheet({ log, sheet, patch, act }) {
  const [friends, setFriends] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    getGymFriends()
      .then((answer) => live && setFriends(answer.users))
      .catch((failure) => live && setError(failure.message))
    return () => {
      live = false
    }
  }, [])

  const q = (sheet.q || '').trim()
  const list = friends ? (q ? rank(q, friends, (f) => f.username) : friends) : []
  const toggle = (key, id) => patch({ [key]: sheet[key].includes(id) ? sheet[key].filter((x) => x !== id) : [...sheet[key], id], ...(key === 'to' && { q: '' }) })
  const names = sheet.to.map((id) => friends?.find((f) => f._id === id)?.username ?? 'a friend')
  const ready = sheet.to.length && sheet.wos.length

  return (
    <Sheet title="Share workout plan" onClose={act.closeSheet}>
      <div>
        <span className="lab">What to share</span>
        <div className="chips">
          {log.workouts.map((w) => (
            <button type="button" key={w.id} className="chip" aria-pressed={sheet.wos.includes(w.id)} onClick={() => toggle('wos', w.id)}>
              {w.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="gk-friendq">Share with</label>
        <input
          className="in"
          id="gk-friendq"
          type="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck="false"
          enterKeyHint="done"
          placeholder="Search friends"
          value={sheet.q ?? ''}
          onChange={(event) => patch({ q: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (q && list[0]) toggle('to', list[0]._id)
          }}
        />
        <div role="group" aria-label="Friends" style={{ marginTop: 6, minHeight: 200 }}>
          {error && <p className="sm err">{error}</p>}
          {!friends && !error && <p className="dim sm">Finding your friends…</p>}
          {friends &&
            list.map((friend) => {
              const on = sheet.to.includes(friend._id)
              return (
                <button type="button" key={friend._id} className="li" aria-pressed={on} onClick={() => toggle('to', friend._id)}>
                  <MemberAvatar user={friend} size="sm" />
                  <span className="grow">
                    <b style={{ color: '#fff' }}>{friend.username}</b>
                    {friend.last && (
                      <>
                        <br />
                        <span className="dim sm">
                          {friend.last.workouts.join(', ')}. {STATUS[friend.last.status]}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="dot">{on && <Icon name="tick" />}</span>
                </button>
              )
            })}
          {friends && !list.length && (
            <p className="dim" style={{ padding: '12px 0' }}>
              {q ? `No friend called “${q}”.` : 'No friends yet.'} You can share with members you follow who follow you back.
            </p>
          )}
        </div>
      </div>
      <p className="dim sm">They get the exercises, sets, reps and rest times. Your weights, notes and history stay private.</p>
      {sheet.error && (
        <p className="sm err" role="alert">
          {sheet.error}
        </p>
      )}
      <button type="button" className="btn red" disabled={!ready || sheet.busy} onClick={() => act.sendShare(names)}>
        {ready ? `Send to ${sheet.to.length > 2 ? `${sheet.to.length} friends` : names.join(' and ')}` : sheet.wos.length ? 'Pick a friend' : 'Pick a workout'}
      </button>
    </Sheet>
  )
}

export function PlanSheet({ log, sheet, patch, act }) {
  const [share, setShare] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    getPlan(sheet.id)
      .then((answer) => live && setShare(answer.share))
      .catch((failure) => live && setError(failure.message))
    return () => {
      live = false
    }
  }, [sheet.id])

  if (!share) {
    return (
      <Sheet title="Workout plan" onClose={act.closeSheet} closeOnBackdrop>
        {error ? <p className="err">{error}</p> : <p className="dim">Opening the plan…</p>}
      </Sheet>
    )
  }

  const from = share.from?.username ?? 'A friend'
  const fresh = [...newExercises(log, share.workouts)].filter(([, e]) => weighted(e))
  const weightOf = (key, e) => sheet.w?.[key] ?? startingWeight(e)

  return (
    <Sheet title={`Plan from ${from}`} onClose={act.closeSheet}>
      {share.status !== 'new' && <p className="dim">You {share.status} this plan.</p>}
      {share.workouts.map((w, k) => (
        <div key={k}>
          <h3>{w.name}</h3>
          <div>
            {w.ex.map((e, j) => {
              const mine = ownExercise(log, e.name)
              return (
                <div key={j} className="li">
                  <span className="grow">
                    {e.name}
                    {mine && (
                      <>
                        <br />
                        <span className="dim sm">You have this one, so it uses yours</span>
                      </>
                    )}
                  </span>
                  <b className="num" style={{ whiteSpace: 'nowrap' }}>
                    {mine ? planText(mine) : `${e.sets}×${e.reps}${e.type === 'timed' ? 's' : ''}`}
                  </b>
                </div>
              )
            })}
          </div>
        </div>
      ))}
      {share.status === 'new' && fresh.length > 0 && (
        <div>
          <h3>Your starting weights</h3>
          <p className="dim sm">{from}&apos;s weights aren&apos;t included. These start light, so set what suits you.</p>
          {fresh.map(([key, e], i) => (
            <div key={key} className="row" style={{ marginTop: 10 }}>
              <label htmlFor={`gk-pw${i}`} className="grow" style={{ margin: 0, color: 'var(--text)', fontSize: 16 }}>
                {e.name}
              </label>
              <input
                className="in num"
                style={{ width: 92, flex: 'none' }}
                id={`gk-pw${i}`}
                inputMode="decimal"
                autoComplete="off"
                defaultValue={n2(weightOf(key, e))}
                onChange={(event) => patch({ w: { ...sheet.w, [key]: parseKg(event.target.value) } })}
              />
              <span className="dim sm" style={{ width: 56 }}>
                {unitOf(e)}
              </span>
            </div>
          ))}
        </div>
      )}
      {share.status === 'new' && (
        <>
          <p className="dim sm">You get your own copy. Change anything you like, it won&apos;t affect {from}&apos;s plan or progress.</p>
          {sheet.error && (
            <p className="sm err" role="alert">
              {sheet.error}
            </p>
          )}
          <button
            type="button"
            className="btn red"
            disabled={sheet.busy}
            onClick={() => act.acceptShare(share, Object.fromEntries(fresh.map(([key, e]) => [key, weightOf(key, e)])))}
          >
            Accept plan
          </button>
          <button type="button" className="btn" disabled={sheet.busy} onClick={() => act.declineShare(share)}>
            Decline
          </button>
        </>
      )}
    </Sheet>
  )
}
