// Macro Log Kaverit's basic foods, which every member can find: rounded
// sample values per 100 g (or ml), stand-ins until it uses Fineli, the
// Finnish food composition database by THL (CC BY 4.0). From
// shared/prototype/Macro Log Kaverit prototype.html.
//
// name | Finnish name (search finds it by either) | kcal | carbs | fat |
// protein | a usual portion, name:grams | ml for drinks
const LIST = `Rice, white, boiled|Riisi, keitetty|130|28|0.3|2.7|dl:80
Rice, brown, boiled|Täysjyväriisi, keitetty|120|25|1|2.7|dl:80
Pasta, boiled|Pasta, makaroni, keitetty|155|30|1|5.5|dl:60
Potato, boiled|Peruna, keitetty|75|16|0.1|1.9|piece:80
Oatmeal porridge, with water|Kaurapuuro|60|10|1.2|2.2|plate:300
Oat flakes|Kaurahiutale|365|56|7.5|13.5|dl:35
Rye bread|Ruisleipä|215|40|1.5|7.5|slice:35
White bread|Vaalea leipä, paahtoleipä|260|48|3.5|8.5|slice:28
Karelian pasty|Karjalanpiirakka|190|31|4.5|5|piece:70
Müsli|Mysli|375|62|8|10|dl:50
Chicken breast, cooked|Broilerin rintafilee, kana|150|0|3|31|fillet:120
Chicken thigh, cooked|Broilerin paistileike, kana|180|0|9|25|piece:90
Minced beef 10% fat, cooked|Naudan jauheliha|205|0|12|25|
Beef steak, cooked|Naudanpihvi|190|0|8|29|piece:150
Pork, cooked|Porsaanliha, possu|210|0|11|27|
Meatballs|Lihapullat|225|9|15|14|piece:15
Salmon, cooked|Lohi, kypsä|215|0|14|22|fillet:130
Tuna in water|Tonnikala vedessä|105|0|0.7|25|tin:130
Prawns, cooked|Katkarapu|85|0|1|19|dl:50
Egg, boiled|Kananmuna, keitetty|145|0.5|10|12.5|egg:55
Tofu|Tofu, soija|125|2|7.5|13|
Lentils, boiled|Linssit, keitetty|115|17|0.5|9|dl:80
Chickpeas, boiled|Kikherne|140|20|2.5|8|dl:70
Kidney beans, boiled|Kidneypapu|120|17|0.5|8.5|dl:75
Milk, fat-free|Rasvaton maito|34|4.9|0.1|3.4|glass:200|ml
Milk, semi-skimmed|Kevytmaito|46|4.9|1.5|3.4|glass:200|ml
Oat drink|Kaurajuoma, kauramaito|46|6.7|1.5|1|glass:200|ml
Quark, plain|Maitorahka|65|4|0.3|11|tub:250
Yoghurt, plain|Jogurtti, maustamaton|60|4.5|2.5|4|dl:100
Cheese, 17% fat|Juusto 17 %|265|0|17|28|slice:10
Butter|Voi|720|0.7|80|0.6|tsp:5
Olive oil|Oliiviöljy|900|0|100|0|tbsp:14
Peanut butter|Maapähkinävoi|610|13|50|25|tbsp:16
Almonds|Manteli|600|7|51|21|dl:60
Peanuts|Maapähkinä|600|12|49|26|dl:65
Avocado|Avokado|180|2|17|2|piece:140
Banana|Banaani|90|20|0.3|1.1|piece:120
Apple|Omena|50|11|0.1|0.3|piece:150
Orange|Appelsiini|47|9|0.1|0.9|piece:150
Blueberries|Mustikka|50|9|0.6|0.7|dl:60
Strawberries|Mansikka|40|7.5|0.2|0.7|dl:60
Tomato|Tomaatti|20|3.5|0.2|0.9|piece:90
Cucumber|Kurkku|11|1.5|0.1|0.7|
Carrot|Porkkana|35|6.5|0.2|0.6|piece:80
Broccoli, boiled|Parsakaali|30|2.5|0.4|3.3|dl:50
Onion|Sipuli|33|6.5|0.1|1.2|piece:80
Salad, mixed|Salaatti, vihersalaatti|17|1.8|0.2|1.3|bowl:80
Coconut milk|Kookosmaito|180|3|18|1.5|dl:100|ml
Orange juice|Appelsiinimehu|43|9.5|0.1|0.7|glass:200|ml
Coffee, black|Kahvi|2|0.2|0|0.2|cup:170|ml
Beer, 4.5%|Olut|43|3|0|0.4|can:330|ml
Cola|Kolajuoma, limsa|42|10.5|0|0|can:330|ml
Pizza, cheese|Pizza|250|30|9.5|11|slice:110
French fries|Ranskalaiset perunat|290|36|14|3.5|portion:120
Hamburger|Hampurilainen|250|28|10|13|piece:150
Milk chocolate|Maitosuklaa|540|56|32|8|piece:5
Crisps|Perunalastu, sipsit|530|50|34|6|dl:10
Ice cream|Jäätelö|210|24|11|3.5|dl:55
Cinnamon bun|Korvapuusti, pulla|330|50|11|7|piece:85
Sugar|Sokeri|400|100|0|0|tsp:4`

// Each food's key (b:rice-white-boiled) stays the same as the list
// changes, so a diary entry always knows where it came from.
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')

// { key, kind, basic, name, fi, unit, per: { k, c, f, p }, portions }.
export const BASIC = LIST.split('\n').map((line) => {
  const [name, fi, k, c, f, p, portion, unit] = line.split('|')
  const [pn, pg] = portion ? portion.split(':') : []
  return { key: `b:${slug(name)}`, kind: 'food', basic: true, name, fi, unit: unit || 'g', per: { k: +k, c: +c, f: +f, p: +p }, portions: pn ? [[pn, +pg]] : [] }
})

export const BASIC_BY_KEY = new Map(BASIC.map((food) => [food.key, food]))
