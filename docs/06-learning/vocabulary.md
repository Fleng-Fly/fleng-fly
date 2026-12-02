# Vocabulary

My Words are user-owned VocabularyItem rows: word, translation, example, optional lesson link, learned and due_at. APIs scope reads/writes/history to the caller, support due/lesson filters and bounded pagination. Uniqueness is per user; insertion normalizes words. Lesson association requires visible content.

Course Words are shared CourseVocabularyItem rows linked to a published course,
inheriting its level. Learners can browse them by course or level.

Course Words offers one vocabulary test for each level from A0 to B2. Each
attempt selects up to 20 distinct published words from that level and uses the
same formats and results screen as Mixed Practice. The attempt resumes in the
same browser tab. Answers and results stay in the browser and do not update
the learner's saved words or review schedule.

Each of the five A0–B2 curriculum courses has 200 words and expressions, with 20
per lesson. The vocabulary tab lists the lesson's words. Practice includes ten
additional multiple-choice questions per lesson, alternating between English
and Ukrainian prompts. Completing a lesson collects its words in My Words.
Previously completed lessons collect newly added words when the learner opens
the dictionary.

Reviews append history and schedule 1-day retry or 7-day remembered intervals.
Direct learned updates schedule seven days or immediate due. Learners can manage
and practise their saved vocabulary in My Words.

## Extending Course Words

The long-term target is 25,000 distinct English entries across A0–B2. The
repository does not contain that many: it ships authored, course-level data and
two import tools. No tool downloads a dictionary, calls an AI provider or
replaces existing words, translations, lessons or user data. Levels and
translations in the bundled data are authored estimates, not certified CEFR
placements.

### Course-level CSV supplement

`backend/app/db/course_words_import.py` adds course-level EN–UK words from a
UTF-8 CSV with columns `level,word,translation,example` (`example` may be
empty; levels A0, A1, A2, B1, B2). The bundled
`backend/app/db/content/course-words-extra.csv` holds 581 authored entries and
is applied idempotently by `npm run db:prepare`. Entries attach to the published
course of their level, not to a lesson, so finishing a lesson does not add them
to My Words.

To import a larger dictionary you are licensed to use, place it under
`backend/app/db/content/` and preview first; the command writes only with
`--apply`:

```bash
npm run db:course-words -- --csv app/db/content/course-words-25000.csv --require-target
npm run db:course-words -- --csv app/db/content/course-words-25000.csv --require-target --apply
```

The importer skips normalized duplicates, stops adding distinct terms at the
target (`--target`, default 25,000) and, with `--require-target`, refuses a file
that cannot reach it.

### Sourced JSONL releases

`backend/app/db/import_vocabulary.py` validates and imports sourced JSONL records
(level, lesson link, lexical details, provenance) into a prepared SQLite test
database given by `--test-database`; it previews unless `--apply` is passed.
`backend/app/db/build_vocabulary_pilot.py` rebuilds the pilot shard
`backend/app/db/content/vocabulary-pilot.jsonl` (13 words) from the reviewed
manifest `vocabulary-pilot.csv`. The importer accepts already-assigned records;
it does not choose levels or lemmatize word forms.

Pilot attribution: dictionary data comes from the
[English–Ukrainian KOReader Dicts](https://danielgregorini.github.io/koreader-dicts/en/en-uk/)
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), with
attribution to Princeton WordNet 3.0 and English Wiktionary via
Kaikki/wiktextract. Example sentences come from Tatoeba under
[CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/), with each
English and Ukrainian sentence keeping its own link and author attribution.
Keep this attribution when redistributing the data; see
[sources and licenses](../curriculum-sources-and-licenses.md) for other sources.

Not yet done: a full sourced dataset, semantic checks of distractors at full
scale, and load, browser and phone testing with 25,000 entries.

[Section index](README.md) · [Documentation home](../README.md)
