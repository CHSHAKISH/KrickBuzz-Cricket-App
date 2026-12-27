/**
 * Word lists for the chat filter. They contain offensive words, because the filter has to
 * recognise them. Spelling tricks are handled in `judge.ts`, so each word is listed once.
 */

/** Offensive wherever it appears inside a word. */
export const BLOCKED_ANYWHERE = [
  'fuck',
  'phuck',
  'motherf',
  'bhenchod',
  'behenchod',
  'behnchod',
  'bahenchod',
  'bahanchod',
  'bhenchot',
  'madarchod',
  'maderchod',
  'madarchot',
  'chutiya',
  'chutiye',
  'chutia',
  'chutiyo',
  'choothiya',
  'bhosdi',
  'bhosadi',
  'bhosda',
  'jhaatu',
  'भेनचोद',
  'बहनचोद',
  'बेहेनचोद',
  'मादरचोद',
  'चूतिय',
  'चुतिय',
  'भोसड',
  'भोसडी',
];

/** Offensive at the start of a word. "Scunthorpe" and "snigger" are fine. */
export const BLOCKED_START = [
  'cunt',
  'bitch',
  'asshole',
  'arsehole',
  'bastard',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'wanker',
  'dickhead',
  'gandu',
  'gaandu',
  'gaand',
  'harami',
  'haramkhor',
  'haramzad',
  'गांड',
  'गाँड',
  'रंडी',
  'लौड',
  'लवडे',
  'हरामी',
  'हरामखोर',
  'हरामज़ाद',
  'हरामजाद',
];

/** Offensive only as a whole word, because longer words with it are harmless. */
export const BLOCKED_WORDS = [
  'fck',
  'fag',
  'paki',
  'randi',
  'kys',
  'stfu',
  'chut',
  'loda',
  'lodu',
  'lavde',
  'lawde',
  'lauda',
  'laude',
  'fuk',
];

/** Threats and wishes of harm, as words in this order. */
export const BLOCKED_PHRASES = [
  'kill yourself',
  'kill your self',
  'hang yourself',
  'go die',
  'hope you die',
  'i will kill you',
  'ill kill you',
  'gonna kill you',
  'rape you',
  'mar ja saale',
  'jaan se maar',
];

/** Often used to insult, but not always. AI decides, and without AI these are not sent. */
export const DOUBTFUL_WORDS = [
  'ass',
  'arse',
  'shit',
  'bullshit',
  'dick',
  'cock',
  'crap',
  'piss',
  'idiot',
  'idiots',
  'stupid',
  'moron',
  'dumb',
  'loser',
  'losers',
  'ugly',
  'trash',
  'garbage',
  'scum',
  'pig',
  'kill',
  'die',
  'dead',
  'death',
  'rape',
  'hate',
  'terrorist',
  'terrorists',
  'gay',
  'sex',
  'sexy',
  'porn',
  'nude',
  'nudes',
  'mc',
  'bc',
  'bkl',
  'gand',
  'lund',
  'saala',
  'saale',
  'sala',
  'sale',
  'kutta',
  'kutte',
  'kutiya',
  'kamina',
  'kamine',
  'suar',
  'gadha',
  'gadhe',
  'bewakoof',
  'pagal',
  'साला',
  'साले',
  'कुत्ता',
  'कुत्ते',
  'कुतिया',
  'कमीना',
  'कमीने',
  'सुअर',
  'गधा',
  'गधे',
  'बेवकूफ',
  'पागल',
];

export const BLOCKED_EMOJI = /🖕/u;

/** A message made only of these cannot hurt anybody, so it needs no AI call. */
export const HARMLESS_WORDS = new Set(
  `a after ago ahead all almost am amazing an and another any are at awesome back ball balls bat
  batter batting be beautiful been best better big boundary bowled bowler bowling boys brilliant but
  by bye can catch caught chance chase cheers clean close come comeback cricket day did do done down
  draw easy everyone excellent exciting fantastic far fielding final finally finish first for four
  fours from full game get getting go goes going gone good got great guys had happy has have hello hey
  hi high his hope how huge i in incredible innings is it its just keep last lets like line live lol
  long looking lost love lovely luck magic many match maximum me middle more much my near need needed
  needs never new next nice no not now of off oh ok on one only out over overs partnership perfect
  play played player players playing please point power powerplay pretty pressure rate ready really
  run runs safe same score scored see shot show single six sixes so some start still stop stump
  stumps super superb support sure take target team thanks that the their them then there these they
  this time to today tonight too top total two unbelievable under up very wait want was watch
  watching way we well were what when where who why wicket wickets wide will win winner winning wins
  with won wow yeah yes yet your
  accha acha aur bahut bhai chakka chalo chauka hai hain jeet jeetega kya mast namaste nahi shandar
  wah वाह शानदार बहुत अच्छा है क्या छक्का चौका जीत`.split(/\s+/),
);
