// Local-only reading practice: no course XP, server grades or AI calls.
export const PASS_SCORE = 8;
export function validAnswers(reading, answers) {
  return reading.questions.map((question, index) => {
    const value = answers?.[index];
    return Number.isInteger(value) && value >= 0 && value < question.options.length ? value : null;
  });
}
export function gradeReading(reading, answers) {
  const normalized = validAnswers(reading, answers);
  const complete = normalized.every(value => value !== null);
  const score = normalized.filter((value, index) => value === reading.questions[index].answer).length;
  return { complete, score, passed: complete && score >= PASS_SCORE, total: reading.questions.length };
}
export function restoreReading(reading, raw) {
  const answers = validAnswers(reading, raw?.answers);
  const finished = raw?.finished === true && gradeReading(reading, answers).complete;
  const best = Number.isInteger(raw?.best) && raw.best >= 0 && raw.best <= reading.questions.length ? raw.best : null;
  return { answers, finished, best: finished ? Math.max(best ?? 0, gradeReading(reading, answers).score) : best };
}

// Reader helpers. Reading time is an estimate at a learner pace, not a measured value.
export const READING_WPM = 130;
export const TEXT_SIZES = [90, 100, 112, 125, 140];
export const DEFAULT_TEXT_SIZE = 100;
export function wordCount(reading) {
  return reading.paragraphs.join(' ').trim().split(/\s+/).length;
}
export function readingMinutes(reading) {
  return Math.max(1, Math.round(wordCount(reading) / READING_WPM));
}
export function restoreTextSize(raw) {
  const value = Number(raw);
  return TEXT_SIZES.includes(value) ? value : DEFAULT_TEXT_SIZE;
}
export function stepTextSize(size, direction) {
  const index = TEXT_SIZES.indexOf(restoreTextSize(size)) + direction;
  return TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, index))];
}
// Share of the passage that has scrolled into view: 0 before its top enters the viewport,
// 1 once its bottom edge is visible.
export function readingProgress(top, height, viewport) {
  if (!(height > 0)) return 1;
  return Math.min(1, Math.max(0, (viewport - top) / height));
}
// Index of the paragraph being read: the last one whose top has passed the reading line.
export function currentParagraph(tops, line) {
  let current = 0;
  for (const [index, top] of tops.entries()) if (top <= line) current = index;
  return current;
}
// Contents entry for a passage without headings: its opening words.
export function paragraphLabel(text, words = 6) {
  const parts = text.trim().split(/\s+/);
  if (parts.length <= words) return parts.join(' ');
  return `${parts.slice(0, words).join(' ').replace(/[\s,.;:!?—–-]+$/u, '')}…`;
}
// One question's state for the question map and cards: open/answered before checking,
// correct/incorrect after.
export function questionStatus(reading, state, index) {
  const answer = state.answers[index];
  if (state.finished) return answer === reading.questions[index].answer ? 'correct' : 'incorrect';
  return answer === null || answer === undefined ? 'open' : 'answered';
}
// Dictionary key of the call to action that leads from the text to the test.
export function testActionKey(state) {
  if (state.finished) return 'reading.results';
  return state.answers.some(value => value !== null) ? 'reading.resume' : 'reading.startTest';
}
