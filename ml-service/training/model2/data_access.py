"""Read-only QuickJob repository and text representations for model 2."""

from __future__ import annotations

import hashlib
import sqlite3
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_DB = HERE.parents[2] / "prisma" / "dev.db"


def pseudonym(kind: str, value: int) -> str:
    digest = hashlib.sha256(f"quickjob-model2:{kind}:{value}".encode()).hexdigest()[:16]
    return f"{kind}_{digest}"


def from_db_datetime(value: object) -> datetime | None:
    if value is None: return None
    if isinstance(value, (int, float)):
        seconds = float(value) / 1000 if float(value) > 10_000_000_000 else float(value)
        return datetime.fromtimestamp(seconds, timezone.utc)
    text = str(value).replace("Z", "+00:00")
    try: return datetime.fromisoformat(text).replace(tzinfo=timezone.utc) if "+" not in text[-6:] else datetime.fromisoformat(text)
    except ValueError: return None


@dataclass
class Experience:
    title: str
    category: str = ""
    description: str = ""
    started_at: datetime | None = None
    ended_at: datetime | None = None


@dataclass
class Worker:
    id: int
    city: str = ""
    suspended: bool = False
    recommendation_opt_in: bool = False
    legacy_skills: str = ""
    skill_names: list[str] = field(default_factory=list)
    preferences: list[str] = field(default_factory=list)
    experiences: list[Experience] = field(default_factory=list)
    availabilities: list[tuple[datetime, datetime, str]] = field(default_factory=list)
    skill_ids: list[str] = field(default_factory=list)

    @property
    def public_id(self) -> str: return pseudonym("worker", self.id)

    def text(self) -> str:
        parts = [f"Compétences: {', '.join(self.skill_names)}" if self.skill_names else self.legacy_skills,
                 f"Préférences: {', '.join(self.preferences)}" if self.preferences else ""]
        parts += ["Expérience: " + " | ".join(filter(None, [x.title, x.category, x.description])) for x in self.experiences]
        return "\n".join(part.strip() for part in parts if part and part.strip()) or "Profil professionnel non renseigné"


@dataclass
class Mission:
    id: int
    title: str
    description: str
    status: str
    category: str = ""
    city: str = ""
    start_at: datetime | None = None
    end_at: datetime | None = None
    capacity: int = 1
    accepted_count: int = 0
    required_skills: list[str] = field(default_factory=list)
    optional_skills: list[str] = field(default_factory=list)
    required_skill_ids: list[str] = field(default_factory=list)
    optional_skill_ids: list[str] = field(default_factory=list)

    @property
    def public_id(self) -> str: return pseudonym("mission", self.id)

    def text(self) -> str:
        parts = [self.title, self.description, f"Catégorie: {self.category}" if self.category else "",
                 f"Compétences obligatoires: {', '.join(self.required_skills)}" if self.required_skills else "",
                 f"Compétences optionnelles: {', '.join(self.optional_skills)}" if self.optional_skills else ""]
        return "\n".join(part.strip() for part in parts if part and part.strip())


class QuickJobRepository:
    def __init__(self, path: Path = DEFAULT_DB):
        self.path = path

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(f"file:{self.path.resolve().as_posix()}?mode=ro&immutable=1", uri=True)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA query_only=ON")
        return connection

    def workers(self) -> list[Worker]:
        with closing(self.connect()) as db:
            base = db.execute("SELECT id,city,suspended,recommendationOptIn,coalesce(skills,'') skills FROM User WHERE role='TRAVAILLEUR'").fetchall()
            workers = {row["id"]: Worker(row["id"], row["city"] or "", bool(row["suspended"]), bool(row["recommendationOptIn"]), row["skills"]) for row in base}
            for row in db.execute("SELECT ws.workerId,s.name FROM WorkerSkill ws JOIN Skill s ON s.id=ws.skillId"):
                if row["workerId"] in workers: workers[row["workerId"]].skill_names.append(row["name"])
            for row in db.execute("SELECT workerId,category FROM WorkerCategoryPreference"):
                if row["workerId"] in workers: workers[row["workerId"]].preferences.append(row["category"])
            for row in db.execute("SELECT workerId,title,coalesce(category,'') category,coalesce(description,'') description,startedAt,endedAt FROM WorkExperience"):
                if row["workerId"] in workers: workers[row["workerId"]].experiences.append(Experience(row["title"],row["category"],row["description"],from_db_datetime(row["startedAt"]),from_db_datetime(row["endedAt"])))
            for row in db.execute("SELECT workerId,startAt,endAt,kind FROM Availability"):
                if row["workerId"] in workers:
                    start,end=from_db_datetime(row["startAt"]),from_db_datetime(row["endAt"])
                    if start and end: workers[row["workerId"]].availabilities.append((start,end,row["kind"]))
            return list(workers.values())

    def missions(self) -> list[Mission]:
        with closing(self.connect()) as db:
            rows = db.execute("""SELECT m.id,m.title,m.description,m.status,coalesce(m.category,'') category,
                coalesce(m.city,'') city,m.date,m.startTime,m.endTime,m.capacity,
                sum(CASE WHEN a.status='ACCEPTED' THEN 1 ELSE 0 END) accepted
                FROM Mission m LEFT JOIN Application a ON a.missionId=m.id GROUP BY m.id""").fetchall()
            missions = {}
            for row in rows:
                day=from_db_datetime(row["date"]);start=end=None
                if day and row["startTime"] and row["endTime"]:
                    try:
                        start=datetime.combine(day.date(),datetime.strptime(row["startTime"],"%H:%M").time(),day.tzinfo)
                        end=datetime.combine(day.date(),datetime.strptime(row["endTime"],"%H:%M").time(),day.tzinfo)
                        if end<=start: end=end+timedelta(days=1)
                    except (ValueError,TypeError): pass
                missions[row["id"]]=Mission(row["id"],row["title"],row["description"],row["status"],row["category"],row["city"],start,end,row["capacity"],row["accepted"] or 0)
            for row in db.execute("SELECT ms.missionId,s.name,ms.required FROM MissionSkill ms JOIN Skill s ON s.id=ms.skillId"):
                if row["missionId"] in missions:
                    (missions[row["missionId"]].required_skills if row["required"] else missions[row["missionId"]].optional_skills).append(row["name"])
            return list(missions.values())

    def applicant_ids(self, mission_id: int) -> list[int]:
        with closing(self.connect()) as db:
            return [row[0] for row in db.execute("SELECT workerId FROM Application WHERE missionId=?",(mission_id,))]

    def engagement_intervals(self, worker_id: int) -> list[tuple[datetime,datetime,str]]:
        with closing(self.connect()) as db:
            rows=db.execute("""SELECT e.startAt,e.endAt,e.status FROM Engagement e JOIN Application a ON a.id=e.applicationId
                WHERE a.workerId=? AND e.status NOT IN ('CANCELLED','COMPLETED')""",(worker_id,)).fetchall()
        return [(a,b,row["status"]) for row in rows if (a:=from_db_datetime(row["startAt"])) and (b:=from_db_datetime(row["endAt"]))]
