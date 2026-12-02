import { getCourse, listCourses } from './api.js';

const dashboard = '/dashboard';
const courses = '/courses';
const courseWords = '/course-words';
const vocabulary = '/vocabulary';
const settings = '/settings';

// Resolve an example from the published catalog, including on installations with different slugs.
async function courseSlug(signal) {
  return (await listCourses({ signal })).find((course) => course.lessonCount > 0)?.slug;
}

async function courseRoute(signal) {
  const slug = await courseSlug(signal);
  return slug ? `/course?slug=${encodeURIComponent(slug)}` : null;
}

async function lessonRoute(signal) {
  const slug = await courseSlug(signal);
  if (!slug) return null;
  const lesson = (await getCourse(slug, { signal })).lessons[0];
  return lesson ? `/lesson?slug=${encodeURIComponent(lesson.slug)}` : null;
}

export const learningRoute = dashboard;
export const coursesRoute = courses;

export const accountSteps = [
  { key: 'dashboard', route: dashboard, target: '#hero-cta' },
  { key: 'dailyGoals', route: dashboard, target: '#daily-goals .section-heading' },
  { key: 'courses', route: courses, target: '#course-filters' },
  { key: 'course', route: courseRoute, target: '.catalog-lesson' },
  { key: 'lesson', route: lessonRoute, target: '#tab-theory' },
  { key: 'lessonPractice', route: lessonRoute, target: '#tab-practice' },
  { key: 'courseWords', route: courseWords, target: '#course-word-search' },
  { key: 'tests', route: courseWords, target: 'a[href="/vocabulary?mode=mixed"]' },
  { key: 'myWords', route: vocabulary, target: '#word-modes' },
  { key: 'testPlayer', route: `${vocabulary}?mode=mixed&level=A1`, target: '#word-practice button[data-tour-test-skip]' },
  { key: 'reading', route: '/reading', target: '#reading-filters' },
  { key: 'placement', route: '/placement-test', target: '#placement-start:enabled' },
  { key: 'ai', route: dashboard, target: '.ai-launcher' },
  { key: 'progress', route: '/progress', target: '.progress-metrics > :first-child' },
  { key: 'leaderboard', route: '/leaderboard', target: '#leaderboard-body table th' },
  { key: 'profile', route: settings, target: '.settings-banner' },
  { key: 'settings', route: settings, target: '#language-select' },
  { key: 'restartStep', route: settings, target: '#restart-tutorial' },
];

export const guestSteps = [
  { key: 'guestStart', route: '/', target: '.hero-actions' },
  { key: 'guestFlow', route: '/', target: '#how-title' },
];
