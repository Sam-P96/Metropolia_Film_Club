import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Suspense, lazy, useEffect, useState } from 'react';
import { LOGIN_EXPIRED_EVENT } from './utils/currentUser';
import { pageTitle } from './utils/pageTitles';
import { keepPushInStep } from './utils/push';
import useCurrentUser from './hooks/useCurrentUser';
import ScrollToTop from './components/ScrollToTop'
import NavigationBar from './components/NavigationBar'
import Footer from './components/Footer'
import Home from './pages/Home'
import StealAlert from "./components/steal/StealAlert";
import HazeFilter from "./components/cosmetics/HazeFilter";
import StoneFilters from "./components/stoneNames/StoneFilters";
import "./components/cosmetics/cosmetics.css";
import PageLoading from "./components/PageLoading";

// Every page but Home loads the first time it's opened, as a file of its
// own, instead of all of them in one big file before anything shows. Home
// comes with the site, since nearly everyone lands there first. While a
// page loads, PageLoading shows (the <Suspense> round the routes).
const About = lazy(() => import("./pages/About"));
const Signup = lazy(() => import("./pages/Signup"));
const Login = lazy(() => import("./pages/Login"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ClubEvents = lazy(() => import("./pages/ClubEvents"));
const Profile = lazy(() => import("./pages/Profile"));
const UserFilmList = lazy(() => import("./pages/UserFilmList"));
const ReviewDetail = lazy(() => import("./pages/ReviewDetail"));
const FilmDetail = lazy(() => import("./pages/FilmDetail"));
const FilmBrowser = lazy(() => import("./pages/FilmBrowser"));
const MovieReviews = lazy(() => import("./pages/MovieReviews"));
const FilmReviews = lazy(() => import("./pages/FilmReviews"));
const WriteReview = lazy(() => import("./pages/WriteReview"));
const AllEvents = lazy(() => import("./pages/AllEvents"));
const CreateEvent = lazy(() => import("./pages/CreateEvent"));
const EventDetail = lazy(() => import("./pages/EventDetail"));
const EditEvent = lazy(() => import("./pages/EditEvent"));
const PlanToWatchAll = lazy(() => import("./pages/PlanToWatchAll"));
const Members = lazy(() => import("./pages/Members"));
const SearchResults = lazy(() => import("./pages/SearchResults"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Feed = lazy(() => import("./pages/Feed"));
const CutDetail = lazy(() => import("./pages/CutDetail"));
const FollowList = lazy(() => import("./pages/FollowList"));
const BannedList = lazy(() => import("./pages/BannedList"));
const SecretPfp = lazy(() => import("./pages/SecretPfp"));
const FarkleMatch = lazy(() => import("./pages/FarkleMatch"));
const FarkleLobby = lazy(() => import("./pages/FarkleLobby"));
const Games = lazy(() => import("./pages/Games"));
const ScratchGame = lazy(() => import("./pages/ScratchGame"));
const DoubleOrNothing = lazy(() => import("./pages/DoubleOrNothing"));
const SlotMachine = lazy(() => import("./pages/SlotMachine"));
const Wallet = lazy(() => import("./pages/Wallet"));
const Resonance = lazy(() => import("./pages/Resonance"));
const ResonanceCompare = lazy(() => import("./pages/ResonanceCompare"));
const SecretResonance = lazy(() => import("./pages/SecretResonance"));
const SecretLoanShark = lazy(() => import("./pages/SecretLoanShark"));
const SecretIndex = lazy(() => import("./pages/SecretIndex"));
const StealAndDefend = lazy(() => import("./pages/StealAndDefend"));
const StealHub = lazy(() => import("./pages/StealHub"));
const StealShop = lazy(() => import("./pages/StealShop"));
const StealMarket = lazy(() => import("./pages/StealMarket"));
const StealAttack = lazy(() => import("./pages/StealAttack"));
const StealAdmin = lazy(() => import("./pages/StealAdmin"));
const Poker = lazy(() => import("./pages/Poker"));
const PokerTable = lazy(() => import("./pages/PokerTable"));
const LoanShark = lazy(() => import("./pages/LoanShark"));
const BlackMarket = lazy(() => import("./pages/BlackMarket"));
const BlackMarketDev = lazy(() => import("./pages/BlackMarketDev"));
const GomokuLobby = lazy(() => import("./pages/GomokuLobby"));
const GomokuMatch = lazy(() => import("./pages/GomokuMatch"));
const GomokuLocal = lazy(() => import("./pages/GomokuLocal"));
const GomokuShop = lazy(() => import("./pages/GomokuShop"));
const GomokuClanker = lazy(() => import("./pages/GomokuClanker"));
const GomokuClankerPP = lazy(() => import("./pages/GomokuClankerPP"));
const PoolLobby = lazy(() => import("./pages/PoolLobby"));
const PoolClanker = lazy(() => import("./pages/PoolClanker"));
const PoolMatch = lazy(() => import("./pages/PoolMatch"));
const PoolShop = lazy(() => import("./pages/PoolShop"));
const Crash = lazy(() => import("./pages/Crash"));
const ForrestBounce = lazy(() => import("./pages/ForrestBounce"));
const ForrestPlay = lazy(() => import("./pages/ForrestPlay"));
const WormholeSerpent = lazy(() => import("./pages/WormholeSerpent"));
const WormholeSerpentPlay = lazy(() => import("./pages/WormholeSerpentPlay"));
const FilmPicker = lazy(() => import("./pages/FilmPicker"));
const AdminMcu = lazy(() => import("./pages/AdminMcu"));
const AdminEvents = lazy(() => import("./pages/AdminEvents"));
const FilmPickerPlay = lazy(() => import("./pages/FilmPickerPlay"));
const FilmPickerCompare = lazy(() => import("./pages/FilmPickerCompare"));
const FilmPickerFriends = lazy(() => import("./pages/FilmPickerFriends"));
const FilmPickerFriendsNew = lazy(() => import("./pages/FilmPickerFriendsNew"));
const Catflix = lazy(() => import("./pages/Catflix"));
const AllCats = lazy(() => import("./pages/AllCats"));
const LordGangOrca = lazy(() => import("./pages/LordGangOrca"));
const DailyQuiz = lazy(() => import("./pages/DailyQuiz"));
const QuizQuestions = lazy(() => import("./pages/QuizQuestions"));
const AdminPanel = lazy(() => import("./pages/AdminPanel"));
const PetForge = lazy(() => import("./pages/PetForge"));
const Extra = lazy(() => import("./pages/Extra"));
const GymKaverit = lazy(() => import("./pages/GymKaverit"));
const MacroLogKaverit = lazy(() => import("./pages/MacroLogKaverit"));
const NotFound = lazy(() => import("./pages/NotFound"));

// Infinite Gomoku's developer tool: only in the Vite dev server. A
// production build replaces import.meta.env.DEV with false, so the page
// isn't even in it.
const GomokuDev = import.meta.env.DEV ? lazy(() => import("./pages/GomokuDev")) : null;


//ALWAYS KEEP IN MIND, WE WANT A CARD BASE LAYOUT
function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const user = JSON.parse(localStorage.getItem("user"));
    return user && user.token ? true : false;
  })

  // The server turned down an expired login (see services/api.js).
  useEffect(() => {
    const loggedOut = () => setIsAuthenticated(false)
    window.addEventListener(LOGIN_EXPIRED_EVENT, loggedOut)
    return () => window.removeEventListener(LOGIN_EXPIRED_EVENT, loggedOut)
  }, [])

  // Where to go once logged in: back to the page that asked for a login
  // (e.g. "Write a review"), otherwise home.
  const location = useLocation()
  const afterLogin = location.state?.from ?? '/'

  // Each page's name in the browser tab (utils/pageTitles.js).
  useEffect(() => {
    document.title = pageTitle(location.pathname)
  }, [location.pathname])

  // Push notifications (public/sw.js): tapping one with the site open opens
  // its page here, and one that arrives while you're looking at the site
  // comes to the page instead, as a "kk-push" event (Gym Kaverit listens).
  // A listener that cancels it has it covered; one with a reply port (Gym
  // Kaverit's rest timer) hears whether one did, and shows if not.
  const navigate = useNavigate()
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (event) => {
      const data = event.data || {}
      if (data.type === 'push-open' && typeof data.url === 'string' && data.url.startsWith('/')) navigate(data.url)
      if (data.type === 'push') {
        const covered = !window.dispatchEvent(new CustomEvent('kk-push', { detail: data.push || {}, cancelable: true }))
        event.ports?.[0]?.postMessage({ covered })
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [navigate])

  // A browser can renew its push subscription by itself: the server gets
  // this device's current one each visit.
  const currentUser = useCurrentUser()
  const pushOn = isAuthenticated && Boolean(currentUser?.push?.enabled)
  useEffect(() => {
    if (pushOn) keepPushInStep()
  }, [pushOn])

  // Gym Kaverit's and Macro Log Kaverit's tabs sit at the bottom of the
  // screen, where the footer would be.
  const footer = !['/extra/gym-kaverit', '/extra/macro-log-kaverit'].some((path) => location.pathname.startsWith(path))

  return (
    <div className="flex min-h-screen flex-col">
      <ScrollToTop />
      {/* The Black Market cosmetics' heat haze shimmer, and the Infinity
          Stone names' liquid, smoke and water, defined once. */}
      <HazeFilter />
      <StoneFilters />
      <NavigationBar
        isAuthenticated={isAuthenticated}
        setIsAuthenticated={setIsAuthenticated}
      />

      <main className="flex-1">
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<Home isAuthenticated={isAuthenticated} />} />
            <Route path="/about" element={<About isAuthenticated={isAuthenticated} />} />
            <Route path="/club_events" element={<ClubEvents isAuthenticated={isAuthenticated} />} />
            <Route path="/signup" element={
              isAuthenticated ? (<Navigate to="/" />) : (<Signup setIsAuthenticated={setIsAuthenticated} />)
            } />
            <Route path="/login" element={
              isAuthenticated ? (<Navigate to={afterLogin} />) : (<Login setIsAuthenticated={setIsAuthenticated} />)
            } />
            <Route path="/account" element={
              isAuthenticated ? (<Profile />) : (<Navigate to="/login" />)
            } />
            {/* "Forgot password?" on the login page, then choosing the new one
                once a moderator or admin approves. */}
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/search" element={<SearchResults />} />
            <Route path="/privacy" element={<Privacy />} />
            {/* Not linked from anywhere on purpose. */}
            <Route path="/SECRETpfp" element={<SecretPfp isAuthenticated={isAuthenticated} />} />
            {/* Moderators and admins only (the server checks): the icon in
                the Resonance page's heading links here for them. */}
            <Route path="/SECRETresonance" element={
              isAuthenticated ? (<SecretResonance />) : (<Navigate to="/login" state={{ from: '/SECRETresonance' }} />)
            } />
            {/* Any two members' ratings side by side, from a pair's score
                on /SECRETresonance (moderators and admins: the server checks). */}
            <Route path="/SECRETresonance/:userA/:userB" element={
              isAuthenticated ? (<ResonanceCompare />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Every SECRET page, for admins (the admin panel lists them
                too). Anyone else sees nothing. */}
            {/* The admin panel, for admins (the server checks): an admin's
                name on their own profile links here. Not in the nav. */}
            <Route path="/admin" element={
              isAuthenticated ? (<AdminPanel />) : (<Navigate to="/login" state={{ from: '/admin' }} />)
            } />
            {/* Favourite Film Picker's MCU list, for admins (the server checks). */}
            <Route path="/admin/mcu" element={
              isAuthenticated ? (<AdminMcu />) : (<Navigate to="/login" state={{ from: '/admin/mcu' }} />)
            } />
            {/* The Admin Event Page: events and the games' numbers, for admins (the server checks). */}
            <Route path="/admin/events" element={
              isAuthenticated ? (<AdminEvents />) : (<Navigate to="/login" state={{ from: '/admin/events' }} />)
            } />
            {/* Pet Forge: the admin panel's pet maker. */}
            <Route path="/admin/pet-forge" element={
              isAuthenticated ? (<PetForge />) : (<Navigate to="/login" state={{ from: '/admin/pet-forge' }} />)
            } />
            <Route path="/SECRET" element={
              isAuthenticated ? (<SecretIndex />) : (<Navigate to="/login" state={{ from: '/SECRET' }} />)
            } />
            {/* Admins only (the server checks): who King Loan Shark's jobs can
                pick. Not linked from anywhere on purpose. */}
            <Route path="/SECRETloanshark" element={
              isAuthenticated ? (<SecretLoanShark />) : (<Navigate to="/login" state={{ from: '/SECRETloanshark' }} />)
            } />
            <Route path="/members" element={<Members />} />
            {/* Resonance: everyone's taste match with you. Reached from the
                home page's Resonance slide, your profile and Members. */}
            <Route path="/resonance" element={
              isAuthenticated ? (<Resonance />) : (<Navigate to="/login" state={{ from: '/resonance' }} />)
            } />
            {/* Every film you and one member have both rated, side by side:
                the score on their Resonance card links here. */}
            <Route path="/resonance/:userId" element={
              isAuthenticated ? (<ResonanceCompare />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/users/:userId" element={<Profile />} />
            <Route path="/users/:userId/followers" element={<FollowList key="followers" kind="followers" />} />
            <Route path="/users/:userId/following" element={<FollowList key="following" kind="following" />} />
            <Route path="/banned" element={
              isAuthenticated ? (<BannedList />) : (<Navigate to="/login" state={{ from: '/banned' }} />)
            } />
            {/* A cut and its replies, where Feed links to a reply go. */}
            <Route path="/cuts/:cutId" element={<CutDetail isAuthenticated={isAuthenticated} />} />
            <Route path="/feed" element={
              isAuthenticated ? (<Feed />) : (<Navigate to="/login" state={{ from: '/feed' }} />)
            } />

            {/* The Daily Quiz (also on the home page's first slide), and the
                queue of questions for moderators and admins (the server checks). */}
            <Route path="/daily-quiz" element={
              isAuthenticated ? (<DailyQuiz />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/daily-quiz/questions" element={
              isAuthenticated ? (<QuizQuestions />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Games, from the nav. Anyone can see what there is; playing is
                for points, so the games themselves need a login, and come
                back to the same page after it (links from notifications). */}
            <Route path="/games" element={<Games />} />
            <Route path="/games/farkle" element={
              isAuthenticated ? (<FarkleLobby />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/farkle/bot" element={
              isAuthenticated ? (<FarkleMatch />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/farkle/:matchId" element={
              isAuthenticated ? (<FarkleMatch />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Infinite Gomoku: its page (Play For Fun, Play For PP, Shop),
                two players on one device, vs Clanker, the shop, and a game
                between members. The developer tool only exists in development. */}
            <Route path="/games/gomoku" element={
              isAuthenticated ? (<GomokuLobby />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/gomoku/local" element={
              isAuthenticated ? (<GomokuLocal />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/gomoku/clanker/pp" element={
              isAuthenticated ? (<GomokuClankerPP />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/gomoku/clanker" element={
              isAuthenticated ? (<GomokuClanker />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/gomoku/shop" element={
              isAuthenticated ? (<GomokuShop />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {GomokuDev && (
              <Route path="/games/gomoku/dev" element={
                isAuthenticated ? (<Suspense fallback={null}><GomokuDev /></Suspense>) : (<Navigate to="/login" state={{ from: location.pathname }} />)
              } />
            )}
            <Route path="/games/gomoku/:matchId" element={
              isAuthenticated ? (<GomokuMatch />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* 8 Ball Pool: its page, vs Clanker, the shop (cues), and a game
                between members (theirs, or one they're watching). */}
            <Route path="/games/pool" element={
              isAuthenticated ? (<PoolLobby />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/pool/clanker" element={
              isAuthenticated ? (<PoolClanker />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Lord Gang Orca: begging, his questions and his favours. */}
            <Route path="/games/lord-gang-orca" element={
              isAuthenticated ? (<LordGangOrca />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Crash: the lobby and the rooms, one page. */}
            <Route path="/games/crash" element={
              isAuthenticated ? (<Crash />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Forrest Bounce: bounce for fruit, cash the best runs out. */}
            <Route path="/games/forrest-bounce" element={
              isAuthenticated ? (<ForrestBounce />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* The game itself, on a screen that doesn't scroll. */}
            <Route path="/games/forrest-bounce/play" element={
              isAuthenticated ? (<ForrestPlay />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Favourite Film Picker: rank your films two at a time. */}
            <Route path="/games/favourite-film-picker" element={
              isAuthenticated ? (<FilmPicker />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/favourite-film-picker/play/:mode" element={
              isAuthenticated ? (<FilmPickerPlay />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/favourite-film-picker/compare" element={
              isAuthenticated ? (<FilmPickerCompare />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Rank With Friends: make a ranking, one ranking, and ranking it. */}
            <Route path="/games/favourite-film-picker/friends/new" element={
              isAuthenticated ? (<FilmPickerFriendsNew />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/favourite-film-picker/friends/:groupId" element={
              isAuthenticated ? (<FilmPickerFriends />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/favourite-film-picker/friends/:groupId/play" element={
              isAuthenticated ? (<FilmPickerPlay />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Wormhole Serpent: grow the longest serpent, cash the best runs out. */}
            <Route path="/games/wormhole-serpent" element={
              isAuthenticated ? (<WormholeSerpent />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* The game itself, on a screen that doesn't scroll. */}
            <Route path="/games/wormhole-serpent/play" element={
              isAuthenticated ? (<WormholeSerpentPlay />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Endurance Mode: no red orbs, the longest serpent takes the pot. */}
            <Route path="/games/wormhole-serpent/endurance" element={
              isAuthenticated ? (<WormholeSerpentPlay key="endurance" endurance />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/pool/shop" element={
              isAuthenticated ? (<PoolShop />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/pool/:matchId" element={
              isAuthenticated ? (<PoolMatch />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Catflix No Chill: the pet game, its own page in a frame (pages/Catflix.jsx). */}
            <Route path="/games/catflix" element={
              isAuthenticated ? (<Catflix />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Catflix No Chill's All Spell Cards, from the shop's Show All Skins (pages/AllCats.jsx). */}
            <Route path="/AllCats" element={
              isAuthenticated ? (<AllCats />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/scratch" element={
              isAuthenticated ? (<ScratchGame />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/slots" element={
              isAuthenticated ? (<SlotMachine />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/double-or-nothing" element={
              isAuthenticated ? (<DoubleOrNothing />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Steal and Defend: the intro, the hub, the shop, the market and
                trades, one attack (its quiz, then its result), and admins'
                flags and Ban List (the server checks who's an admin). */}
            <Route path="/games/steal-and-defend" element={
              isAuthenticated ? (<StealAndDefend />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/steal-and-defend/play" element={
              isAuthenticated ? (<StealHub />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/steal-and-defend/shop" element={
              isAuthenticated ? (<StealShop />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/steal-and-defend/market" element={
              isAuthenticated ? (<StealMarket />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/steal-and-defend/attacks/:attackId" element={
              isAuthenticated ? (<StealAttack />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/steal-and-defend/admin" element={
              isAuthenticated ? (<StealAdmin />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Kino Poker: the intro, then the one table (played live, over
                the socket: backend/games/poker/live.js). */}
            <Route path="/games/poker" element={
              isAuthenticated ? (<Poker />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/poker/table" element={
              isAuthenticated ? (<PokerTable />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* Loan Shark: King Loan Shark, and members lending to each other. */}
            <Route path="/games/loan-shark" element={
              isAuthenticated ? (<LoanShark />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            {/* The Black Market, from the Loan Shark page: cosmetics for P-PP.
                Its developer test tool is for admins (the server checks). */}
            <Route path="/games/loan-shark/black-market" element={
              isAuthenticated ? (<BlackMarket />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/games/loan-shark/black-market/dev" element={
              isAuthenticated ? (<BlackMarketDev />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/users/:userId/films" element={<UserFilmList />} />
            <Route path="/reviews/:reviewId" element={<ReviewDetail isAuthenticated={isAuthenticated} />} />
            <Route path="/movie_reviews" element={<MovieReviews />} />

            {/* film routes — one route per path, all using :tmdbId */}
            <Route path="/films" element={<FilmBrowser />} />
            <Route
              path="/films/:tmdbId"
              element={<FilmDetail isAuthenticated={isAuthenticated} />}
            />
            <Route
              path="/films/:tmdbId/review"
              element={isAuthenticated ? <WriteReview /> : <Navigate to="/login" />}
            />
            <Route path="/films/:tmdbId/reviews" element={<FilmReviews />} />
            <Route path="/club_events/all" element={<AllEvents />} />
            <Route path="/club_events/plan_to_watch" element={<PlanToWatchAll />} />
            <Route path="/club_events/new" element={<CreateEvent />} />
            <Route
              path="/club_events/:eventId"
              element={<EventDetail isAuthenticated={isAuthenticated} />}
            />
            <Route path="/club_events/:eventId/edit" element={<EditEvent />} />
            {/* Kino Kaverit Extra, for members who turn it on in Edit
                profile (the server checks): its apps, Gym Kaverit, and
                Macro Log Kaverit, only for admins and the members they
                invite. */}
            <Route path="/extra" element={
              isAuthenticated ? (<Extra />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/extra/gym-kaverit" element={
              isAuthenticated ? (<GymKaverit />) : (<Navigate to="/login" state={{ from: location.pathname + location.search }} />)
            } />
            <Route path="/extra/macro-log-kaverit" element={
              isAuthenticated ? (<MacroLogKaverit />) : (<Navigate to="/login" state={{ from: location.pathname }} />)
            } />
            <Route path="/wallet" element={
              isAuthenticated ? (<Wallet />) : (<Navigate to="/login" state={{ from: '/wallet' }} />)
            } />
            {/* Any other address: "Page not found", with the way back. */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>

      {/* Steal and Defend's "you're being attacked" alert, on any page. */}
      {isAuthenticated && <StealAlert />}

      {footer && <Footer />}
    </div>
  )
}

export default App