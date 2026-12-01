"""XP integrity: only a correct, server-graded first attempt earns an exercise's points.

Covers first attempts, retries after the answer was shown, repeats, self-check, lesson
completion, preserved historical XP and the leaderboard. The race tests give every
request its own session and connection (a SQLite file, or an isolated PostgreSQL schema
when TEST_DATABASE_URL is set), so concurrent submissions really interleave in the
database instead of queueing on one shared connection.
"""

import asyncio
import os
import uuid
from collections.abc import AsyncGenerator
from dataclasses import dataclass

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.base import Base
from app.db.models import ExerciseSubmission, LessonProgress, Profile, Progress
from app.db.seed import seed_catalog
from app.db.session import get_db
from app.main import app

LESSON = "greetings-and-introductions"
SUBMIT = f"/api/v1/lessons/{LESSON}/submit"
PROGRESS = f"/api/v1/lessons/{LESSON}/progress"
PASSWORD = "correct-horse-battery"
# Seeded answers: q1 single choice, q2 short text, q3 self-check.
RIGHT = {"q1": "a", "q2": "Nice to meet you too"}
WRONG = {"q1": "b", "q2": "Nice to see you"}
RACERS = 8


@dataclass
class Learner:
    token: str
    user_id: uuid.UUID

    @property
    def auth(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}


async def register(client: AsyncClient, name: str = "learner") -> Learner:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": f"{name}-{uuid.uuid4().hex[:8]}@example.com",
            "password": PASSWORD,
            "displayName": name.title(),
        },
    )
    assert response.status_code == 201, response.text
    token = response.json()["accessToken"]
    me = await client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {token}"})
    return Learner(token, uuid.UUID(me.json()["id"]))


async def exercises(client: AsyncClient) -> dict[str, dict]:
    body = (await client.get(f"/api/v1/lessons/{LESSON}")).json()
    return {item["slug"].rsplit("-", 1)[1]: item for item in body["exercises"]}


async def submit(client, learner, exercise, answer=None, *, assessment=None, attempts=None):
    payload: dict = {"exerciseId": exercise["id"], "answer": answer}
    if assessment is not None:
        payload["selfAssessment"] = assessment
    if attempts is not None:
        payload["expectedAttempts"] = attempts
    return await client.post(SUBMIT, json=payload, headers=learner.auth)


async def profile_xp(client: AsyncClient, learner: Learner) -> int:
    return (await client.get("/api/v1/users/me", headers=learner.auth)).json()["xp"]


# ── Shared-session client (fast, sequential scenarios) ─────────────────────────


@pytest_asyncio.fixture
async def seeded_client(client: AsyncClient, db_session: AsyncSession) -> AsyncClient:
    await seed_catalog(db_session)
    return client


async def test_first_attempt_correct_awards_points_once(seeded_client: AsyncClient) -> None:
    client = seeded_client
    learner = await register(client)
    items = await exercises(client)
    points = items["q1"]["points"]
    assert points > 0
    first = (await submit(client, learner, items["q1"], RIGHT["q1"])).json()
    assert first["isCorrect"] is True and first["xpAwarded"] == points == first["points"]
    state = first["lesson"]["exercises"][0]
    assert state["firstOutcome"] == "correct" and state["pointsAwarded"] == points
    assert first["lesson"]["xpEarned"] == points
    assert await profile_xp(client, learner) == points
    # Repeating the same correct answer, several times, never adds XP.
    for _ in range(4):
        repeat = (await submit(client, learner, items["q1"], RIGHT["q1"])).json()
        assert repeat["isCorrect"] is True and repeat["xpAwarded"] == 0
    assert await profile_xp(client, learner) == points
    assert (await client.get(PROGRESS, headers=learner.auth)).json()["xpEarned"] == points


async def test_wrong_first_attempt_earns_nothing_even_when_corrected(
    seeded_client: AsyncClient,
) -> None:
    client = seeded_client
    learner = await register(client)
    items = await exercises(client)
    for key in ("q1", "q2"):
        wrong = (await submit(client, learner, items[key], WRONG[key])).json()
        assert wrong["isCorrect"] is False and wrong["xpAwarded"] == 0
        # The response reveals the answer for learning; using it later earns no XP.
        assert wrong["correctOptionId"] or wrong["acceptedAnswers"]
        right = (await submit(client, learner, items[key], RIGHT[key])).json()
        assert right["isCorrect"] is True and right["completed"] is True
        assert right["xpAwarded"] == 0
        again = (await submit(client, learner, items[key], RIGHT[key])).json()
        assert again["xpAwarded"] == 0
    progress = (await client.get(PROGRESS, headers=learner.auth)).json()
    assert [row["firstOutcome"] for row in progress["exercises"][:2]] == ["incorrect", "incorrect"]
    assert [row["firstAnswer"] for row in progress["exercises"][:2]] == ["b", WRONG["q2"]]
    assert [row["pointsAwarded"] for row in progress["exercises"][:2]] == [0, 0]
    assert progress["exercisesCompleted"] == 2 and progress["xpEarned"] == 0
    assert await profile_xp(client, learner) == 0


async def test_skipped_first_attempt_and_lesson_retry_flow_earn_nothing(
    seeded_client: AsyncClient,
) -> None:
    """The first pass then the in-app retry (expectedAttempts) cannot buy back XP."""
    client = seeded_client
    learner = await register(client)
    items = await exercises(client)
    assert (await submit(client, learner, items["q1"], WRONG["q1"], attempts=0)).status_code == 200
    skipped = (await submit(client, learner, items["q2"], None, attempts=0)).json()
    assert skipped["isCorrect"] is None and skipped["xpAwarded"] == 0
    last = await submit(
        client, learner, items["q3"], "Good morning", assessment="incorrect", attempts=0
    )
    assert last.json()["lesson"]["testFinishedAt"]
    for key in ("q1", "q2"):
        retry = (await submit(client, learner, items[key], RIGHT[key], attempts=1)).json()
        assert retry["isCorrect"] is True and retry["xpAwarded"] == 0
    done = (
        await submit(client, learner, items["q3"], "Good morning", assessment="correct", attempts=1)
    ).json()
    assert done["lesson"]["completed"] is True
    assert done["lesson"]["xpEarned"] == 0
    assert await profile_xp(client, learner) == 0


async def test_self_check_completes_without_xp(seeded_client: AsyncClient) -> None:
    client = seeded_client
    learner = await register(client)
    items = await exercises(client)
    # Public data advertises no XP for an exercise the server cannot grade.
    assert items["q3"]["type"] == "self_check" and items["q3"]["points"] == 0
    preview = await client.post(
        f"/api/v1/lessons/{LESSON}/self-check/preview",
        json={"exerciseId": items["q3"]["id"], "answer": "Good morning"},
        headers=learner.auth,
    )
    assert preview.status_code == 200 and preview.json()["modelAnswer"]
    marked = (await submit(client, learner, items["q3"], "anything", assessment="correct")).json()
    assert marked["isCorrect"] is True and marked["completed"] is True
    assert marked["xpAwarded"] == 0 and marked["points"] == 0 and marked["modelAnswer"]
    assert marked["lesson"]["exercises"][2]["pointsAwarded"] == 0
    assert await profile_xp(client, learner) == 0


async def test_completed_lesson_repeated_awards_no_more_xp(seeded_client: AsyncClient) -> None:
    client = seeded_client
    learner = await register(client)
    items = await exercises(client)
    await submit(client, learner, items["q1"], RIGHT["q1"])
    await submit(client, learner, items["q2"], RIGHT["q2"])
    finished = (
        await submit(client, learner, items["q3"], "Good morning", assessment="correct")
    ).json()
    expected = items["q1"]["points"] + items["q2"]["points"]
    assert finished["lesson"]["completed"] is True and finished["lesson"]["xpEarned"] == expected
    me_before = await profile_xp(client, learner)
    stats_before = (await client.get("/api/v1/progress/me", headers=learner.auth)).json()
    # Go through the whole lesson again, answering everything (right and wrong).
    for _ in range(2):
        for key in ("q1", "q2"):
            for answer in (WRONG[key], RIGHT[key]):
                assert (await submit(client, learner, items[key], answer)).json()["xpAwarded"] == 0
        again = await submit(client, learner, items["q3"], "Good morning", assessment="correct")
        assert again.json()["xpAwarded"] == 0
    assert me_before == expected == await profile_xp(client, learner)
    stats = (await client.get("/api/v1/progress/me", headers=learner.auth)).json()
    assert stats["lessonsCompleted"] == stats_before["lessonsCompleted"] == 1
    assert stats["studyMinutes"] == stats_before["studyMinutes"]
    assert stats["xp"] == expected


async def test_historical_xp_is_kept_and_reported(
    seeded_client: AsyncClient, db_session: AsyncSession
) -> None:
    """XP granted under the earlier rules (a corrected retry) is neither removed nor repeated."""
    client = seeded_client
    learner = await register(client, "veteran")
    items = await exercises(client)
    exercise_id = uuid.UUID(items["q1"]["id"])
    db_session.add(
        ExerciseSubmission(
            user_id=learner.user_id,
            exercise_id=exercise_id,
            answer="a",
            is_correct=True,
            completed=True,
            xp_awarded=True,
            attempts=2,
            first_result={"answer": "b", "outcome": "incorrect"},
        )
    )
    db_session.add(
        LessonProgress(
            user_id=learner.user_id,
            lesson_id=uuid.UUID((await client.get(f"/api/v1/lessons/{LESSON}")).json()["id"]),
            status="in_progress",
        )
    )
    await db_session.execute(
        update(Profile).where(Profile.user_id == learner.user_id).values(xp=40)
    )
    await db_session.commit()
    db_session.expunge_all()
    points = items["q1"]["points"]
    progress = (await client.get(PROGRESS, headers=learner.auth)).json()
    assert progress["exercises"][0]["pointsAwarded"] == points
    assert progress["xpEarned"] == points
    assert await profile_xp(client, learner) == 40
    # New activity follows the new rules and leaves the earlier total in place.
    assert (await submit(client, learner, items["q1"], "a")).json()["xpAwarded"] == 0
    assert (await submit(client, learner, items["q2"], RIGHT["q2"])).json()["xpAwarded"] == (
        items["q2"]["points"]
    )
    assert await profile_xp(client, learner) == 40 + items["q2"]["points"]
    board = (await client.get("/api/v1/leaderboard", headers=learner.auth)).json()
    assert board["currentUser"]["xp"] == 40 + items["q2"]["points"]


async def test_leaderboard_reflects_first_try_results(seeded_client: AsyncClient) -> None:
    client = seeded_client
    accurate = await register(client, "accurate")
    corrected = await register(client, "corrected")
    items = await exercises(client)
    for key in ("q1", "q2"):
        await submit(client, accurate, items[key], RIGHT[key])
        await submit(client, corrected, items[key], WRONG[key])
        await submit(client, corrected, items[key], RIGHT[key])
    expected = items["q1"]["points"] + items["q2"]["points"]
    board = (await client.get("/api/v1/leaderboard", headers=accurate.auth)).json()
    ranked = [(row["displayName"], row["xp"]) for row in board["entries"]]
    assert ranked[:2] == [("Accurate", expected), ("Corrected", 0)]
    assert board["currentUser"]["rank"] == 1
    other = (await client.get("/api/v1/leaderboard", headers=corrected.auth)).json()
    assert other["currentUser"]["xp"] == 0 and other["currentUser"]["rank"] == 2


# ── Independent connections: real concurrent requests ─────────────────────────


@pytest_asyncio.fixture
async def racing(tmp_path) -> AsyncGenerator[tuple[AsyncClient, async_sessionmaker], None]:
    test_url = os.environ.get("TEST_DATABASE_URL")
    schema = "fleng_xp_" + uuid.uuid4().hex
    if test_url:
        from app.core.config import Settings

        url = Settings(database_url=test_url).database_url
        engine = create_async_engine(
            url, pool_size=RACERS + 2, connect_args={"server_settings": {"search_path": schema}}
        )
        async with engine.begin() as connection:
            await connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    else:
        engine = create_async_engine(
            f"sqlite+aiosqlite:///{tmp_path / 'race.db'}", connect_args={"timeout": 30}
        )

        @event.listens_for(engine.sync_engine, "connect")
        def _foreign_keys(dbapi_connection, _record) -> None:  # type: ignore[no-untyped-def]
            dbapi_connection.execute("PRAGMA foreign_keys=ON")

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        await seed_catalog(session)

    async def _own_session() -> AsyncGenerator[AsyncSession, None]:
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db] = _own_session
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            yield client, factory
    finally:
        app.dependency_overrides.clear()
        if test_url:
            async with engine.begin() as connection:
                await connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        await engine.dispose()


async def stored(factory, learner: Learner, exercise: dict):
    async with factory() as session:
        row = await session.scalar(
            select(ExerciseSubmission).where(
                ExerciseSubmission.user_id == learner.user_id,
                ExerciseSubmission.exercise_id == uuid.UUID(exercise["id"]),
            )
        )
        xp = await session.scalar(select(Profile.xp).where(Profile.user_id == learner.user_id))
        progress = await session.scalar(select(Progress).where(Progress.user_id == learner.user_id))
        return row, xp, progress


async def race(client, learner, exercise, answer, count=RACERS):
    responses = await asyncio.gather(
        *(submit(client, learner, exercise, answer) for _ in range(count))
    )
    assert [response.status_code for response in responses] == [200] * count, [
        response.text for response in responses if response.status_code != 200
    ]
    return [response.json() for response in responses]


async def test_parallel_identical_first_answers_award_once(racing) -> None:
    client, factory = racing
    learner = await register(client)
    items = await exercises(client)
    results = await race(client, learner, items["q1"], RIGHT["q1"])
    points = items["q1"]["points"]
    assert sorted(result["xpAwarded"] for result in results) == [0] * (RACERS - 1) + [points]
    row, xp, _ = await stored(factory, learner, items["q1"])
    assert xp == points
    assert row.attempts == RACERS and row.xp_awarded is True
    assert row.first_result == {"answer": "a", "outcome": "correct"}


async def test_parallel_corrections_after_a_wrong_first_answer_award_nothing(racing) -> None:
    client, factory = racing
    learner = await register(client)
    items = await exercises(client)
    assert (await submit(client, learner, items["q1"], WRONG["q1"])).json()["xpAwarded"] == 0
    results = await race(client, learner, items["q1"], RIGHT["q1"])
    assert all(result["isCorrect"] is True and result["xpAwarded"] == 0 for result in results)
    row, xp, _ = await stored(factory, learner, items["q1"])
    assert xp == 0 and row.xp_awarded is False and row.completed is True
    assert row.attempts == RACERS + 1
    assert row.first_result == {"answer": "b", "outcome": "incorrect"}


async def test_parallel_mixed_first_answers_keep_one_first_result(racing) -> None:
    """Right and wrong answers race for the first attempt: XP exists only if a right one won."""
    client, factory = racing
    learner = await register(client)
    items = await exercises(client)
    responses = await asyncio.gather(
        *(
            submit(client, learner, items["q1"], RIGHT["q1"] if index % 2 else WRONG["q1"])
            for index in range(RACERS)
        )
    )
    assert {response.status_code for response in responses} == {200}
    row, xp, _ = await stored(factory, learner, items["q1"])
    won = row.first_result["outcome"] == "correct"
    assert xp == (items["q1"]["points"] if won else 0)
    assert row.xp_awarded is won
    assert sum(response.json()["xpAwarded"] for response in responses) == xp


async def test_parallel_final_answers_complete_the_lesson_once(racing) -> None:
    client, factory = racing
    learner = await register(client)
    items = await exercises(client)
    await submit(client, learner, items["q1"], RIGHT["q1"])
    await submit(client, learner, items["q3"], "Good morning", assessment="correct")
    results = await race(client, learner, items["q2"], RIGHT["q2"])
    assert all(result["lesson"]["completed"] for result in results)
    assert sum(result["xpAwarded"] for result in results) == items["q2"]["points"]
    _, xp, progress = await stored(factory, learner, items["q2"])
    assert xp == items["q1"]["points"] + items["q2"]["points"]
    assert progress.lessons_completed == 1 and progress.lessons_started == 1
    async with factory() as session:
        study = await session.scalar(
            select(Progress.study_minutes).where(Progress.user_id == learner.user_id)
        )
    assert study == (await client.get(f"/api/v1/lessons/{LESSON}")).json()["estimatedMinutes"]
