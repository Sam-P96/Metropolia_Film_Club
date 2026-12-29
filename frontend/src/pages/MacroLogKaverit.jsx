import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../components/macro/macro.css'
import { MEALS, themeOf } from '../../../shared/macro/log.js'
import useCurrentUser from '../hooks/useCurrentUser'
import useMacroLog from '../hooks/useMacroLog'
import { updateMe } from '../services/users'
import { acceptMacroInvite, declineMacroInvite, deleteMacroData, exportMacro } from '../services/macro'
import { updateCurrentUser } from '../utils/currentUser'
import { buzz, buzzTap, setHaptics } from '../utils/extra/haptics'
import {
  EXTRAS,
  K,
  LISTS,
  LOWEST,
  KIND_LETTER,
  energy,
  entry,
  filled,
  goalOf,
  gramsOf,
  library,
  look,
  nowMeal,
  num,
  plus,
  press,
  r1,
  r2,
  r3,
  solve,
  suggestGoal,
  today,
  uid,
  valueOf,
} from '../utils/macro/logic'
import { Icon } from '../components/macro/MacroParts'
import DiaryView from '../components/macro/DiaryView'
import FoodsView from '../components/macro/FoodsView'
import ProgressView from '../components/macro/ProgressView'
import SettingsView from '../components/macro/SettingsView'
import { AddSheet, AmountSheet, QuickSheet } from '../components/macro/AddSheets'
import { FoodSheet, JsonSheet, SetSheet, ViewSheet } from '../components/macro/LibrarySheets'
import { readPasted, templateText } from '../utils/macro/json'
import { DeleteSheet, GoalSheet, MealMenuSheet, WeightSheet } from '../components/macro/OtherSheets'
import { AgreeGate, ExtraGate, InvitedGate, RemovedGate } from '../components/macro/Gates'
import NotFound from './NotFound'

// Macro Log Kaverit, a Kino Kaverit Extra food diary, only for admins and
// the members they invite (backend/utils/macro.js): log what you eat
// against a daily goal of calories, carbs, fat and protein, save your own
// foods, meals and recipes (and share them if you like), work out amounts
// on its calculator, and chart calories and weight. Everyone else finds
// nothing at its address. A React port of
// shared/prototype/Macro Log Kaverit prototype.html.

const TABS = [
  ['diary', 'Diary', 'book'],
  ['foods', 'Foods', 'food'],
  ['progress', 'Progress', 'line'],
  ['settings', 'Settings', 'tune'],
]

const startView = () => ({ tab: 'diary', day: today(), lib: 'foods', find: '', range: 30, allW: false })

// An entry or a meal's food as a fresh copy, for another day or list.
const bare = (e) => {
  const copy = structuredClone(e)
  delete copy.m
  copy.id = uid()
  return copy
}

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// The message at the bottom, over any open sheet (a popover is in the top
// layer, like the sheets, and the newest is on top).
function Toast({ toast, onUndo }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    try {
      if (el.matches(':popover-open')) el.hidePopover()
      el.showPopover()
    } catch {
      // No popovers in this browser: it shows on the page instead.
    }
  }, [toast])
  return (
    <div ref={ref} popover="manual" className={`toast ${toast.undo ? '' : 'plain'}`} role="status">
      <span>{toast.text}</span>
      {toast.undo && (
        <button type="button" onClick={onUndo}>
          Undo
        </button>
      )}
    </div>
  )
}

export default function MacroLogKaverit() {
  const user = useCurrentUser()
  const me = user?._id
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const showToast = useCallback((text, undo = null) => {
    clearTimeout(toastTimer.current)
    setToast({ text, undo, at: Date.now() })
    toastTimer.current = setTimeout(() => setToast(null), undo ? 7000 : 2600)
  }, [])
  const macro = useMacroLog(me, showToast)
  const { status, log, days, shared, change, restore, reach, reload, forgetAll } = macro
  const [view, setView] = useState(startView)
  const [sheet, setSheet] = useState(null)
  const sheets = useRef(0)
  const [gate, setGate] = useState({ busy: false, error: null })

  const lib = useMemo(() => (log ? library(log, me, days, shared) : null), [log, me, days, shared])

  // Their own switch for the buzz, as it was left.
  useEffect(() => {
    if (log) setHaptics(log.haptics)
  }, [log])

  // The day they're on, and the one before (for copying), from the server
  // if it's further back than the page opened with.
  useEffect(() => {
    if (status === 'ready') reach(plus(view.day, -1))
  }, [status, view.day, reach])

  // Nobody who can't use it learns its name from the tab either.
  useEffect(() => {
    if (status === 'not-found') document.title = 'Page Not Found · Kino Kaverit'
  }, [status])

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  const dayOf = (date) => days[date] ?? []
  const at = (m, date) => dayOf(date).filter((e) => e.m === m)
  const loaded = (date) => Boolean(macro.from) && date >= macro.from

  const open = (next) => setSheet({ ...next, seq: ++sheets.current })
  const patch = (changes) => setSheet((current) => current && { ...current, ...changes })
  const close = () => setSheet((current) => current?.back ?? null)
  const fail = (message) => {
    patch({ err: message })
    buzz('warn')
    return false
  }

  const pushTo = (date, list, m) =>
    change((draft) => {
      draft.day(date).push(...list.map((e) => ({ ...bare(e), m })))
    })

  // The sheet before an amount (or quick add), for the next food: the
  // search, emptied, counting what's been added; or the diary.
  const toAdd = (d, n) => {
    const b = d.back
    if (b?.k === 'add') setSheet({ ...b, n: (b.n || 0) + n, q: '' })
    else setSheet(null)
  }

  const amtSheet = (s, mode, o = {}) => {
    const { e, ...rest } = o
    const [g, pn, q] = e ? [e.g, e.pn, e.q] : lib.usual(s)
    const p = pn ? s.portions.findIndex((x) => x[0] === pn) : -1
    return { k: 'amt', mode, s: { ...s, o: undefined }, p, q: r3(p < 0 ? g : q), fresh: true, meal: nowMeal(), ...rest }
  }
  const addSheet = (meal, more = {}) => ({ k: 'add', meal, q: '', f: 'all', n: 0, ...more })
  const foodDraft = (o, more = {}) => ({
    k: 'food',
    auto: !o,
    id: o?.id,
    name: o?.name || '',
    brand: o?.brand || '',
    unit: o?.unit || 'g',
    pn: o?.portions[0]?.[0] || '',
    pg: o?.portions[0] ? r2(o.portions[0][1]) : '',
    // The sheet shows one portion: any others (Add One By Json can give a
    // food several) are kept as they are.
    rest: o?.portions.slice(1) ?? [],
    pub: Boolean(o?.pub),
    kc: o ? r2(o.per.k) : '',
    ...Object.fromEntries(['c', 'f', 'p', 'b', 's', 'a', 'l'].map((k) => [k, o?.per[k] != null ? r2(o.per[k]) : ''])),
    ...more,
  })
  const setDraft = (kind, o, more = {}) => ({
    k: 'set',
    kind,
    id: o?.id,
    name: o?.name || '',
    items: structuredClone(o?.items || []),
    pub: Boolean(o?.pub),
    servings: o?.servings || (kind === 'recipe' ? 4 : 1),
    weight: o?.weight || '',
    note: o?.note || '',
    ...more,
  })
  const goalDraft = () => {
    const p = log.profile || {}
    const g = goalOf(log.goals, today())
    return {
      k: 'goal',
      mode: 'calc',
      age: p.age || '',
      h: p.h || '',
      w: p.w || '',
      sex: p.sex || null,
      act: p.act || 0,
      aim: p.aim || 0,
      kc: g ? String(g.k) : '',
      c: g?.c || 50,
      f: g?.f || 30,
      p: g?.p || 20,
    }
  }

  // Food dropped straight in with +: into the meal or recipe being made, or
  // the diary, staying in the search for the next one.
  const drop = (list, name) => {
    const d = sheet
    buzz('add')
    if (d.back) {
      setSheet({ ...d.back, items: [...d.back.items, ...list.map(bare)] })
      return
    }
    pushTo(view.day, list, d.meal)
    patch({ n: d.n + 1, q: '' })
    showToast(`${name} added`)
  }

  const setTab = (tab) => {
    setView((v) => ({ ...v, tab, find: '' }))
    window.scrollTo(0, 0)
  }

  const act = {
    tab: setTab,
    close,
    patch,
    setView: (changes) => setView((v) => ({ ...v, ...changes })),

    // ---------- The diary ----------
    day: (by) => setView((v) => ({ ...v, day: plus(v.day, by) })),
    pickDay: (day) => day && setView((v) => ({ ...v, day })),
    copyDay: () => {
      const before = change((draft) => {
        draft.day(view.day).push(...dayOf(plus(view.day, -1)).map((e) => ({ ...structuredClone(e), id: uid() })))
      })
      buzz('add')
      showToast('Day copied', before)
    },
    mealMenu: (meal) => open({ k: 'mm', meal }),
    copyMeal: () => {
      const m = sheet.meal
      const before = pushTo(view.day, at(m, plus(view.day, -1)), m)
      setSheet(null)
      buzz('add')
      showToast(`${MEALS[m]} copied`, before)
    },
    asMeal: () => open(setDraft('meal', null, { items: at(sheet.meal, view.day).map(bare) })),
    clearMeal: () => {
      const m = sheet.meal
      const before = change((draft) =>
        draft.setDay(
          view.day,
          dayOf(view.day).filter((e) => e.m !== m)
        )
      )
      setSheet(null)
      buzz('remove')
      showToast(`${MEALS[m]} cleared`, before)
    },
    add: (meal) => open(addSheet(meal)),
    edit: (e) => {
      if (e.per) open(amtSheet(e, 'edit', { e, eid: e.id, meal: e.m }))
      else open({ k: 'quick', eid: e.id, name: e.name, meal: e.m, ...Object.fromEntries(['c', 'f', 'p'].map((k) => [k, e.n[k] ? r1(e.n[k]) : ''])), kc: r1(e.n.k) })
    },

    // ---------- Adding ----------
    openItem: (s) => {
      const d = sheet
      if (s.kind === 'meal') open({ k: 'view', key: s.key, meal: d.meal, into: Boolean(d.back), back: d })
      else open(amtSheet(s, d.back ? 'item' : 'add', { meal: d.meal, idx: -1, back: d }))
    },
    openRecent: (e) => {
      const d = sheet
      const now = lib.get(e.key)
      open(amtSheet(now?.per ? now : { ...e, m: undefined }, d.back ? 'item' : 'add', { e, meal: d.meal, idx: -1, back: d }))
    },
    fast: (s) => drop(s.kind === 'meal' ? s.items : [entry(s, ...lib.usual(s))], s.name),
    fastRecent: (e) => drop([e], e.name),
    unit: (p) => {
      const d = sheet
      const g = gramsOf(d)
      patch({ p, q: p < 0 ? r1(g) : '1', fresh: true, err: null })
    },
    key: (k) => setSheet((d) => ({ ...d, ...press(d, k), err: null })),
    amtSave: () => {
      const d = sheet
      const g = gramsOf(d)
      if (solve(d.q) == null) return fail('That divides by 0.')
      if (!g) return fail('Enter an amount.')
      if (g > 10000) return fail("That's over 10 kg. Check the amount.")
      const e = entry(d.s, g, d.p < 0 ? null : d.s.portions[d.p][0], valueOf(d.q))
      if (d.mode === 'edit') {
        change((draft) => {
          const list = draft.day(view.day)
          const i = list.findIndex((x) => x.id === d.eid)
          if (i < 0) return false
          list[i] = { ...e, id: d.eid, m: d.meal }
        })
        buzz('save')
        setSheet(null)
      } else if (d.mode === 'item') {
        const set = d.idx >= 0 ? d.back : d.back.back
        const items = [...set.items]
        if (d.idx >= 0) items[d.idx] = e
        else items.push(e)
        buzz('add')
        setSheet({ ...set, items })
      } else {
        pushTo(view.day, [e], d.meal)
        buzz('add')
        if (d.back?.k === 'add') toAdd(d, 1)
        else {
          setSheet(null)
          setTab('diary')
        }
        showToast(`${e.name} added`)
      }
    },
    remove: () => {
      const id = sheet.eid
      const gone = dayOf(view.day).find((x) => x.id === id)
      const before = change((draft) =>
        draft.setDay(
          view.day,
          dayOf(view.day).filter((x) => x.id !== id)
        )
      )
      setSheet(null)
      buzz('remove')
      if (gone) showToast(`${gone.name} removed`, before)
    },
    quick: () => open({ k: 'quick', auto: true, name: '', kc: '', c: '', f: '', p: '', meal: sheet.meal, back: sheet }),
    quickField: (k, value) =>
      setSheet((d) => {
        const next = { ...d, [k]: value, err: null }
        if (k === 'kc') next.auto = String(value).trim() === ''
        else if (next.auto) next.kc = ['c', 'f', 'p'].some((x) => filled(next[x])) ? String(Math.round(energy(next))) : ''
        return next
      }),
    quickSave: () => {
      const d = sheet
      const k = num(d.kc)
      if (!k) return fail('Enter the calories.')
      if (k > 10000) return fail('Check the calories.')
      const e = { id: d.eid || uid(), m: d.meal, name: d.name.trim() || 'Quick add', per: null, n: { k, c: num(d.c), f: num(d.f), p: num(d.p) } }
      if (d.eid) {
        change((draft) => {
          const list = draft.day(view.day)
          const i = list.findIndex((x) => x.id === d.eid)
          if (i < 0) return false
          list[i] = e
        })
        buzz('save')
        setSheet(null)
      } else {
        change((draft) => {
          draft.day(view.day).push(e)
        })
        buzz('add')
        toAdd(d, 1)
        showToast(`${e.name} added`)
      }
    },

    // ---------- Foods, meals and recipes ----------
    newItem: (kind, name = '') => {
      const back = sheet
      open(kind === 'food' ? foodDraft(null, { back, name }) : setDraft(kind, null, { back }))
    },
    libEdit: (s) => open(s.kind === 'food' ? foodDraft(s.o) : setDraft(s.kind, s.o)),
    // Add One By Json: sharing starts off, as it does for one made by hand.
    jsonAdd: (kind) => open({ k: 'json', kind, text: '', pub: false, err: null }),
    jsonTemplate: () => {
      const { kind } = sheet
      const text = templateText(kind)
      navigator.clipboard
        .writeText(text)
        .then(() => showToast('Template copied'))
        .catch(() => {
          // No clipboard (an old browser, or not allowed): put it in the box to copy from.
          patch({ text, err: null })
          showToast("Couldn't copy it, so the template is in the box")
        })
    },
    jsonSave: () => {
      const d = sheet
      const plural = `${d.kind}s`
      const { items, error } = readPasted(d.kind, d.text, { have: log[plural].length })
      if (error) return fail(error)
      const before = change((draft) => {
        draft.log[plural].push(...items.map((o) => ({ id: uid(), ...o, pub: d.pub })))
      })
      buzz('save')
      setSheet(null)
      setView((v) => ({ ...v, tab: 'foods', lib: plural, find: '' }))
      const what = items.length === 1 ? items[0].name : `${items.length} ${plural}`
      showToast(`${what} added${d.pub ? ' and shared' : ''}`, before)
    },
    view: (s) => open({ k: 'view', key: s.key, meal: nowMeal() }),
    viewAdd: () => {
      const d = sheet
      const s = lib.get(d.key)
      if (!s) return
      if (d.into) {
        const set = d.back.back
        buzz('add')
        setSheet({ ...set, items: [...set.items, ...s.items.map(bare)] })
        return
      }
      if (s.kind === 'meal') {
        const day = d.back ? view.day : today()
        pushTo(day, s.items, d.meal)
        buzz('add')
        if (d.back) toAdd(d, 1)
        else {
          setSheet(null)
          setView((v) => ({ ...v, day, tab: 'diary', find: '' }))
          window.scrollTo(0, 0)
        }
        showToast(`${s.name} added`)
      } else {
        setView((v) => ({ ...v, day: today() }))
        open(amtSheet(s, 'add', { back: d }))
      }
    },
    logIt: () => {
      const d = sheet
      const s = lib.get(`${d.k === 'food' ? 'f' : KIND_LETTER[d.kind]}:${me}:${d.id}`)
      if (!s) return
      setView((v) => ({ ...v, day: today() }))
      if (s.kind === 'meal') open({ k: 'view', key: s.key, meal: nowMeal() })
      else open(amtSheet(s, 'add'))
    },
    copy: () => {
      const d = sheet
      const s = lib.get(d.key || d.s?.key)
      if (!s?.o) return
      const t = s.key[0]
      const o = { ...structuredClone(s.o), id: uid(), pub: false }
      change((draft) => {
        draft.log[LISTS[t]].push(o)
      })
      buzz('save')
      setSheet(null)
      setView((v) => ({ ...v, tab: 'foods', lib: LISTS[t], find: '' }))
      showToast(`${o.name} saved to yours`)
    },
    foodField: (k, value) =>
      setSheet((d) => {
        const next = { ...d, [k]: value, err: null }
        if (k === 'kc') next.auto = String(value).trim() === ''
        else if (next.auto && ['c', 'f', 'p', 'b'].includes(k)) next.kc = ['c', 'f', 'p', 'b'].some((x) => filled(next[x])) ? String(Math.round(energy(next))) : ''
        return next
      }),
    foodSave: () => {
      const d = sheet
      const name = d.name.trim()
      const per = { k: num(d.kc), c: num(d.c), f: num(d.f), p: num(d.p) }
      const pg = num(d.pg)
      const pn = d.pn.trim()
      if (!name) return fail('Give the food a name.')
      if (!filled(d.kc)) return fail(`Enter the calories per 100 ${d.unit}. Type 0 if there are none.`)
      if (per.c + per.f + per.p > 100.5 && d.unit === 'g') return fail('Carbs, fat and protein come to more than 100 g. Check the label.')
      if (per.k > 900) return fail("More than 900 kcal per 100 isn't possible. Did you type the kJ number?")
      if (!pn !== !pg) return fail('A portion needs both a name and a weight.')
      for (const [k] of EXTRAS) if (filled(d[k])) per[k] = num(d[k])
      const o = { id: d.id || uid(), name, brand: d.brand.trim(), unit: d.unit, per, portions: [...(pn ? [[pn, pg]] : []), ...(d.rest ?? [])], pub: d.pub }
      const key = `f:${me}:${o.id}`
      change((draft) => {
        const foods = draft.log.foods
        const i = foods.findIndex((x) => x.id === o.id)
        if (i < 0) foods.push(o)
        else foods[i] = o
        // Their meals and recipes follow the fix; days already logged don't.
        for (const set of [...draft.log.meals, ...draft.log.recipes]) {
          for (const x of set.items) {
            if (x.key !== key) continue
            const portion = x.pn && o.portions.find(([pName]) => pName === x.pn)
            Object.assign(x, { name, per: structuredClone(per), unit: o.unit, portions: structuredClone(o.portions) })
            if (portion) x.g = x.q * portion[1]
            else if (x.pn) {
              x.pn = null
              x.q = x.g
            }
          }
        }
      })
      buzz('save')
      if (d.back?.k === 'add') {
        const a = { ...d.back, q: '' }
        open(amtSheet(look('f', me, o), a.back ? 'item' : 'add', { meal: a.meal, idx: -1, back: a }))
      } else {
        setSheet(null)
        setView((v) => ({ ...v, lib: 'foods' }))
      }
      showToast(`${name} saved${o.pub ? ' and shared' : ''}`)
    },
    itemAdd: () => open(addSheet(0, { back: sheet })),
    itemOut: (i) => patch({ items: sheet.items.filter((_, j) => j !== i) }),
    itemEdit: (i) => {
      const e = sheet.items[i]
      if (e.per) open(amtSheet(e, 'item', { e, idx: i, back: sheet }))
    },
    setSave: () => {
      const d = sheet
      const name = d.name.trim()
      if (!name) return fail(`Give the ${d.kind} a name.`)
      if (!d.items.length) return fail('Add at least one food.')
      if (d.kind === 'recipe' && !num(d.servings)) return fail('How many servings does it make?')
      const o = { id: d.id || uid(), name, items: d.items, pub: d.pub, ...(d.kind === 'recipe' ? { servings: num(d.servings), weight: num(d.weight), note: d.note.trim() } : {}) }
      change((draft) => {
        const list = draft.log[`${d.kind}s`]
        const i = list.findIndex((x) => x.id === o.id)
        if (i < 0) list.push(o)
        else list[i] = o
      })
      buzz('save')
      setSheet(null)
      setView((v) => ({ ...v, tab: 'foods', lib: `${d.kind}s`, find: '' }))
      showToast(`${name} saved${o.pub ? ' and shared' : ''}`)
    },
    libDelete: () => {
      const d = sheet
      const list = d.k === 'food' ? 'foods' : `${d.kind}s`
      const before = change((draft) => {
        draft.log[list] = draft.log[list].filter((x) => x.id !== d.id)
      })
      setSheet(null)
      buzz('remove')
      showToast(`${d.name} deleted. Past days keep it.`, before)
    },

    // ---------- Progress ----------
    weight: (w) => open({ k: 'wt', old: w?.d, d: w?.d || today(), kg: w ? r1(w.kg) : '' }),
    weightSave: () => {
      const d = sheet
      const kg = num(d.kg)
      if (kg < 30 || kg > 400) return fail('Enter your weight in kg.')
      if (!d.d || d.d > today()) return fail("Pick a day that isn't in the future.")
      change((draft) => {
        draft.log.weights = draft.log.weights.filter((w) => w.d !== d.old && w.d !== d.d)
        draft.log.weights.push({ d: d.d, kg })
      })
      buzz('save')
      setSheet(null)
      showToast('Weight saved')
    },
    weightDelete: () => {
      const d = sheet
      const before = change((draft) => {
        draft.log.weights = draft.log.weights.filter((w) => w.d !== d.old)
      })
      setSheet(null)
      buzz('remove')
      showToast('Weight deleted', before)
    },

    // ---------- Settings ----------
    goal: () => open(goalDraft()),
    useSuggestion: () => {
      const d = sheet
      const r = suggestGoal(d)
      if (!r.k) return
      change((draft) => {
        draft.log.profile = { age: num(d.age), h: num(d.h), w: num(d.w), sex: d.sex, act: d.act, aim: d.aim }
      })
      patch({ kc: String(r.k), mode: 'own', err: null })
    },
    pct: (k, by) => setSheet((d) => ({ ...d, [k]: Math.max(5, Math.min(80, d[k] + by)), err: null })),
    goalSave: () => {
      const d = sheet
      const k = Math.round(num(d.kc))
      if (!k) return fail('Enter the calories, or work it out first.')
      if (k < LOWEST) return fail(`Macro Log Kaverit doesn't take goals under ${K(LOWEST)} kcal. If you need a lower one, a doctor or dietitian should set it with you.`)
      if (k > 7000) return fail('Check the calories.')
      if (d.c + d.f + d.p !== 100) return fail('The shares need to add up to 100%.')
      const from = today()
      change((draft) => {
        draft.log.goals = draft.log.goals.filter((g) => g.from !== from)
        draft.log.goals.push({ from, k, c: d.c, f: d.f, p: d.p })
      })
      buzz('save')
      setSheet(null)
      showToast(`Goal set to ${K(k)} kcal`)
    },
    goalOff: () => {
      const before = change((draft) => {
        draft.log.goals = []
      })
      setSheet(null)
      buzz('remove')
      showToast('Goal removed', before)
    },
    theme: (key) =>
      change((draft) => {
        draft.log.theme = key
      }),
    haptics: (on) => {
      setHaptics(on)
      change((draft) => {
        draft.log.haptics = on
      })
      if (on) buzz('save')
    },
    exportData: async () => {
      try {
        const data = await exportMacro()
        download(`macro-log-kaverit-${today()}.json`, { app: 'Macro Log Kaverit', exportedAt: new Date().toISOString(), ...data })
        showToast('Downloaded')
      } catch (error) {
        showToast(error.message)
      }
    },
    deleteAsk: () => open({ k: 'del' }),
    deleteYes: async () => {
      patch({ busy: true, err: null })
      try {
        await deleteMacroData()
        setSheet(null)
        setView(startView())
        await forgetAll()
        buzz('remove')
        showToast('Everything was deleted')
      } catch (error) {
        patch({ busy: false, err: error.message })
      }
    },
    agree: () => {
      change((draft) => {
        draft.log.agreed = Date.now()
      })
      buzz('save')
      setView(startView())
      open(goalDraft())
    },
  }

  // ---------- Before the app: who can't use it, or hasn't started ----------

  const gateDo = async (work) => {
    setGate({ busy: true, error: null })
    try {
      await work()
      setGate({ busy: false, error: null })
    } catch (error) {
      setGate({ busy: false, error: error.message })
    }
  }
  const gates = {
    turnOnExtra: () =>
      gateDo(async () => {
        const saved = await updateMe({ extra: true })
        updateCurrentUser({ extra: saved.extra })
        await reload()
      }),
    accept: () =>
      gateDo(async () => {
        const saved = await acceptMacroInvite()
        updateCurrentUser({ extra: saved.extra, macro: saved.macro })
        buzz('save')
        await reload()
      }),
    decline: () =>
      gateDo(async () => {
        await declineMacroInvite()
        await reload()
      }),
  }

  if (status === 'not-found') return <NotFound />

  // What shows: a gate, or the app once they've started.
  const ready = status === 'ready' && Boolean(log?.agreed)
  const ctx = ready ? { log, lib, view, sheet, act, dayOf, at, loaded, me, older: macro.older } : null
  let content
  if (status === 'loading') content = <p className="dim">Opening your log…</p>
  else if (status === 'failed') {
    content = (
      <div className="stack">
        <p className="err">{macro.error}</p>
        <button type="button" className="btn" onClick={reload}>
          Try again
        </button>
      </div>
    )
  } else if (status === 'extra-off') content = <ExtraGate gate={gate} onTurnOn={gates.turnOnExtra} />
  else if (status === 'invited') content = <InvitedGate invite={macro.invite} gate={gate} onAccept={gates.accept} onDecline={gates.decline} />
  else if (status === 'removed') content = <RemovedGate act={act} />
  else if (!ready) content = <AgreeGate onAgree={act.agree} />
  else if (view.tab === 'diary') content = <DiaryView {...ctx} />
  else if (view.tab === 'foods') content = <FoodsView {...ctx} />
  else if (view.tab === 'progress') content = <ProgressView {...ctx} />
  else content = <SettingsView {...ctx} access={macro.access} />

  const renderSheet = () => {
    if (!sheet) return null
    const key = sheet.seq
    if (sheet.k === 'del') return <DeleteSheet key={key} sheet={sheet} act={act} />
    if (!ready) return null
    if (sheet.k === 'add') return <AddSheet key={key} {...ctx} />
    if (sheet.k === 'amt') return <AmountSheet key={key} {...ctx} />
    if (sheet.k === 'quick') return <QuickSheet key={key} {...ctx} />
    if (sheet.k === 'food') return <FoodSheet key={key} {...ctx} />
    if (sheet.k === 'set') return <SetSheet key={key} {...ctx} />
    if (sheet.k === 'json') return <JsonSheet key={key} {...ctx} />
    if (sheet.k === 'view') return <ViewSheet key={key} {...ctx} />
    if (sheet.k === 'mm') return <MealMenuSheet key={key} {...ctx} />
    if (sheet.k === 'goal') return <GoalSheet key={key} {...ctx} />
    if (sheet.k === 'wt') return <WeightSheet key={key} {...ctx} />
    return null
  }

  return (
    <div className="ml" data-theme={themeOf(log)} onClick={buzzTap}>
      <div className="wrap">
        <header className="top">
          <Link to="/extra" className="back">
            <Icon name="back" />
            Extra
          </Link>
          <span className="mark">
            Macro Log <b>Kaverit</b>
          </span>
          <span className={`saving ${macro.saving === 'failed' ? 'bad' : ''}`} role="status">
            {macro.saving === 'failed' ? 'Not saved yet. Trying again…' : macro.saving === 'saving' ? 'Saving…' : ''}
          </span>
        </header>
        {content}
      </div>

      {ready && (
        <nav className="tabs" aria-label="Macro Log Kaverit">
          <div>
            {TABS.map(([key, label, icon]) => (
              <button type="button" key={key} aria-current={view.tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}

      {renderSheet()}
      {toast && (
        <Toast
          toast={toast}
          onUndo={() => {
            restore(toast.undo)
            setToast(null)
          }}
        />
      )}
    </div>
  )
}
