import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import ReviewCard from '../components/reviews/ReviewCard'
import ReviewCardEditor from '../components/profile/ReviewCardEditor'
import ProfileEditor from '../components/profile/ProfileEditor'
import ProfileStats from '../components/profile/ProfileStats'
import WalletPill from '../components/profile/WalletPill'
import ProfileHeading from '../components/profile/ProfileHeading'
import RecentReviews from '../components/profile/RecentReviews'
import FavouriteFilms from '../components/profile/FavouriteFilms'
import FilmSearchPicker from '../components/profile/FilmSearchPicker'
import Watchlist from '../components/profile/Watchlist'
import ProfilePet from '../components/catflix/ProfilePet'
import { getUser, getUserFilms, getUserReviews, updateMe, exportMyData, deleteMe } from '../services/users'
import useApi from '../hooks/useApi'
import { refreshSoulResonance } from '../hooks/useSoulResonance'
import { getCurrentUser, updateCurrentUser } from '../utils/currentUser'
import { getProfileStats } from '../utils/profileStats'
import { isWanted } from '../utils/watchlist'
import { canModerate } from '../utils/permissions'

const MAX_FAVOURITES = 4

// What a member can change about themselves. The server only accepts these.
const EDITABLE_FIELDS = [
  'username',
  'bio',
  'privacy',
  'followPrivacy',
  'resonance',
  'resonanceIcon',
  'feedBackground',
  'pvp',
  'allowComments',
  'memberTitle',
  'avatarUrl',
  'reviewCardBanner',
  'levelStyle',
  'showRank',
  'favouriteFilms',
  'extra',
  'push',
]

function formatJoined(isoString) {
  return new Date(isoString).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Helsinki',
  })
}

function Profile() {
  const { userId } = useParams()
  const [currentUser] = useState(getCurrentUser)

  // /account has no id in the URL: it's whoever is logged in.
  const profileId = userId ?? currentUser?._id

  const profile = useApi(() => getUser(profileId), [profileId], {
    enabled: Boolean(profileId),
  })

  if (profile.loading) {
    return (
      <section className="px-8 py-24 text-center text-white/50">
        Loading…
      </section>
    )
  }

  if (!profile.data) {
    const notFound = !profileId || profile.error?.status === 404

    return (
      <section className="mx-auto max-w-3xl px-8 py-24 text-white">
        <h1 className="text-3xl font-bold">
          {notFound ? 'Member not found' : "Couldn't load this profile"}
        </h1>
        <p className="mt-3 text-white/60">
          {notFound
            ? 'There is no member with that id.'
            : 'Something went wrong on our end. Try refreshing the page.'}
        </p>
      </section>
    )
  }

  // Follow and ban changes from the server or the buttons, merged in.
  const handleFollowChange = (state) => profile.setData((previous) => ({ ...previous, ...state }))

  // The server leaves the details out of someone else's private profile. The
  // Follow button stays, so members can still become friends, and so does
  // the Ban Hammer.
  if (profile.data.restricted) {
    return (
      <section className="mx-auto max-w-3xl px-8 py-24 text-white">
        <ProfileHeading
          name={profile.data.username}
          profileUser={profile.data}
          isOwner={false}
          onChange={handleFollowChange}
        />
        <p className="mt-3 text-white/60">
          {profile.data.privacy === 'friends'
            ? 'Only friends can see this profile. Follow each other to become friends.'
            : 'This profile is private.'}
        </p>
      </section>
    )
  }

  // Keyed by member, so leaving a profile mid-edit throws the draft away.
  return (
    <ProfileView
      key={profile.data._id}
      profileUser={profile.data}
      isOwner={profile.data._id === currentUser?._id}
      onSaved={profile.setData}
      onFollowChange={handleFollowChange}
    />
  )
}

function ProfileView({ profileUser, isOwner, onSaved, onFollowChange }) {
  const [draft, setDraft] = useState(null)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const reviewsResult = useApi(() => getUserReviews(profileUser._id), [profileUser._id])
  const filmsResult = useApi(() => getUserFilms(profileUser._id), [profileUser._id])

  // While editing, everything renders from the draft instead of the saved user.
  // This is what makes the preview live. A cleared username previews as the
  // saved one, since avatars without a picture show its first letter.
  const displayUser = draft
    ? { ...draft, username: draft.username.trim() || profileUser.username }
    : profileUser

  const startEditing = (panel) => {
    setDraft({ ...profileUser })
    setEditing(panel)
    setSaveError(null)
  }

  // From the draft as it is by then: turning push notifications on waits
  // for the browser to ask first.
  const handleDraftChange = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }))
  }

  const handleAddFavourite = (film) => {
    const current = draft.favouriteFilms || []

    if (current.length >= MAX_FAVOURITES) return
    if (current.some((existing) => existing.tmdbId === film.tmdbId)) return

    setDraft({ ...draft, favouriteFilms: [...current, film] })
  }

  const handleRemoveFavourite = (tmdbId) => {
    const current = draft.favouriteFilms || []

    setDraft({
      ...draft,
      favouriteFilms: current.filter((film) => film.tmdbId !== tmdbId),
    })
  }

  const handleSave = async () => {
    const changes = {}
    EDITABLE_FIELDS.forEach((field) => {
      changes[field] = draft[field]
    })

    setSaving(true)
    setSaveError(null)

    try {
      const saved = await updateMe(changes)
      // The like and dislike buttons read PVP from the stored login, and the
      // Notifications page its background before the feed itself has loaded.
      // The menu shows Extra by it, and Gym Kaverit's rest timer asks for a
      // push notification by `push`.
      updateCurrentUser({ pvp: saved.pvp, feedBackground: saved.feedBackground, extra: saved.extra, push: saved.push })
      // The Resonance icons around the site follow both settings.
      if (saved.resonance !== profileUser.resonance || saved.resonanceIcon !== profileUser.resonanceIcon) {
        refreshSoulResonance()
      }
      onSaved(saved)
      setDraft(null)
      setEditing(null)
    } catch (err) {
      // Keep the draft so nothing typed is lost.
      setSaveError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setDraft(null)
    setEditing(null)
    setSaveError(null)
  }

  const [dataError, setDataError] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // GDPR export: download everything the server holds as a JSON file.
  const handleExport = async () => {
    setDataError(null)
    try {
      const data = await exportMyData()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'metropolia-film-club-data.json'
      link.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setDataError(err.message)
    }
  }

  // GDPR erasure: delete the account, then log out and go home.
  const handleDelete = async () => {
    const confirmed = window.confirm(
      'Delete your account? This removes your profile, reviews and film logs for good. This cannot be undone.'
    )
    if (!confirmed) return

    setDeleting(true)
    setDataError(null)
    try {
      await deleteMe()
      localStorage.removeItem('user')
      window.location.href = '/'
    } catch (err) {
      setDataError(err.message)
      setDeleting(false)
    }
  }

  const userReviews = reviewsResult.data ?? []

  // The level comes from the server, which works it out the same way for
  // every review card. Ratings and genres come from their film list once
  // it's loaded, so films rated without a review count too.
  const stats = {
    ...getProfileStats(userReviews, filmsResult.data ?? null),
    level: profileUser.level,
    userId: profileUser._id,
    followerCount: profileUser.followerCount,
    followingCount: profileUser.followingCount,
    canOpenFollows: (profileUser.followListAccess ?? 'none') !== 'none',
  }

  const watchlist = (filmsResult.data ?? [])
    .filter(isWanted)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))

  const emptyShowcase = {
    _id: 'placeholder',
    filmTitle: 'No reviews yet',
    filmYear: new Date().getFullYear(),
    posterPath: null,
    genres: [],
    rating: null,
    text: isOwner
      ? "You haven't written a review yet. When you do, it will show up here — this is the card other members see."
      : `${profileUser.username} hasn't written a review yet.`,
    containsSpoilers: false,
    likeCount: 0,
    dislikeCount: 0,
    createdAt: new Date().toISOString(),
  }

  const showcaseReview = {
    ...(userReviews[0] || emptyShowcase),
    user: displayUser,
  }

  const buttonClasses =
    'rounded-md border border-white/20 bg-white/5 px-5 py-2 text-sm font-medium text-white transition-colors hover:border-brand-gold/60 hover:bg-white/10'

  const smallButtonClasses =
    'rounded-md border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-brand-gold/60 hover:bg-white/10'

  return (
    <section className="text-white">
      <div className="mx-auto max-w-5xl px-8 py-20">

        <div className="flex flex-col gap-10 lg:flex-row lg:items-start">

          {/* Left column: card + edit buttons only */}
          <div className="w-120 max-w-full shrink-0">
            {/* While the card is being edited, its level text stays visible as a preview. */}
            <ReviewCard review={showcaseReview} showLevel={editing === 'card'} />

            {isOwner && editing === null && (
              <div className="mt-5 flex flex-wrap gap-3">
                <button onClick={() => startEditing('card')} className={buttonClasses}>
                  Edit review card
                </button>
                <button onClick={() => startEditing('profile')} className={buttonClasses}>
                  Edit profile
                </button>
                <Link to="/resonance" className={buttonClasses}>
                  Resonance
                </Link>
                {/* Admins get the admin panel instead (it links to the
                    Banned list); moderators the Banned list. */}
                {profileUser.role === 'admin' ? (
                  <Link to="/admin" className={buttonClasses}>
                    Admin panel
                  </Link>
                ) : (
                  canModerate(profileUser) && (
                    <Link to="/banned" className={buttonClasses}>
                      Banned list
                    </Link>
                  )
                )}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <ProfileHeading
              name={displayUser.username}
              profileUser={profileUser}
              isOwner={isOwner}
              onChange={onFollowChange}
              adminLink={isOwner && profileUser.role === 'admin'}
            />
            <p className="mt-1 text-sm text-brand-gold">{displayUser.memberTitle}</p>

            {displayUser.bio && (
              <p className="mt-4 leading-relaxed text-white/70">
                {displayUser.bio}
              </p>
            )}

            <p className="mt-4 text-sm text-white/40">
              Member since {formatJoined(displayUser.joinedAt)}
            </p>
          </div>

        </div>

        {saveError && (
          <p className="mt-5 rounded-md border border-brand-red/40 bg-brand-red/10 px-4 py-3 text-sm text-white">
            {saveError}
          </p>
        )}

        {saving && (
          <p className="mt-5 text-sm text-white/50">Saving…</p>
        )}

        {/* Editors: moved out of the left column so they span the full width */}
        {isOwner && editing === 'card' && (
          <ReviewCardEditor
            draft={draft}
            onChange={handleDraftChange}
            onSave={handleSave}
            onCancel={handleCancel}
          />
        )}

        {isOwner && editing === 'profile' && (
          <ProfileEditor
            draft={draft}
            onChange={handleDraftChange}
            onSave={handleSave}
            onCancel={handleCancel}
          />
        )}

        {/* Their Catflix No Chill pet, with "Visit Pet". */}
        <ProfilePet userId={profileUser._id} isOwner={isOwner} />

        <div className="mt-14">
          {/* Their PP and P-PP in a pill on the same line as the heading. */}
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold tracking-widest text-brand-gold uppercase">
              Stats
            </h2>
            <WalletPill wallet={profileUser.wallet} />
          </div>
          <ProfileStats stats={stats} />
        </div>

        <div className="mt-12">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold tracking-widest text-brand-gold uppercase">
              Recent reviews
            </h2>

            <Link
              to={`/users/${profileUser._id}/films`}
              className={smallButtonClasses}
            >
              Show more reviews by this user
            </Link>
          </div>

          {reviewsResult.loading ? (
            <p className="text-sm text-white/40">Loading…</p>
          ) : (
            <RecentReviews
              reviews={userReviews}
              username={displayUser.username}
              isOwner={isOwner}
            />
          )}
        </div>

        <div className="mt-12">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-widest text-brand-gold uppercase">
              Favourite films
            </h2>

            {isOwner && editing === null && (
              <button
                onClick={() => startEditing('favourites')}
                className={smallButtonClasses}
              >
                Edit
              </button>
            )}
          </div>

          <FavouriteFilms
            films={displayUser.favouriteFilms}
            isOwner={isOwner}
            username={displayUser.username}
            isEditing={editing === 'favourites'}
            onRemove={handleRemoveFavourite}
          />

          {isOwner && editing === 'favourites' && (
            <FilmSearchPicker
              current={displayUser.favouriteFilms || []}
              onAdd={handleAddFavourite}
              onSave={handleSave}
              onCancel={handleCancel}
            />
          )}
        </div>

        <div className="mt-12">
          <h2 className="mb-5 text-sm font-semibold tracking-widest text-brand-gold uppercase">
            Plan to watch / rewatch
          </h2>

          {filmsResult.loading ? (
            <p className="text-sm text-white/40">Loading…</p>
          ) : (
            <Watchlist
              entries={watchlist}
              username={displayUser.username}
              isOwner={isOwner}
            />
          )}
        </div>

        {isOwner && (
          <div className="mt-14 border-t border-white/10 pt-10">
            <h2 className="mb-2 text-sm font-semibold tracking-widest text-brand-gold uppercase">
              Privacy and data
            </h2>
            <p className="mb-5 text-sm text-white/50">
              Download everything we hold about you, or delete your account for good.
              See our <Link to="/privacy" className="text-brand-gold hover:text-white">privacy policy</Link>.
            </p>

            <div className="flex flex-wrap gap-3">
              <button onClick={handleExport} className={buttonClasses}>
                Export my data
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="rounded-md border border-brand-red/40 bg-brand-red/10 px-5 py-2 text-sm font-medium text-white transition-colors hover:border-brand-red hover:bg-brand-red/20 disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete my account'}
              </button>
            </div>

            {dataError && (
              <p className="mt-4 rounded-md border border-brand-red/40 bg-brand-red/10 px-4 py-3 text-sm text-white">
                {dataError}
              </p>
            )}
          </div>
        )}

      </div>
    </section>
  )
}

export default Profile