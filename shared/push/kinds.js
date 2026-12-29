// Push notifications: the kinds a member can switch on and off one by one in
// Edit profile, once push notifications are on (backend/utils/push.js sends
// them). Each kind covers some of the site's notification types
// (backend/models/notificationModel.js), apart from Gym Kaverit's rest
// timer, which isn't a notification on the site. `on` is whether it's on
// before the member has changed it: what's about them is, news about
// everyone else mostly isn't.

export const PUSH_SECTIONS = [
  ['members', 'Reviews and members'],
  ['club', 'Club events'],
  ['points', 'Points'],
  ['games', 'Your games'],
  ['news', 'Game news'],
  ['extra', 'Kino Kaverit Extra'],
]

export const PUSH_KINDS = [
  { key: 'likes', section: 'members', label: 'Likes and dislikes on your reviews', on: true, types: ['like', 'dislike'] },
  { key: 'replies', section: 'members', label: 'Comments on your reviews and replies to your comments', on: true, types: ['reply'] },
  { key: 'follows', section: 'members', label: 'New followers', on: true, types: ['follow'] },
  { key: 'reviews', section: 'members', label: 'New reviews from members you follow', on: false, types: ['review'] },
  { key: 'trending', section: 'members', label: 'Trending reviews', on: false, types: ['trending'] },
  { key: 'cuts', section: 'members', label: 'Cuts from members you follow, and viral cuts', on: false, types: ['cut'] },
  { key: 'cutReplies', section: 'members', label: 'Replies to your cuts', on: true, types: ['cutReply'] },
  { key: 'pvp', section: 'members', label: 'Members turning PVP on', on: false, types: ['pvp'] },

  { key: 'events', section: 'club', label: 'New club events and screenings', on: true, types: ['event'] },
  { key: 'rsvps', section: 'club', label: 'Members you follow going to, or interested in, an event', on: false, types: ['eventAttending', 'eventInterested'] },

  { key: 'payout', section: 'points', label: 'The 12:00 payout', on: false, types: ['payout'] },
  { key: 'gifts', section: 'points', label: 'P-PP gifts', on: true, types: ['gift', 'adminGrant'] },
  { key: 'loans', section: 'points', label: 'Loan Shark', on: true, types: ['loanCollector', 'loanMissed', 'loanJob', 'loanRepay', 'loanRepaid', 'loanBorrowed'] },
  { key: 'siteEvents', section: 'points', label: 'Black Friday and Double Prize Weekends starting', on: true, types: ['blackFriday', 'doublePrizes'] },

  { key: 'farkle', section: 'games', label: 'Kino Farkle: challenges and your games', on: true, types: ['farkleChallenge', 'farkleTurn', 'farkleAccepted', 'farkleDeclined', 'farkleExpired', 'farkleOver'] },
  { key: 'gomoku', section: 'games', label: 'Infinite Gomoku: challenges and your games', on: true, types: ['gomokuChallenge', 'gomokuAccepted', 'gomokuDeclined', 'gomokuExpired', 'gomokuOver'] },
  {
    key: 'pool',
    section: 'games',
    label: '8 Ball Pool: challenges, your games and your bets',
    on: true,
    types: ['poolChallenge', 'poolAccepted', 'poolDeclined', 'poolExpired', 'poolOver', 'poolBetTaken', 'poolBetWon', 'poolBetLost', 'poolBetBack'],
  },
  { key: 'poolLive', section: 'games', label: '8 Ball Pool: members you follow starting a game', on: false, types: ['poolLive'] },
  { key: 'steal', section: 'games', label: 'Steal and Defend: attacks on you, and how they ended', on: true, types: ['stealAttacked', 'stealResult', 'stealFlag'] },
  { key: 'crashInvite', section: 'games', label: 'Box Office Crash: invitations to a room', on: true, types: ['crashInvite'] },
  { key: 'pickerInvite', section: 'games', label: 'Favourite Film Picker: Rank With Friends invitations', on: true, types: ['pickerInvite'] },
  { key: 'pickerDone', section: 'games', label: 'Favourite Film Picker: friends finishing a ranking', on: false, types: ['pickerDone'] },
  {
    key: 'catflix',
    section: 'games',
    label: 'Catflix No Chill: trades, gifts from cats and booster packs',
    on: true,
    types: ['tradeOffer', 'tradeCounter', 'tradeDone', 'tradeDeclined', 'tradeExpired', 'catflixGift', 'catflixStolen', 'packAward', 'footballStreak'],
  },
  { key: 'kittyRace', section: 'games', label: 'Catflix No Chill: Kitty Races to join', on: false, types: ['kittyRaceInvite'] },
  { key: 'football', section: 'games', label: 'Catflix No Chill: goals your cat’s team scores in Football Mode (at most one an hour)', on: true, types: ['footballGoal'] },
  { key: 'footballWatch', section: 'games', label: 'Catflix No Chill: someone’s watching Football Mode, to watch together (at most one an hour)', on: true, types: ['footballWatch'] },
  { key: 'quiz', section: 'games', label: 'Daily Quiz: your streak and the weekly draw', on: true, types: ['quizStreak', 'quizWinner'] },
  { key: 'goldenRush', section: 'games', label: 'Box Office Scratch: your Golden Rush', on: true, types: ['goldenRush'] },

  {
    key: 'followedResults',
    section: 'news',
    label: 'Wins and results of members you follow',
    on: false,
    types: ['farkleResult', 'gomokuResult', 'poolResult', 'scratchWin', 'doublePlay', 'crashResult', 'forrestCashOut', 'serpentCashOut', 'ruinCashOut'],
  },
  {
    key: 'bigWins',
    section: 'news',
    label: 'Jackpots and big wins anywhere on the site',
    on: false,
    types: ['scratchJackpot', 'doubleWin', 'slotTriple', 'slotJackpot', 'pokerWin', 'stealCrit', 'crashBigWin', 'forrestBigWin', 'serpentBigWin', 'ruinBigWin', 'serpentEndurance'],
  },
  { key: 'records', section: 'news', label: 'New personal bests and site records', on: false, types: ['forrestBest', 'forrestRecord', 'serpentBest', 'serpentRecord', 'ruinBest', 'ruinRecord'] },

  { key: 'gymPlans', section: 'extra', label: 'Gym Kaverit: workout plans friends share with you, and plans of yours they accept', on: true, types: ['gymShare', 'gymAccepted'] },
  { key: 'gymRest', section: 'extra', label: "Gym Kaverit: rest is over, when the page isn't open", on: true, types: [] },
  { key: 'macro', section: 'extra', label: 'Macro Log Kaverit: invitations, and members accepting yours', on: true, types: ['macroInvite', 'macroJoined'] },
]

const KIND_OF_TYPE = new Map(PUSH_KINDS.flatMap((kind) => kind.types.map((type) => [type, kind.key])))

// Which kind a notification type is, or null for one that's never pushed.
export function pushKindOf(type) {
  return KIND_OF_TYPE.get(type) ?? null
}

// A member's settings, every kind filled in: { enabled, kinds: { key: on } }.
// `saved` is what's stored, which only has the kinds they've changed.
export function pushSettings(saved) {
  const kinds = {}
  for (const kind of PUSH_KINDS) kinds[kind.key] = typeof saved?.kinds?.[kind.key] === 'boolean' ? saved.kinds[kind.key] : kind.on
  return { enabled: saved?.enabled === true, kinds }
}
