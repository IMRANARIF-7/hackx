// Numbers as spoken words. Left as digits, some voices say "760" in English and some in Urdu, even within one sentence.
const UR = 'صفر ایک دو تین چار پانچ چھ سات آٹھ نو دس گیارہ بارہ تیرہ چودہ پندرہ سولہ سترہ اٹھارہ انیس بیس اکیس بائیس تئیس چوبیس پچیس چھبیس ستائیس اٹھائیس انتیس تیس اکتیس بتیس تینتیس چونتیس پینتیس چھتیس سینتیس اڑتیس انتالیس چالیس اکتالیس بیالیس تینتالیس چوالیس پینتالیس چھیالیس سینتالیس اڑتالیس انچاس پچاس اکاون باون ترپن چون پچپن چھپن ستاون اٹھاون انسٹھ ساٹھ اکسٹھ باسٹھ تریسٹھ چونسٹھ پینسٹھ چھیاسٹھ سڑسٹھ اڑسٹھ انہتر ستر اکہتر بہتر تہتر چوہتر پچھتر چھہتر ستتر اٹھہتر اناسی اسی اکیاسی بیاسی تراسی چوراسی پچاسی چھیاسی ستاسی اٹھاسی نواسی نوے اکانوے بانوے ترانوے چورانوے پچانوے چھیانوے ستانوے اٹھانوے ننانوے'.split(' ')
const ROMAN = 'sifar aik do teen chaar paanch chhay saat aath nau das gyarah baarah terah chaudah pandrah solah satrah atharah unnees bees ikkees baees teyees chaubees pachees chhabbees sattaees athaees untees tees ikattees battees taintees chauntees paintees chhattees saintees artees untaalees chaalees iktaalees bayaalees taintaalees chawaalees paintaalees chhiyaalees saintaalees artaalees unchaas pachaas ikyaawan baawan tirpan chawwan pachpan chhappan sattaawan athaawan unsath saath iksath baasath tiresath chaunsath painsath chhiyaasath sarsath arsath unhattar sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athhattar unaasi assi ikyaasi bayaasi tiraasi chauraasi pachaasi chhiyaasi sataasi athaasi nawaasi nawway ikyaanway baanway tiraanway chauraanway pachaanway chhiyaanway sattaanway athaanway ninyaanway'.split(' ')
const WORDS = { ur: { n: UR, sau: 'سو', hazaar: 'ہزار', lakh: 'لاکھ', point: 'اعشاریہ', past: 'بج کر', minute: 'منٹ' }, roman: { n: ROMAN, sau: 'sau', hazaar: 'hazaar', lakh: 'laakh', point: 'ashariya', past: 'baj kar', minute: 'minute' } }
export type Spoken = keyof typeof WORDS

/** 1140 becomes "aik hazaar aik sau chaalees". */
export function numberWords(n: number, as: Spoken): string {
  const w = WORDS[as]; const out: string[] = []
  for (const [size, name] of [[100000, w.lakh], [1000, w.hazaar], [100, w.sau]] as const) if (n >= size) { out.push(numberWords(Math.floor(n / size), as), name); n %= size }
  if (n || !out.length) out.push(w.n[n])
  return out.join(' ')
}

/** Turns every number in a line into words: money, hours, stars, distance and clock times. Phone numbers are read one digit at a time. */
export function spellOut(text: string, as: Spoken): string {
  const w = WORDS[as]; const digits = (x: string) => [...x].map(d => w.n[Number(d)]).join(' ')
  return text
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/(\d{1,2}):(\d{2})(\s*(?:bajay|baje|بجے))?/g, (_, h: string, m: string, o: string = '') => (Number(m) ? `${numberWords(Number(h), as)} ${w.past} ${numberWords(Number(m), as)} ${w.minute}` : `${numberWords(Number(h), as)}${o}`))
    .replace(/\d+(?:\.\d+)?/g, x => {
      const [whole, part] = x.split('.')
      if (whole.length > 6 || /^0\d/.test(whole)) return digits(whole)
      return numberWords(Number(whole), as) + (part && Number(part) ? ` ${w.point} ${digits(part)}` : '')
    })
}
