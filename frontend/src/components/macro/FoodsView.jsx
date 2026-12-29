import { BASIC } from '../../utils/macro/foods'
import { K, foodCount, sum } from '../../utils/macro/logic'
import { Icon, Seg } from './MacroParts'

// Foods (pages/MacroLogKaverit.jsx): their own foods, meals and recipes,
// and what others shared.

const LISTS = {
  foods: ['f', 'food', 'Create a food'],
  meals: ['m', 'meal', 'Create a meal'],
  recipes: ['r', 'recipe', 'Create a recipe'],
}
const EMPTY = {
  foods: 'Foods you make are kept here. Handy for packaged food: type the label in once.',
  meals: 'Save foods you often eat together, and log them all with one tap.',
  recipes: 'Add the ingredients once, then log it by the serving.',
  shared: 'Nobody has shared anything yet.',
}
const KINDS = { food: 'Food', meal: 'Meal', recipe: 'Recipe' }

// What a row says about it: its calories, and whose it is.
function aboutItem(s, isOwn) {
  const kcal =
    s.kind === 'meal'
      ? `${K(sum(s.items).k)} kcal, ${foodCount(s.items.length)}`
      : s.kind === 'recipe'
        ? `${K((s.per.k * s.portions[0][1]) / 100)} kcal per serving`
        : `${K(s.per.k)} kcal per 100 ${s.unit}`
  return `${s.brand ? `${s.brand}, ` : ''}${kcal}${isOwn ? '' : `. ${KINDS[s.kind]} by ${s.by?.username ?? 'a member'}`}`
}

export default function FoodsView({ lib, view, act }) {
  const tab = view.lib
  const all = tab === 'shared' ? lib.shared() : lib.mine(LISTS[tab][0])
  const query = view.find.trim()
  const list = query ? lib.rank(all, query) : [...all].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div className="stack">
      <h1>Foods</h1>
      <Seg
        options={[
          ['foods', 'My Foods'],
          ['meals', 'Meals'],
          ['recipes', 'Recipes'],
          ['shared', 'Shared'],
        ]}
        value={tab}
        onChange={(key) => act.setView({ lib: key, find: '' })}
      />
      {tab === 'shared' ? (
        <p className="dim sm">What other people here chose to share. Add it to your diary, or save your own copy to change it.</p>
      ) : (
        <>
          <button type="button" className="btn red" onClick={() => act.newItem(LISTS[tab][1])}>
            <Icon name="plus" />
            {LISTS[tab][2]}
          </button>
          {tab !== 'meals' && (
            <button type="button" className="btn" onClick={() => act.jsonAdd(LISTS[tab][1])}>
              <Icon name="code" />
              Add One By Json
            </button>
          )}
        </>
      )}
      <input
        className="in"
        type="search"
        placeholder="Search"
        aria-label="Search this list"
        autoComplete="off"
        value={view.find}
        onChange={(event) => act.setView({ find: event.target.value })}
      />
      <section className="card" style={{ paddingBlock: 6 }}>
        {list.length ? (
          list.map((s) => {
            const own = lib.isOwn(s)
            return (
              <button type="button" key={s.key} className="li" onClick={() => (own ? act.libEdit(s) : act.view(s))}>
                <span className="grow">
                  <b>{s.name}</b>
                  {s.pub && own && (
                    <>
                      {' '}
                      <span className="tag">Shared</span>
                    </>
                  )}
                  <br />
                  <span className="dim sm num">{aboutItem(s, own)}</span>
                </span>
                <span className="dim">
                  <Icon name="right" />
                </span>
              </button>
            )
          })
        ) : (
          <p className="dim" style={{ padding: '14px 0' }}>
            {query ? 'Nothing matches.' : EMPTY[tab]}
          </p>
        )}
      </section>
      <p className="dim sm">Basic foods such as rice and apples come up when you add to your diary: {BASIC.length} common foods, with rounded values.</p>
    </div>
  )
}
