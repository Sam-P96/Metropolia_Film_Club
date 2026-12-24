import { Link } from 'react-router-dom'
import MemberAvatar from '../profile/MemberAvatar'
import { timeAgo } from '../../utils/timeAgo'

// Gym Kaverit's notifications (backend/utils/gym.js): a friend shared their
// workout plan with you (gymShare), or a friend added the plan you shared
// to theirs (gymAccepted). `item.plan`: { _id, status (new, accepted or
// declined), workouts (their names) }. View plan opens it in Gym Kaverit.

const BUTTON = 'inline-flex min-h-11 items-center rounded-xl bg-brand-gold px-4 font-bold text-[#1a1300] transition hover:bg-white'

const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

function Dumbbell() {
  return (
    <span className="flex size-6 items-center justify-center rounded-md bg-[#C7253E] text-white" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
      </svg>
    </span>
  )
}

export default function GymShareNotice({ item }) {
  const friend = item.actors[0]
  const plan = item.plan
  const workouts = plan.workouts.length === 1 ? `the workout ${plan.workouts[0]}` : `${plan.workouts.length} workouts: ${listed(plan.workouts)}`
  const name = friend ? (
    <Link to={`/users/${friend._id}`} className="font-semibold hover:text-brand-gold">
      {friend.username}
    </Link>
  ) : (
    'A friend'
  )

  return (
    <article className="relative overflow-hidden rounded-2xl border-2 border-[#C7253E]/60 bg-[linear-gradient(150deg,#2a0d14_0%,#1a1024_55%,#14151d_100%)] p-5 shadow-xl shadow-black/40 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Dumbbell />
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Kino Kaverit Extra: Gym Kaverit</h2>
        <span className="text-xs text-white/50">{timeAgo(item.at)}</span>
      </div>
      <div className="flex items-start gap-4">
        {friend && (
          <Link to={`/users/${friend._id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}>
            <MemberAvatar user={friend} size="lg" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          {item.type === 'gymShare' ? (
            <>
              <p className="text-lg text-white">
                {name} shared their workout plan with you, {workouts}.
              </p>
              {plan.status === 'new' && (
                <Link to={`/extra/gym-kaverit?plan=${plan._id}`} className={`${BUTTON} mt-3`}>
                  View plan
                </Link>
              )}
              {plan.status === 'accepted' && <p className="mt-2 text-sm text-white/60">You added it to your workouts.</p>}
              {plan.status === 'declined' && <p className="mt-2 text-sm text-white/60">You declined it.</p>}
            </>
          ) : (
            <p className="text-lg text-white">
              {name} added the plan you shared to their workouts, {workouts}.
            </p>
          )}
        </div>
      </div>
    </article>
  )
}
