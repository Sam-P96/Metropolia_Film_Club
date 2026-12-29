import { useState } from 'react'
import { MEALS } from '../../../../shared/macro/log.js'
import { MOST_CHARACTERS, readPasted } from '../../utils/macro/json'
import { AUTO_NOTE, EXTRAS, K, amount, energy, filled, num, nut, r1, sum, whose } from '../../utils/macro/logic'
import { Check, Field, Icon, MealChips, NutBox, Seg, Sheet } from './MacroParts'

// Their foods, meals and recipes (pages/MacroLogKaverit.jsx): making and
// changing them, and looking at one someone shared.

function ShareCheck({ d, act, more = '' }) {
  return <Check on={d.pub} onChange={(pub) => act.patch({ pub })} title="Share publicly" sub={`Everyone with access to the app can find it and sees your name.${more}`} />
}

function Errors({ d }) {
  return d.err ? (
    <p className="sm err" role="alert">
      {d.err}
    </p>
  ) : null
}

// What to say about the numbers typed from a label, as they're typed.
function foodNote(d) {
  const grams = num(d.c) + num(d.f) + num(d.p)
  if (d.unit === 'g' && grams > 100.5) return <p className="sm warn">That&apos;s {r1(grams)} g in 100 g of food. Use the label&apos;s &quot;per 100 g&quot; column.</p>
  if (d.auto && filled(d.kc)) return <p className="sm dim">{AUTO_NOTE}</p>
  const k = num(d.kc)
  const e = energy(d)
  if (k && e && Math.abs(e - k) > Math.max(25, k * 0.2)) {
    return (
      <p className="sm warn">
        Those grams add up to about {K(e)} kcal, not {K(k)}. Worth checking against the label.
      </p>
    )
  }
  return null
}

export function FoodSheet({ sheet: d, act }) {
  const [extrasOpen] = useState(() => EXTRAS.some(([k]) => filled(d[k])))
  return (
    <Sheet title={d.id ? 'Edit food' : 'Create a food'} onClose={act.close}>
      <div>
        <label htmlFor="f_name">Name</label>
        <input
          className="in"
          id="f_name"
          maxLength={60}
          autoComplete="off"
          placeholder="Enter food name"
          value={d.name}
          onChange={(event) => act.patch({ name: event.target.value, err: null })}
        />
      </div>
      <div>
        <label htmlFor="f_brand">Brand (optional)</label>
        <input
          className="in"
          id="f_brand"
          maxLength={40}
          autoComplete="off"
          placeholder="Enter brand name"
          value={d.brand}
          onChange={(event) => act.patch({ brand: event.target.value, err: null })}
        />
      </div>
      <div>
        <span className="lab">From the label, per 100</span>
        <Seg
          options={[
            ['g', 'grams'],
            ['ml', 'millilitres'],
          ]}
          value={d.unit}
          onChange={(unit) => act.patch({ unit, err: null })}
        />
      </div>
      <Field id="f_kc" label="Energy (kcal, not kJ)" suffix="kcal" value={d.kc} onChange={(value) => act.foodField('kc', value)} />
      <div className="three">
        <Field id="f_c" label="Carbs" suffix="g" value={d.c} onChange={(value) => act.foodField('c', value)} />
        <Field id="f_f" label="Fat" suffix="g" value={d.f} onChange={(value) => act.foodField('f', value)} />
        <Field id="f_p" label="Protein" suffix="g" value={d.p} onChange={(value) => act.foodField('p', value)} />
      </div>
      {foodNote(d)}
      <details open={extrasOpen}>
        <summary>More from the label</summary>
        <div className="two">
          {EXTRAS.map(([k, label]) => (
            <Field key={k} id={`f_${k}`} label={label} suffix="g" value={d[k]} onChange={(value) => act.foodField(k, value)} />
          ))}
        </div>
      </details>
      <div>
        <span className="lab">A usual portion (optional)</span>
        <div className="two">
          <input
            className="in"
            maxLength={16}
            autoComplete="off"
            placeholder="Enter name"
            aria-label="Portion name"
            value={d.pn}
            onChange={(event) => act.patch({ pn: event.target.value, err: null })}
          />
          <div className="suf">
            <input
              className="in num"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Weight"
              aria-label="Portion weight"
              value={d.pg}
              onChange={(event) => act.patch({ pg: event.target.value, err: null })}
            />
            <span>{d.unit}</span>
          </div>
        </div>
      </div>
      <ShareCheck d={d} act={act} />
      <Errors d={d} />
      <button type="button" className="btn red" onClick={act.foodSave}>
        Save food
      </button>
      {d.id && (
        <>
          <button type="button" className="btn" onClick={act.logIt}>
            <Icon name="plus" />
            Add to diary
          </button>
          <button type="button" className="btn bad" onClick={act.libDelete}>
            Delete food
          </button>
        </>
      )}
    </Sheet>
  )
}

export function SetSheet({ sheet: d, act }) {
  const recipe = d.kind === 'recipe'
  const t = sum(d.items)
  const servings = recipe ? Math.max(1, num(d.servings)) : 1
  return (
    <Sheet title={`${d.id ? 'Edit' : 'Create a'} ${d.kind}`} onClose={act.close}>
      <div>
        <label htmlFor="s_name">Name</label>
        <input
          className="in"
          id="s_name"
          maxLength={60}
          autoComplete="off"
          placeholder={`Enter ${d.kind} name`}
          value={d.name}
          onChange={(event) => act.patch({ name: event.target.value, err: null })}
        />
      </div>
      <div>
        <span className="lab">{recipe ? 'Ingredients' : 'Foods in it'}</span>
        {d.items.map((x, i) => (
          <div className="li" key={x.id ?? i}>
            <button type="button" className="grow lt" onClick={() => act.itemEdit(i)}>
              {x.name}
              <br />
              <span className="dim sm num">{amount(x)}</span>
            </button>
            <span className="num dim">{K(nut(x).k)}</span>
            <button type="button" className="ib" onClick={() => act.itemOut(i)} aria-label={`Remove ${x.name}`}>
              <Icon name="x" />
            </button>
          </div>
        ))}
        <button type="button" className={`addf ${d.items.length ? '' : 'first'}`} onClick={act.itemAdd}>
          <Icon name="plus" />
          Add {recipe ? 'an ingredient' : 'a food'}
        </button>
      </div>
      {recipe && (
        <div className="two">
          <Field id="s_servings" label="Servings it makes" value={d.servings} onChange={(servings) => act.patch({ servings, err: null })} />
          <Field id="s_weight" label="Cooked weight (optional)" suffix="g" value={d.weight || ''} onChange={(weight) => act.patch({ weight, err: null })} />
        </div>
      )}
      {d.items.length > 0 && (
        <div>
          <p className="lab">{recipe ? 'One serving' : 'Whole meal'}</p>
          <NutBox n={{ k: t.k / servings, c: t.c / servings, f: t.f / servings, p: t.p / servings }} />
        </div>
      )}
      {recipe && (
        <div>
          <label htmlFor="s_note">How to make it (optional)</label>
          <textarea className="in" id="s_note" maxLength={2000} placeholder="Enter instructions" value={d.note} onChange={(event) => act.patch({ note: event.target.value })} />
        </div>
      )}
      <ShareCheck d={d} act={act} more=" They also see what's in it, including foods you keep private." />
      <Errors d={d} />
      <button type="button" className="btn red" onClick={act.setSave}>
        Save {d.kind}
      </button>
      {d.id && (
        <>
          <button type="button" className="btn" onClick={act.logIt}>
            <Icon name="plus" />
            Add to diary
          </button>
          <button type="button" className="btn bad" onClick={act.libDelete}>
            Delete {d.kind}
          </button>
        </>
      )}
    </Sheet>
  )
}

// A food's or recipe's calories, for the list of what a paste will add.
function kcalOf(kind, o) {
  if (kind === 'food') return `${K(o.per.k)} kcal per 100 ${o.unit}`
  return `${K(sum(o.items).k / o.servings)} kcal per serving, ${o.items.length} ingredient${o.items.length === 1 ? '' : 's'}`
}

// Add One By Json: foods or recipes pasted in as JSON (utils/macro/json.js),
// checked as it's typed, with what it will add listed under it.
export function JsonSheet({ lib, sheet: d, act }) {
  const plural = `${d.kind}s`
  const have = lib.mine(d.kind === 'food' ? 'f' : 'r').length
  const read = d.text.trim() ? readPasted(d.kind, d.text, { have }) : null
  const items = read?.items ?? []
  const shown = items.slice(0, 8)
  return (
    <Sheet title={`Add ${plural} by JSON`} onClose={act.close}>
      <p className="dim sm">
        Copy the template, fill it in from the label (or ask an AI to fill it in for you), and paste it below. One {d.kind} in {'{ }'}, or several in a list: [ {'{…}'}, {'{…}'} ].
        {d.kind === 'recipe' ? ' Each ingredient has its own numbers per 100 g and how much of it goes in.' : ''}
      </p>
      <button type="button" className="btn" onClick={act.jsonTemplate}>
        <Icon name="copy" />
        Copy template
      </button>
      <div>
        <label htmlFor="j_text">JSON</label>
        <textarea
          className="in"
          id="j_text"
          rows={10}
          maxLength={MOST_CHARACTERS}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          placeholder="Paste the JSON here"
          style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 13 }}
          value={d.text}
          onChange={(event) => act.patch({ text: event.target.value, err: null })}
        />
      </div>
      {read?.error && <p className="sm warn">{read.error}</p>}
      {items.length > 0 && (
        <div>
          <p className="lab">{items.length === 1 ? `1 ${d.kind}` : `${items.length} ${plural}`} to add</p>
          {shown.map((o, i) => (
            <div className="li" key={i}>
              <span className="grow">
                {o.name}
                <br />
                <span className="dim sm num">
                  {o.brand ? `${o.brand}, ` : ''}
                  {kcalOf(d.kind, o)}
                </span>
              </span>
            </div>
          ))}
          {items.length > shown.length && <p className="dim sm">and {items.length - shown.length} more</p>}
        </div>
      )}
      <ShareCheck d={d} act={act} more={d.kind === 'recipe' ? " They also see what's in it." : ''} />
      <Errors d={d} />
      <button type="button" className="btn red" disabled={!items.length} onClick={act.jsonSave}>
        Add {items.length > 1 ? `${items.length} ${plural}` : d.kind}
      </button>
    </Sheet>
  )
}

export function ViewSheet({ lib, sheet: d, act }) {
  const s = lib.get(d.key)
  if (!s) {
    return (
      <Sheet title="Not available" onClose={act.close} closeOnBackdrop={!d.back}>
        <p className="dim">This was unshared or deleted.</p>
      </Sheet>
    )
  }
  const items = s.items || s.o?.items
  const n = s.kind === 'meal' ? sum(s.items) : nut({ per: s.per, g: s.kind === 'recipe' ? s.portions[0][1] : 100 })
  const what = s.kind === 'meal' ? 'Whole meal' : s.kind === 'recipe' ? `Makes ${r1(s.o.servings)}, numbers for one serving` : `Per 100 ${s.unit}`
  return (
    <Sheet title={s.name} onClose={act.close} closeOnBackdrop={!d.back}>
      <p className="dim sm sub">
        {s.brand ? `${s.brand}. ` : ''}
        {whose(s, lib.isOwn)}. {what}
      </p>
      <NutBox n={n} />
      {items && (
        <div>
          {items.map((x, i) => (
            <div className="li" key={x.id ?? i}>
              <span className="grow">
                {x.name}
                <br />
                <span className="dim sm num">{amount(x)}</span>
              </span>
              <span className="num dim">{K(nut(x).k)}</span>
            </div>
          ))}
        </div>
      )}
      {s.o?.note && (
        <div>
          <h3>How to make it</h3>
          <p className="dim" style={{ whiteSpace: 'pre-line' }}>
            {s.o.note}
          </p>
        </div>
      )}
      {s.kind === 'meal' && !d.into && <MealChips meals={MEALS} value={d.meal} onChange={(meal) => act.patch({ meal })} />}
      <button type="button" className="btn red" onClick={act.viewAdd}>
        <Icon name="plus" />
        {d.into ? 'Add all of it' : 'Add to diary'}
      </button>
      {!lib.isOwn(s) && s.o && (
        <button type="button" className="btn" onClick={act.copy}>
          Save my own copy
        </button>
      )}
    </Sheet>
  )
}
