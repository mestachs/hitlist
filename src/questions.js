// Question types: how a guess is checked against the release year and what it is worth.
export const QUESTIONS = {
  beforeAfter2000: {
    input: "choice",
    points: 1,
    check: (year, answer) => (answer === "before" ? year < 2000 : year >= 2000),
  },
  decade: {
    input: "decade",
    points: 2,
    check: (year, answer) => Math.floor(year / 10) === Math.floor(answer / 10),
  },
  year4: {
    input: "year",
    points: 2,
    check: (year, answer) => Math.abs(year - answer) <= 4,
  },
  year2: {
    input: "year",
    points: 3,
    check: (year, answer) => Math.abs(year - answer) <= 2,
  },
};

export const EXACT_BONUS = 2;

export function randomQuestion() {
  const types = Object.keys(QUESTIONS);
  return types[Math.floor(Math.random() * types.length)];
}

export function evaluate(type, song, answer) {
  const question = QUESTIONS[type];
  const year = Number(song.releaseYear);
  const correct = question.check(year, answer);
  const exact = question.input === "year" && Number(answer) === year;
  const points = correct ? question.points + (exact ? EXACT_BONUS : 0) : 0;
  return { correct, exact, points };
}

export function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
