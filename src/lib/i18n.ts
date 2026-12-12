/**
 * UI translations for the two supported languages.
 *
 * Macedonian stays the default, because the game itself (letters, dictionary,
 * verified words) is Macedonian. English only changes the interface text.
 */

export type Language = "mk" | "en";

export const LANGUAGES: readonly Language[] = ["mk", "en"];

export const DEFAULT_LANGUAGE: Language = "mk";

/** Placeholder values are written as {name} and filled in by `translate`. */
type Vars = Record<string, string | number>;

const mk = {
  /* Shared */
  brandFirst: "Брза",
  brandSecond: "географија",
  dailyChallenge: "Дневен предизвик",
  liveBadge: "Во живо",
  dayLabel: "Ден #{day}",
  timeLabel: "Време",
  you: "(ти)",
  copied: "Копирано!",
  backHome: "Назад на почетна",
  defaultPlayer: "Играч",

  /* Intro */
  gamesPlayed: "Одиграни",
  streak: "Низа",
  bestScore: "Рекорд",
  streakDays: "д",
  yesterdayChallenge: "Вчерашен предизвик",
  scoreLine: "{score} поени · {time}",
  howToPlay: "Како се игра",
  rule1: "Една буква, шест категории и стоперка.",
  rule2: "Нема временско ограничување — играш додека не притиснеш „Завршив“.",
  rule3: "Буквата се открива дури кога ќе го започнеш предизвикот.",
  rule4: "Секој одговор мора да започнува со таа буква.",
  rule5: "Точен одговор носи 10 поени; за 6/6 под 01:00 има уште +10 бонус.",
  rule6: "Еден обид дневно — нов предизвик на полноќ.",
  playWithFriends: "Играј со пријатели",
  playWithFriendsText: "Соба во живо: иста буква за сите, прв „СТОП!“ и заеднички резултати.",
  yourNickname: "Твој прекар",
  nicknameHint: "Се прикажува во дневната ранг-листа. Ако го оставиш празно, играш како „{name}“.",
  points: "Поени",
  pointsValid: "Точен",
  pointsDuplicate: "Повторен",
  pointsMiss: "Неточно",
  pointsBonus: "Бонус 6/6 · +10",
  pointsNote:
    "Секој точен одговор носи 10 поени — од речникот или потврден од проверката. Истиот збор во две категории носи 5. Ако сите шест се точни: +10 под 01:00, +5 под 01:30.",
  startButton: "Започни го денешниот предизвик",
  startHint: "Буквата се открива по започнувањето.",
  loadingChallenge: "Се вчитува денешниот предизвик…",

  /* Play */
  answersStartWith: "Сите одговори започнуваат со буквата",
  answerPlaceholder: "{label} на {letter}",
  finish: "Завршив",
  finishHint: "Нема временско ограничување — притисни „Завршив“ кога ќе завршиш.",

  /* Review */
  yourResult: "Твојот резултат",
  finishedWith: "Завршено со „Завршив“",
  totalPoints: "Вкупно поени",
  speedBonus: "Бонус 6/6: +{points}",
  attemptOver: "Обидот за денес е завршен. Нова буква и нови одговори на полноќ.",
  howScored: "Како се бодува",
  scoreCorrect: "{points} — валиден одговор",
  scoreDuplicate: "{points} — ист збор во две категории",
  scoreMiss: "{points} — невалиден или празен одговор",
  scoreBonus: "Бонус 6/6 — +10 под 01:00, +5 под 01:30",
  scoringNote:
    "Секој точен одговор носи 10 поени, без разлика дали е од речникот или потврден од проверката. Бонусот се добива само кога сите шест категории се точни.",
  reviewPlayText: "Денешниот обид е готов — сега отвори соба во живо со код.",
  nextChallenge: "Нов предизвик за",
  nextChallengeText: "Нова буква и нови одговори на полноќ по скопско време.",
  share: "Сподели резултат",
  shareDaily: "Брза географија #{day} — {score} поени ({time}){bonus}{rank}",
  shareBonus: " · ⚡ +{points}",
  shareRank: " | #{rank} денес",

  /* Leaderboard */
  leaderboard: "Дневна ранг-листа",
  leaderboardUnavailable: "Ранг-листата моментално не е достапна.",
  leaderboardEmpty: "Денес сè уште нема резултати.",
  leaderboardLoading: "Се вчитува ранг-листата…",
  placeColumn: "Место",
  playerColumn: "Играч",
  pointsColumn: "Поени",
  rankOutside: "Твојот резултат не е меѓу првите 50 денес.",
  rankLine: "Твој пласман: #{rank} од {total} денес",

  /* Score rows */
  tierValid: "Точен",
  tierDuplicate: "Повторен",
  tierMiss: "Неточно",
  tierInvalid: "Невалидно",
  reasonMatch: "Најдено во речникот",
  reasonVerified: "Потврдено од проверката",
  reasonRejected: "Не е потврдено како валиден збор за категоријата",
  reasonUnverified: "Не е во речникот и проверката не беше достапна",
  reasonDuplicate: "Истиот збор е употребен во друга категорија",
  reasonEmpty: "Нема одговор",
  reasonWrongLetter: "Не започнува со бараната буква",
  reasonTooShort: "Прекраток одговор — потребни се барем 2 букви",
  wrongLetterWith: "Не започнува со буквата {letter}",
  noAnswer: "Нема одговор",
  firstToday: "Прв што го напишал денес!",
  rarityPercent: "Го напишале {percent}% од играчите",
  checkingAnswers: "Се проверуваат одговорите…",
  checkingAnswersText: "Проверуваме неколку одговори што не се во речникот. Ова трае само момент.",

  /* Multiplayer entry */
  roomsNeedSupabase:
    "Собите во живо бараат Supabase врска. Дневниот предизвик работи и без неа.",
  roomNickname: "Име во собата",
  createRoom: "Креирај соба",
  creatingRoom: "Се создава соба…",
  joinWithCode: "Влези со код",
  joining: "Се влегува…",
  roomCodeLabel: "Код на соба",
  codeLength: "Кодот има точно {count} знаци.",

  /* Errors */
  errorGeneric: "Нешто тргна наопаку.",
  errorOff: "Игрите во живо не се достапни во ова издание.",
  errorNetwork: "Врската е слаба — обиди се повторно.",
  errorNotFound: "Нема соба со тој код.",
  errorInProgress: "Играта во таа соба е во тек.",
  errorInProgressJoin: "Играта во оваа соба е во тек. Влези кога ќе заврши рундата.",
  errorCode: "Не успеавме да создадеме соба — обиди се повторно.",
  errorSchema: "Табелите за соба не се создадени — изврши supabase/schema.sql.",

  /* Lobby */
  liveRoom: "Соба во живо",
  copyLink: "Копирај линк",
  linkHint: "/room/{code} · прати го линкот на Viber или WhatsApp",
  players: "Играчи",
  hostBadge: "Домаќин",
  needTwoPlayers: "Потребни се барем 2 играчи за да почне играта.",
  categories: "Категории",
  lockedCategoriesHint: "Четирите основни се заклучени. Домаќинот ги избира другите две.",
  rounds: "Рунди",
  roundsHint: "Секоја рунда е нова буква, иста за сите во собата.",
  slotLabel: "Слот {slot}",
  badgeDictionary: "речник",
  badgeFree: "слободна",
  categoryPlaceholder: "Или напиши своја категорија",
  categorySlotLabel: "Категорија за слот {slot}",
  waitingHostStart: "Чекаме домаќинот да ја започне играта…",
  starting: "Се започнува…",
  startGame: "Започни игра",
  startHintReady: "Првата буква се открива веднаш по започнувањето.",
  startHintWaiting: "Чекаме уште барем еден играч.",

  /* Round */
  reroll: "🎲 Смени буква",
  roundLabel: "Рунда {round}/{total} · {code}",
  stopBy: "{name} стисна СТОП!",
  stopRemaining: "Имаш уште {seconds}с да допишеш!",
  submitted: "Одговорите се испратени.",
  answersLocked: "Одговорите се заклучени.",
  waitingOthers: "Уште {seconds}с за другите играчи.",
  checkingShort: "Се проверуваат одговорите…",
  timeUpSending: "Времето истече — ги праќаме твоите одговори…",
  stopRule: "Кога некој ќе стисне „СТОП!“, имаш уште {seconds} секунди да допишеш.",
  submitButton: "Завршив (Испрати)",
  sentCheck: "Испратено ✓",
  stopFilled: "СТОП! (Завршив)",
  stop: "СТОП!",
  roundFooterCountingDown: "Можеш да испратиш и порано — тајмерот истекува за {seconds}с.",
  roundFooterSubmitted: "Твоите одговори се заклучени. Чекаме ги другите…",
  roundFooterTimeUp: "Времето истече — се праќаат одговорите.",
  roundFooterFilled: "Имаш сите шест — стисни за да им дадеш 10 секунди на другите.",
  roundFooterProgress: "{filled}/{total} пополнети. Првиот „СТОП!“ го стартува тајмерот.",

  /* Room review */
  roundResults: "Резултати од рундата",
  stillChecking: "Уште се проверуваат некои одговори…",
  allChecked: "Сите одговори се проверени",
  roundHeader: "Рунда {round}/{total} · соба {code}",
  roundPointsNote: "Овие поени се додаваат на вкупниот резултат кога домаќинот ќе ја затвори рундата.",
  roomScoringUnique: "{points} — единствен точен во собата",
  roomScoringValid: "{points} — точен, но и други имаат точен",
  roomScoringShared: "{points} — ист збор со друг или повторен",
  roomScoringEmpty: "0 — празно, неточно или погрешна буква",
  roomScoringNote:
    "Ако проверката одбие вистински одговор, другите играчи можат да го одобрат. Кога мнозинството ќе гласа, поените веднаш се пресметуваат повторно.",
  finalResults: "Конечни резултати",
  nextRound: "Следна рунда",
  lastRoundNote: "Ова беше последната рунда.",
  nextRoundNote: "Следи рунда {round} од {total}.",
  waitingHostContinue: "Чекаме домаќинот да продолжи…",
  badgeUnique: "Уникатен",
  badgeValid: "Точен",
  badgeShared: "Ист збор",
  badgeRepeat: "Повторен",
  badgeRejected: "Неточно",
  badgeEmpty: "Празно",
  youLabel: "Ти",
  approvedByRoom: "Одобрено од собата",
  approve: "Одобри",
  approvalVotes: "Гласови за одобрување:",

  /* Podium */
  roomEnd: "Соба {code} · крај на играта",
  yourPlaceLine: "Твоето место: #{place} од {total}",
  winner: "Победник",
  placeN: "{place}. место",
  others: "Останати",
  podiumShareNote: "Сподели само пласманот — поените се доволни, одговорите остануваат во собата.",
  playAgain: "Играј повторно",
  hostCanReset: "Домаќинот може да ја ресетира собата за нова игра.",
  shareRoomTitle: "Брза географија — Игра со пријатели",
  shareRoomLine: "Соба {code} · {rounds} рунди",

  /* Room gate and notices */
  joinRoomTitle: "Влези во собата",
  gateText: "Избери како ќе те видат другите играчи. Истата буква за сите, прв „СТОП!“.",
  join: "Влези",
  roomNotAvailableTitle: "Собата не е достапна",
  roomNotAvailableText:
    "Игрите во живо бараат Supabase врска, која не е поставена во ова издание. Дневниот предизвик работи нормално.",
  roomNotReadyTitle: "Собите не се подготвени",
  roomNotReadyText:
    "Табелите за игра со пријатели сè уште не се создадени во базата. Изврши го supabase/schema.sql во Supabase SQL Editor, па отвори ја собата повторно.",
  roomMissingTitle: "Собата не постои или веќе завршила",
  roomMissingText:
    "Провери го кодот од линкот. Собата можеби е избришана или играта во неа веќе завршила — прашај го домаќинот за нов линк.",
  roomFinishedText: "Оваа игра веќе заврши. Барај нов линк од домаќинот за нова игра.",
  roomWeakTitle: "Врската е слаба",
  roomWeakText: "Не успеавме да ја вчитаме собата. Обиди се повторно за неколку секунди.",
  loadingRoom: "Се вчитува собата…",
} as const;

type TranslationKey = keyof typeof mk;

const en: Record<TranslationKey, string> = {
  /* Shared */
  brandFirst: "Fast",
  brandSecond: "Geography",
  dailyChallenge: "Daily challenge",
  liveBadge: "Live",
  dayLabel: "Day #{day}",
  timeLabel: "Time",
  you: "(you)",
  copied: "Copied!",
  backHome: "Back to home",
  defaultPlayer: "Player",

  /* Intro */
  gamesPlayed: "Played",
  streak: "Streak",
  bestScore: "Best",
  streakDays: "d",
  yesterdayChallenge: "Yesterday's challenge",
  scoreLine: "{score} points · {time}",
  howToPlay: "How to play",
  rule1: "One letter, six categories and a stopwatch.",
  rule2: "There is no time limit — you play until you press “I'm done”.",
  rule3: "The letter is revealed only when you start the challenge.",
  rule4: "Every answer must start with that letter.",
  rule5: "A correct answer gives 10 points; 6/6 under 01:00 adds +10 more.",
  rule6: "One try a day — a new challenge at midnight.",
  playWithFriends: "Play with friends",
  playWithFriendsText: "Live room: the same letter for everyone, first “STOP!” and shared results.",
  yourNickname: "Your nickname",
  nicknameHint: "It shows in the daily leaderboard. If you leave it empty, you play as “{name}”.",
  points: "Points",
  pointsValid: "Correct",
  pointsDuplicate: "Repeated",
  pointsMiss: "Wrong",
  pointsBonus: "6/6 bonus · +10",
  pointsNote:
    "Every correct answer gives 10 points — from the dictionary or confirmed by the check. The same word in two categories gives 5. If all six are correct: +10 under 01:00, +5 under 01:30.",
  startButton: "Start today's challenge",
  startHint: "The letter is revealed after you start.",
  loadingChallenge: "Loading today's challenge…",

  /* Play */
  answersStartWith: "All answers start with the letter",
  answerPlaceholder: "{label} starting with {letter}",
  finish: "I'm done",
  finishHint: "There is no time limit — press “I'm done” when you finish.",

  /* Review */
  yourResult: "Your result",
  finishedWith: "Finished with “I'm done”",
  totalPoints: "Total points",
  speedBonus: "6/6 bonus: +{points}",
  attemptOver: "Today's attempt is over. A new letter and new answers at midnight.",
  howScored: "How scoring works",
  scoreCorrect: "{points} — a valid answer",
  scoreDuplicate: "{points} — the same word in two categories",
  scoreMiss: "{points} — an invalid or empty answer",
  scoreBonus: "6/6 bonus — +10 under 01:00, +5 under 01:30",
  scoringNote:
    "Every correct answer gives 10 points, whether it comes from the dictionary or the check. The bonus comes only when all six categories are correct.",
  reviewPlayText: "Today's attempt is done — now open a live room with a code.",
  nextChallenge: "Next challenge in",
  nextChallengeText: "A new letter and new answers at midnight, Skopje time.",
  share: "Share result",
  shareDaily: "Fast Geography #{day} — {score} points ({time}){bonus}{rank}",
  shareBonus: " · ⚡ +{points}",
  shareRank: " | #{rank} today",

  /* Leaderboard */
  leaderboard: "Daily leaderboard",
  leaderboardUnavailable: "The leaderboard is not available right now.",
  leaderboardEmpty: "No results today yet.",
  leaderboardLoading: "Loading the leaderboard…",
  placeColumn: "Place",
  playerColumn: "Player",
  pointsColumn: "Points",
  rankOutside: "Your result is not in today's top 50.",
  rankLine: "Your place: #{rank} of {total} today",

  /* Score rows */
  tierValid: "Correct",
  tierDuplicate: "Repeated",
  tierMiss: "Wrong",
  tierInvalid: "Invalid",
  reasonMatch: "Found in the dictionary",
  reasonVerified: "Confirmed by the check",
  reasonRejected: "Not confirmed as a valid word for this category",
  reasonUnverified: "Not in the dictionary, and the check was unavailable",
  reasonDuplicate: "The same word is used in another category",
  reasonEmpty: "No answer",
  reasonWrongLetter: "It does not start with the required letter",
  reasonTooShort: "Too short — at least 2 letters are needed",
  wrongLetterWith: "It does not start with the letter {letter}",
  noAnswer: "No answer",
  firstToday: "First to write it today!",
  rarityPercent: "{percent}% of players wrote it",
  checkingAnswers: "Checking the answers…",
  checkingAnswersText: "We are checking a few answers that are not in the dictionary. This takes a moment.",

  /* Multiplayer entry */
  roomsNeedSupabase: "Live rooms need a Supabase connection. The daily challenge works without it.",
  roomNickname: "Name in the room",
  createRoom: "Create room",
  creatingRoom: "Creating the room…",
  joinWithCode: "Join with code",
  joining: "Joining…",
  roomCodeLabel: "Room code",
  codeLength: "The code is exactly {count} characters.",

  /* Errors */
  errorGeneric: "Something went wrong.",
  errorOff: "Live games are not available in this edition.",
  errorNetwork: "The connection is weak — try again.",
  errorNotFound: "There is no room with that code.",
  errorInProgress: "The game in that room is running.",
  errorInProgressJoin: "The game in this room is running. Join when the round ends.",
  errorCode: "We could not create the room — try again.",
  errorSchema: "The room tables are not created — run supabase/schema.sql.",

  /* Lobby */
  liveRoom: "Live room",
  copyLink: "Copy link",
  linkHint: "/room/{code} · send the link on Viber or WhatsApp",
  players: "Players",
  hostBadge: "Host",
  needTwoPlayers: "At least 2 players are needed to start the game.",
  categories: "Categories",
  lockedCategoriesHint: "The four main categories are locked. The host picks the other two.",
  rounds: "Rounds",
  roundsHint: "Each round has a new letter, the same for everyone in the room.",
  slotLabel: "Slot {slot}",
  badgeDictionary: "dictionary",
  badgeFree: "free",
  categoryPlaceholder: "Or type your own category",
  categorySlotLabel: "Category for slot {slot}",
  waitingHostStart: "Waiting for the host to start the game…",
  starting: "Starting…",
  startGame: "Start game",
  startHintReady: "The first letter is revealed right after the start.",
  startHintWaiting: "We are waiting for at least one more player.",

  /* Round */
  reroll: "🎲 Change letter",
  roundLabel: "Round {round}/{total} · {code}",
  stopBy: "{name} pressed STOP!",
  stopRemaining: "You have {seconds}s left to finish!",
  submitted: "Your answers are sent.",
  answersLocked: "Your answers are locked.",
  waitingOthers: "{seconds}s left for the other players.",
  checkingShort: "Checking the answers…",
  timeUpSending: "Time is up — sending your answers…",
  stopRule: "When someone presses “STOP!”, you have {seconds} more seconds to finish.",
  submitButton: "I'm done (send)",
  sentCheck: "Sent ✓",
  stopFilled: "STOP! (I'm done)",
  stop: "STOP!",
  roundFooterCountingDown: "You can send earlier — the timer runs out in {seconds}s.",
  roundFooterSubmitted: "Your answers are locked. Waiting for the others…",
  roundFooterTimeUp: "Time is up — the answers are being sent.",
  roundFooterFilled: "You have all six — press to give the others 10 seconds.",
  roundFooterProgress: "{filled}/{total} filled. The first “STOP!” starts the timer.",

  /* Room review */
  roundResults: "Round results",
  stillChecking: "Some answers are still being checked…",
  allChecked: "All answers are checked",
  roundHeader: "Round {round}/{total} · room {code}",
  roundPointsNote: "These points are added to the total when the host closes the round.",
  roomScoringUnique: "{points} — the only correct answer in the room",
  roomScoringValid: "{points} — correct, but other players are also correct",
  roomScoringShared: "{points} — the same word as another player, or repeated",
  roomScoringEmpty: "0 — empty, wrong or the wrong letter",
  roomScoringNote:
    "If the check rejects a real answer, the other players can approve it. When the majority votes, the points are recalculated at once.",
  finalResults: "Final results",
  nextRound: "Next round",
  lastRoundNote: "That was the last round.",
  nextRoundNote: "Next is round {round} of {total}.",
  waitingHostContinue: "Waiting for the host to continue…",
  badgeUnique: "Unique",
  badgeValid: "Correct",
  badgeShared: "Same word",
  badgeRepeat: "Repeated",
  badgeRejected: "Wrong",
  badgeEmpty: "Empty",
  youLabel: "You",
  approvedByRoom: "Approved by the room",
  approve: "Approve",
  approvalVotes: "Votes to approve:",

  /* Podium */
  roomEnd: "Room {code} · game over",
  yourPlaceLine: "Your place: #{place} of {total}",
  winner: "Winner",
  placeN: "Place {place}",
  others: "Others",
  podiumShareNote: "Share only the ranking — the points are enough, the answers stay in the room.",
  playAgain: "Play again",
  hostCanReset: "The host can reset the room for a new game.",
  shareRoomTitle: "Fast Geography — Play with friends",
  shareRoomLine: "Room {code} · {rounds} rounds",

  /* Room gate and notices */
  joinRoomTitle: "Join the room",
  gateText: "Choose how the other players see you. The same letter for everyone, first “STOP!”.",
  join: "Join",
  roomNotAvailableTitle: "The room is not available",
  roomNotAvailableText:
    "Live games need a Supabase connection, which is not set up in this edition. The daily challenge works normally.",
  roomNotReadyTitle: "The rooms are not ready",
  roomNotReadyText:
    "The tables for playing with friends are not created in the database yet. Run supabase/schema.sql in the Supabase SQL Editor, then open the room again.",
  roomMissingTitle: "The room does not exist or has already ended",
  roomMissingText:
    "Check the code in the link. The room may have been deleted, or the game in it has already ended — ask the host for a new link.",
  roomFinishedText: "This game has already ended. Ask the host for a new link.",
  roomWeakTitle: "The connection is weak",
  roomWeakText: "We could not load the room. Try again in a few seconds.",
  loadingRoom: "Loading the room…",
};

const DICTIONARY: Record<Language, Record<TranslationKey, string>> = { mk, en };

/** Text for one key, with {placeholders} filled in. Unknown keys return the key. */
export function translate(language: Language, key: TranslationKey, vars?: Vars): string {
  const template = DICTIONARY[language][key] ?? DICTIONARY[DEFAULT_LANGUAGE][key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

export type Translate = (key: TranslationKey, vars?: Vars) => string;

/**
 * English names for the built-in categories. Rooms store the Macedonian name,
 * so a custom category the host typed is shown exactly as typed.
 */
const CATEGORY_NAMES_EN: Readonly<Record<string, string>> = {
  Држава: "Country",
  Град: "City",
  Река: "River",
  Планина: "Mountain",
  Растение: "Plant",
  Животно: "Animal",
  "Позната личност": "Famous person",
  "Филм / Серија": "Film / Series",
  "Храна / Пијалак": "Food / Drink",
  "Спорт / Клуб": "Sport / Club",
  Предмет: "Object",
  Бренд: "Brand",
  Категорија: "Category",
};

/** Display name of a category in the chosen language. */
export function localizeCategoryName(name: string, language: Language): string {
  if (language === "mk") return name;
  return CATEGORY_NAMES_EN[name] ?? name;
}
