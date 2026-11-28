"""Read-only catalog access: published courses and their published lessons.

Normal/public callers never receive unpublished content and translate `None`
into a non-revealing `404`. Only the separate authenticated local preview router
passes include_drafts=True, against its prepared isolated database. There are no
writes here; content is managed through seed/import operations.
"""

from dataclasses import dataclass

from sqlalchemy import ColumnElement, and_, func, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Course, Lesson
from app.modules.catalog.schemas import (
    CourseDetailResponse,
    CourseSummaryResponse,
    LessonDetailResponse,
    LessonSummaryResponse,
)
from app.modules.exercises import guidance
from app.modules.exercises.schemas import ExercisePublicResponse


@dataclass(frozen=True)
class CourseWithLessons:
    """A published course together with its published lessons."""

    course: Course
    lessons: list[Lesson]


def visible_course(include_drafts: bool = False) -> ColumnElement[bool]:
    """The catalog's course visibility rule, shared with per-course progress."""
    return true() if include_drafts else Course.is_published.is_(True)


def visible_lesson_of_course(include_drafts: bool = False) -> ColumnElement[bool]:
    """Join condition for the lessons that count toward a visible course."""
    return and_(
        Lesson.course_id == Course.id,
        true() if include_drafts else Lesson.is_published.is_(True),
    )


def _lesson_summary(lesson: Lesson) -> LessonSummaryResponse:
    return LessonSummaryResponse(
        id=lesson.id,
        slug=lesson.slug,
        title=lesson.title,
        summary=lesson.summary,
        position=lesson.position,
        estimated_minutes=lesson.estimated_minutes,
    )


async def list_published_courses(
    db: AsyncSession, *, level: str | None = None, include_drafts: bool = False
) -> list[CourseSummaryResponse]:
    """Published courses ordered by `position`, with a count of published lessons."""
    lesson_count = func.count(Lesson.id)
    statement = (
        select(Course, lesson_count)
        .outerjoin(Lesson, visible_lesson_of_course(include_drafts))
        .where(visible_course(include_drafts))
        .group_by(Course.id)
        .order_by(Course.position, Course.title)
    )
    if level is not None:
        statement = statement.where(Course.level == level)
    rows = (await db.execute(statement)).all()
    return [
        CourseSummaryResponse(
            id=course.id,
            slug=course.slug,
            title=course.title,
            description=course.description,
            level=course.level,
            lesson_count=count,
        )
        for course, count in rows
    ]


async def get_published_course(
    db: AsyncSession, slug: str, *, include_drafts: bool = False
) -> CourseWithLessons | None:
    """Return a published course and its published lessons, or `None`."""
    course = await db.scalar(
        select(Course).where(
            Course.slug == slug, (true() if include_drafts else Course.is_published.is_(True))
        )
    )
    if course is None:
        return None
    lessons = (
        (
            await db.execute(
                select(Lesson)
                .where(
                    Lesson.course_id == course.id,
                    (true() if include_drafts else Lesson.is_published.is_(True)),
                )
                .order_by(Lesson.position, Lesson.title)
            )
        )
        .scalars()
        .all()
    )
    return CourseWithLessons(course=course, lessons=list(lessons))


def to_course_detail(result: CourseWithLessons) -> CourseDetailResponse:
    course = result.course
    return CourseDetailResponse(
        id=course.id,
        slug=course.slug,
        title=course.title,
        description=course.description,
        level=course.level,
        lessons=[_lesson_summary(lesson) for lesson in result.lessons],
    )


async def get_published_lesson(
    db: AsyncSession, slug: str, *, include_drafts: bool = False
) -> tuple[Lesson, Course] | None:
    """Return a published lesson of a published course, or `None`."""
    row = (
        await db.execute(
            select(Lesson, Course)
            .join(Course, Lesson.course_id == Course.id)
            .where(
                Lesson.slug == slug,
                (true() if include_drafts else Lesson.is_published.is_(True)),
                (true() if include_drafts else Course.is_published.is_(True)),
            )
        )
    ).first()
    if row is None:
        return None
    lesson, course = row
    return lesson, course


def to_lesson_detail(
    lesson: Lesson, course: Course, exercises: list[ExercisePublicResponse]
) -> LessonDetailResponse:
    return LessonDetailResponse(
        id=lesson.id,
        slug=lesson.slug,
        title=lesson.title,
        summary=lesson.summary,
        theory=lesson.theory,
        position=lesson.position,
        estimated_minutes=lesson.estimated_minutes,
        course_slug=course.slug,
        course_title=course.title,
        level=course.level,
        guide=guidance.lesson_guide_for(lesson.slug),
        exercises=exercises,
    )
