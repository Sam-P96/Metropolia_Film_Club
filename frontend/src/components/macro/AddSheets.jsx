import { useEffect, useRef } from 'react'
import { MEALS } from '../../../../shared/macro/log.js'
import { BASIC } from '../../utils/macro/foods'
import { AUTO_NOTE, KEYS, K, amount, busy, dayName, filled, gramsOf, nut, plural, r1, r2, solve, sum, valueOf, whose } from '../../utils/macro/logic'
import { sameWords, words } from '../../utils/macro/search'
import { Field, Icon, MealChips, NutRow, Seg, Sheet } from './MacroParts'

// Adding to the diary (pages/MacroLogKaverit.jsx): the search, the amount
// with its calculator, and a quick add of just the calories.

// Foods to pick: the name opens its amount (or a meal, to look at first),
// + adds the usual amount straight away. `recent`: entries they've logged.
function Rows({ items, recent = false, lib, act }) {
  return items.map((s) => {
    let kcal
    let about
    if (recent) {
      kcal = nut(s).k
      about = amount(s)
    } else if (s.kind === 'meal') {
      kcal = sum(s.items).k
      about = `${s.items.length} ${plural(s.items.length, 'food')}`
    } else {
      const [g, pn, q] = lib.usual(s)
      kcal = (s.per.k * g) / 100
      about = amount({ per: true, g, pn, q, unit: s.unit })
    }
    const line = `${s.brand ? `${s.brand}, ` : ''}${about}${recent ? '' : `. ${whose(s, lib.isOwn)}`}`
    return (
      <div className="li" key={recent ? s.id : s.key}>
        <button type="button" className="grow lt" onClick={() => (recent ? act.openRecent(s) : act.openItem(s))}>
          <b>{s.name}</b>
          <br />
          <span className="dim sm num">{line}</span>
        </button>
        <span className="num dim nw">{K(kcal)}</span>
        <button type="button" className="ib add" aria-label={`Add ${s.name}, ${about}`} onClick={() => (recent ? act.fastRecent(s) : act.fast(s))}>
          <Icon name="plus" />
        </button>
      </div>
    )
  })
}

const FILTERS = {
  all: () => true,
  food: (s, isOwn) => s.kind === 'food' && isOwn(s),
  meal: (s) => s.kind === 'meal',
  recipe: (s) => s.kind === 'recipe',
}

export function AddSheet({ lib, sheet: d, act }) {
  const making = d.back
  const q = d.q.trim()
  const list = lib.pool().filter((s) => FILTERS[d.f](s, lib.isOwn) && !(making && lib.isOwn(s) && s.o?.id === making.id))
  const hits = words(q).length ? lib.rank(list, q).slice(0, 25) : []
  const named = q ? q[0].toUpperCase() + q.slice(1) : ''

  const results = () => {
    if (!words(q).length) {
      if (d.f !== 'all') {
        return list.length ? (
          <Rows items={list} lib={lib} act={act} />
        ) : (
          <p className="dim" style={{ padding: '14px 0' }}>
            Nothing here yet.
          </p>
        )
      }
      return (
        <>
          <div className="two" style={{ marginBottom: 14 }}>
            {!making && (
              <button type="button" className="btn" onClick={act.quick}>
                <Icon name="bolt" />
                Quick add
              </button>
            )}
            <button type="button" className="btn" onClick={() => act.newItem('food')}>
              <Icon name="plus" />
              New food
            </button>
          </div>
          {lib.recent.length ? (
            <>
              <p className="lab">Recent</p>
              <Rows items={lib.recent} recent lib={lib} act={act} />
            </>
          ) : (
            <p className="dim">Search for something you ate. Foods you log show up here next time. There are {BASIC.length} basic foods to start with.</p>
          )}
        </>
      )
    }
    return (
      <>
        <Rows items={hits} lib={lib} act={act} />
        {!hits.some((s) => sameWords(s.name, q)) && (
          <button type="button" className="li" onClick={() => act.newItem('food', named)}>
            <span className="grow">
              <b>Create “{q}”</b>
              <br />
              <span className="dim sm">{hits.length ? 'If none of these is it' : 'Nothing matches, so make your own'}</span>
            </span>
            <span className="hi">
              <Icon name="plus" />
            </span>
          </button>
        )}
      </>
    )
  }

  return (
    <Sheet title={making ? `Add to ${making.kind === 'recipe' ? 'recipe' : 'meal'}` : `Add to ${MEALS[d.meal]}`} onClose={act.close} closeOnBackdrop={!making} tall>
      <input
        className="in"
        type="search"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck="false"
        enterKeyHint="done"
        placeholder="Search food, in English or Finnish"
        aria-label="Search food"
        value={d.q}
        onChange={(event) => act.patch({ q: event.target.value })}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !q) return
          event.preventDefault()
          if (hits[0]) act.openItem(hits[0])
          else act.newItem('food', named)
        }}
      />
      <Seg
        options={[
          ['all', 'All'],
          ['food', 'My Foods'],
          ['meal', 'Meals'],
          ['recipe', 'Recipes'],
        ]}
        value={d.f}
        onChange={(f) => act.patch({ f })}
      />
      {d.n > 0 && (
        <button type="button" className="btn red" onClick={act.close}>
          Done, {d.n} added
        </button>
      )}
      <div>{results()}</div>
    </Sheet>
  )
}

// Keys a real keyboard has for the calculator.
const KEYBOARD = { '*': '×', x: '×', '/': '÷', ':': '÷', '-': '−', ',': '.', Backspace: '⌫', Delete: 'C' }

export function AmountSheet({ lib, sheet: d, act, view }) {
  const calc = useRef(null)
  const s = d.s
  const q = String(d.q)
  const v = solve(q)
  const working = busy(q)
  const g = gramsOf(d)
  const unitName = d.p < 0 ? s.unit : plural(valueOf(q), s.portions[d.p][0])
  const shown = q.replace(/[+−×÷]/g, ' $& ') || '0'
  const result =
    v == null ? "Can't divide by 0" : v < 0 ? 'Below 0' : working ? `= ${r2(v)} ${unitName}${d.p < 0 ? '' : `, ${r1(g)} ${s.unit}`}` : d.p < 0 ? '' : `${r1(g)} ${s.unit}`
  const shared = s.owner && !lib.isOwn(s)

  // The calculator has the keyboard from the start.
  useEffect(() => {
    calc.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Enter') {
        if (event.target.closest?.('button:not([data-key])')) return
        event.preventDefault()
        if (busy(q) && solve(q) != null) act.key('=')
        else act.amtSave()
        return
      }
      const k = KEYBOARD[event.key] ?? event.key
      if (k.length === 1 && KEYS.some(([key]) => key === k)) {
        event.preventDefault()
        act.key(k)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const save = d.mode === 'edit' ? 'Save' : d.mode === 'item' ? (d.idx >= 0 ? 'Save' : 'Add') : `Add to diary, ${dayName(view.day).toLowerCase()}`
  return (
    <Sheet title={s.name} onClose={act.close} tight>
      <p className="dim sm sub">{s.basic ? 'Basic food, rounded values' : shared ? whose(s, lib.isOwn) : `${K(s.per.k)} kcal per 100 ${s.unit}`}</p>
      <div className="calc" ref={calc} tabIndex={-1}>
        <div className={`ex num ${shown.length > 22 ? 'l' : shown.length > 13 ? 'm' : ''}`}>
          <bdi>
            {shown}
            {!working && <span>{unitName}</span>}
          </bdi>
        </div>
        <div className={`rs num ${result ? '' : 'dim'}`} role="status">
          {result || 'Use ÷ to split the amount'}
        </div>
      </div>
      {s.portions.length > 0 && (
        <div className="seg">
          <button type="button" aria-pressed={d.p < 0} onClick={() => act.unit(-1)}>
            {s.unit === 'ml' ? 'Millilitres' : 'Grams'}
          </button>
          {s.portions.map(([name, weight], i) => (
            <button type="button" key={name} className="num" aria-pressed={d.p === i} onClick={() => act.unit(i)}>
              {plural(2, name).replace(/^./, (x) => x.toUpperCase())} ({r1(weight)} {s.unit})
            </button>
          ))}
        </div>
      )}
      <div className="keys" role="group" aria-label="Calculator">
        {KEYS.map(([k, kind = '', label]) => (
          <button type="button" key={k} data-key className={kind} aria-label={label} onClick={() => act.key(k)}>
            {k}
          </button>
        ))}
      </div>
      <NutRow n={nut({ per: s.per, g })} />
      {d.mode !== 'item' && <Seg small label="Meal" options={MEALS.map((m, i) => [i, m])} value={d.meal} onChange={(meal) => act.patch({ meal })} />}
      {d.err && (
        <p className="sm err" role="alert" style={{ marginBlock: -8 }}>
          {d.err}
        </p>
      )}
      <button type="button" className="btn red" onClick={act.amtSave}>
        {save}
      </button>
      {d.mode === 'edit' && (
        <button type="button" className="btn bad" onClick={act.remove}>
          Remove from diary
        </button>
      )}
      {d.mode === 'add' && shared && (
        <button type="button" className="btn" onClick={act.copy}>
          Save my own copy
        </button>
      )}
    </Sheet>
  )
}

export function QuickSheet({ sheet: d, act }) {
  return (
    <Sheet title={d.eid ? 'Edit quick add' : 'Quick add'} onClose={act.close}>
      <p className="dim sm">When you know roughly what it was. Only calories are needed.</p>
      <div>
        <label htmlFor="q_name">Name</label>
        <input
          className="in"
          id="q_name"
          maxLength={50}
          autoComplete="off"
          placeholder="Enter food name"
          value={d.name}
          onChange={(event) => act.patch({ name: event.target.value, err: null })}
        />
      </div>
      <Field id="q_kc" label="Calories" suffix="kcal" value={d.kc} onChange={(value) => act.quickField('kc', value)} />
      <div className="three">
        <Field id="q_c" label="Carbs" suffix="g" value={d.c} onChange={(value) => act.quickField('c', value)} />
        <Field id="q_f" label="Fat" suffix="g" value={d.f} onChange={(value) => act.quickField('f', value)} />
        <Field id="q_p" label="Protein" suffix="g" value={d.p} onChange={(value) => act.quickField('p', value)} />
      </div>
      {d.auto && filled(d.kc) && <p className="sm dim">{AUTO_NOTE}</p>}
      <MealChips meals={MEALS} value={d.meal} onChange={(meal) => act.patch({ meal })} />
      {d.err && (
        <p className="sm err" role="alert">
          {d.err}
        </p>
      )}
      <button type="button" className="btn red" onClick={act.quickSave}>
        {d.eid ? 'Save' : 'Add'}
      </button>
      {d.eid && (
        <button type="button" className="btn bad" onClick={act.remove}>
          Remove from diary
        </button>
      )}
    </Sheet>
  )
}
