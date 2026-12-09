/**
 * What Scout, the crawler robot, says. One line per click, in order, then around again.
 * English and Egyptian Arabic, mixed. Edit freely: everything is local, nothing is generated.
 */
export type Line = { text: string; lang: 'en' | 'ar-EG' }

const en = (text: string): Line => ({ text, lang: 'en' })
const ar = (text: string): Line => ({ text, lang: 'ar-EG' })

/** said on the first hover or click of a visit */
export const HELLO = en('Hi, I’m Scout. I read your page the way Google does: before the JavaScript wakes up.')

export const LINES: Line[] = [
  en('Paste a link. I’ll look at it with my one good eye.'),
  ar('ابعتلي اللينك، وأنا أقولك جوجل شايفه إزاي.'),
  en('No og:image? Your link preview is going to look like a sad grey box.'),
  ar('الموقع حلو، بس الـ title فاضي. ده زي محل من غير يافطة.'),
  en('I don’t run JavaScript. I’m a crawler. We have standards.'),
  ar('أنا روبوت صغير، بس عيني على كل meta tag.'),
  en('Everything here has one job. Except me. I check all the tags.'),
  ar('السكور واطي؟ متزعلش، ابدأ بالأحمر وهتلاقيها بقت أحسن.'),
  en('I read the page and forget it right away. Goldfish memory, but for privacy.'),
  ar('الواتساب هيعرض اللينك بتاعك زي ما أنا شايفه بالظبط.'),
  en('Security headers missing? Don’t worry, I won’t tell anyone. Just your users.'),
  ar('براحة على العدسة يا باشا، دي متركّبة بالعافية.'),
  en('Score of a hundred? Screenshot it. That never happens.'),
]
