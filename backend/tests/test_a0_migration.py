"""Real SQLite migration with foreign-key cascades enabled and populated children."""

from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from sqlalchemy import column, create_engine, event, insert, select, table, text

from alembic import command
from app.db.models import (
    Course,
    CourseVocabularyItem,
    Exercise,
    ExerciseSubmission,
    Lesson,
    LessonProgress,
    Profile,
    Progress,
    User,
    VocabularyItem,
)

# Columns added by revisions after the ones this test exercises.
LATER = {
    ("exercises", "letter_tiles"),
    ("exercise_submissions", "first_result"),
    ("lesson_progress", "test_finished_at"),
    *(
        ("vocabulary_items", name)
        for name in (
            "course_id",
            "pronunciation",
            "source",
            "interval_days",
            "repetitions",
            "last_reviewed_at",
        )
    ),
    ("course_vocabulary_items", "lesson_id"),
    ("course_vocabulary_items", "pronunciation"),
    ("course_vocabulary_items", "lexical_details"),
    ("profiles", "daily_lessons_goal"),
    ("profiles", "daily_words_goal"),
    ("profiles", "timezone"),
    ("profiles", "welcome_tour"),
}


def test_a0_constraint_keeps_foreign_key_children(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'a0.db'}")

    @event.listens_for(engine, "connect")
    def configure(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")
        connection.create_function("now", 0, lambda: datetime.now(UTC).isoformat())

    root = Path(__file__).resolve().parents[1]
    config = Config(str(root / "alembic.ini"))
    config.set_main_option("script_location", str(root / "alembic"))
    user, course, lesson, exercise = [uuid4() for _ in range(4)]
    with engine.connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "20261110_1200")
        connection.execute(
            insert(User).values(id=user, email="kept@example.com", password_hash="x")
        )
        connection.execute(
            text(
                "INSERT INTO profiles (id, user_id, display_name, xp) "
                "VALUES (:id, :user, 'Keep', 12)"
            ),
            {"id": uuid4().hex, "user": user.hex},
        )
        connection.execute(insert(Progress).values(user_id=user, lessons_started=1))
        connection.execute(
            insert(Course).values(
                id=course, slug="keep", title="Keep", description="Keep", level="A1"
            )
        )
        connection.execute(
            insert(Lesson).values(
                id=lesson,
                course_id=course,
                slug="keep-lesson",
                title="Keep",
                summary="Keep",
                theory="Keep",
                estimated_minutes=10,
            )
        )
        connection.execute(
            insert(Exercise).values(
                id=exercise,
                lesson_id=lesson,
                slug="keep-q",
                type="text",
                prompt="Keep",
                accepted_answers=["keep"],
            )
        )
        connection.execute(
            insert(ExerciseSubmission).values(
                user_id=user, exercise_id=exercise, answer="keep", completed=True, xp_awarded=True
            )
        )
        connection.execute(insert(LessonProgress).values(user_id=user, lesson_id=lesson))
        # Explicit columns: the models now have columns added by later revisions.
        connection.execute(
            insert(
                table(
                    "vocabulary_items",
                    *(column(n) for n in ("id", "user_id", "lesson_id", "word", "translation")),
                    *(column(n) for n in ("example", "learned")),
                )
            ).values(
                id=uuid4().hex,
                user_id=user.hex,
                lesson_id=lesson.hex,
                word="keep",
                translation="зберігати",
                example="",
                learned=False,
            )
        )
        connection.execute(
            insert(
                table(
                    "course_vocabulary_items",
                    *(column(n) for n in ("id", "course_id", "word", "translation", "example")),
                )
            ).values(
                id=uuid4().hex,
                course_id=course.hex,
                word="keep",
                translation="зберігати",
                example="",
            )
        )
        connection.commit()
        tables = [
            Course,
            Lesson,
            Exercise,
            ExerciseSubmission,
            LessonProgress,
            VocabularyItem,
            CourseVocabularyItem,
            Profile,
            Progress,
        ]
        before = {
            table: connection.execute(
                select(*(c for c in table.__table__.c if (c.table.name, c.name) not in LATER))
            ).all()
            for table in tables
        }
        connection.commit()
        command.upgrade(config, "20261110_1400")
        assert connection.scalar(text("PRAGMA foreign_keys")) == 1
        assert connection.execute(text("PRAGMA foreign_key_check")).all() == []
        assert {
            table: connection.execute(
                select(*(c for c in table.__table__.c if (c.table.name, c.name) not in LATER))
            ).all()
            for table in tables
        } == before
        connection.execute(
            insert(Course).values(slug="intro", title="Intro", description="Intro", level="A0")
        )
        connection.commit()
        with pytest.raises(RuntimeError, match="A0 courses exist"):
            command.downgrade(config, "20261110_1200")
        connection.rollback()
        connection.execute(text("DELETE FROM courses WHERE slug = 'intro'"))
        connection.commit()
        command.downgrade(config, "20261110_1200")
        command.upgrade(config, "20261110_1400")
        assert {
            table: connection.execute(
                select(*(c for c in table.__table__.c if (c.table.name, c.name) not in LATER))
            ).all()
            for table in tables
        } == before
        connection.commit()
        command.upgrade(config, "head")
        command.check(config)
    engine.dispose()
