from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ShortText = Annotated[str, Field(min_length=1, max_length=200)]
Identifier = Annotated[str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.:-]+$")]
SkillName = Annotated[str, Field(min_length=1, max_length=200)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class TimeInterval(StrictModel):
    start_at: datetime
    end_at: datetime

    @model_validator(mode="after")
    def validate_interval(self):
        if self.start_at.tzinfo is None or self.start_at.utcoffset() is None or self.end_at.tzinfo is None or self.end_at.utcoffset() is None:
            raise ValueError("start_at and end_at must include a timezone")
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be later than start_at")
        return self


class AvailabilityInput(TimeInterval):
    kind: Literal["AVAILABLE", "UNAVAILABLE"]


class EngagementInput(TimeInterval):
    status: ShortText = "ACTIVE"


class ExperienceInput(StrictModel):
    title: ShortText
    category: Annotated[str, Field(max_length=200)] = ""
    description: Annotated[str, Field(max_length=4000)] = ""


class WorkerInput(StrictModel):
    id: Identifier
    city: Annotated[str, Field(max_length=200)] = ""
    suspended: bool = False
    recommendation_opt_in: bool = True
    skills: list[SkillName] = Field(default_factory=list, max_length=100)
    skill_ids: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(default_factory=list, max_length=100)
    preferences: list[ShortText] = Field(default_factory=list, max_length=50)
    experiences: list[ExperienceInput] = Field(default_factory=list, max_length=50)
    availabilities: list[AvailabilityInput] = Field(default_factory=list, max_length=200)
    engagements: list[EngagementInput] = Field(default_factory=list, max_length=200)


class MissionInput(StrictModel):
    id: Identifier
    title: ShortText
    description: Annotated[str, Field(min_length=1, max_length=10_000)]
    status: Literal["DRAFT", "PUBLISHED", "CLOSED", "CANCELLED", "COMPLETED"] = "PUBLISHED"
    category: Annotated[str, Field(max_length=200)] = ""
    city: Annotated[str, Field(max_length=200)] = ""
    start_at: datetime
    end_at: datetime
    capacity: int = Field(default=1, ge=1, le=10_000)
    accepted_count: int = Field(default=0, ge=0, le=10_000)
    required_skills: list[SkillName] = Field(default_factory=list, max_length=100)
    required_skill_ids: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(default_factory=list, max_length=100)
    optional_skills: list[SkillName] = Field(default_factory=list, max_length=100)
    optional_skill_ids: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def validate_schedule(self):
        if self.start_at.tzinfo is None or self.start_at.utcoffset() is None or self.end_at.tzinfo is None or self.end_at.utcoffset() is None:
            raise ValueError("start_at and end_at must include a timezone")
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be later than start_at")
        return self


class SkillExtractRequest(StrictModel):
    text: Annotated[str, Field(min_length=1, max_length=10_000)]
    top_k: int = Field(default=5, ge=1, le=20)


class SkillSuggestion(StrictModel):
    skill_id: str
    name: str
    suggestion_score: float
    above_threshold: bool


class SkillExtractResponse(StrictModel):
    threshold: float
    skills: list[SkillSuggestion]
    top_candidates: list[SkillSuggestion]
    catalog_version: str
    score_semantics: str
    human_confirmation_required: Literal[True] = True
    warning: str


class MissionsRequest(StrictModel):
    worker: WorkerInput
    missions: list[MissionInput] = Field(max_length=500)
    top_k: int = Field(default=5, ge=1, le=20)


class CandidatesRequest(StrictModel):
    mission: MissionInput
    candidates: list[WorkerInput] = Field(max_length=500)
    top_k: int = Field(default=5, ge=1, le=20)


class ReplacementsRequest(CandidatesRequest):
    cancelled_worker_id: Identifier


class RelevantExperience(StrictModel):
    title: str
    category: str


class Geography(StrictModel):
    worker_city: str | None
    mission_city: str | None
    distance: None = None


class MatchExplanation(StrictModel):
    semantic_similarity: float
    score_semantics: str
    ranking_factors: list[str]
    common_skills: list[str]
    missing_required_skills: list[str]
    availability_compatible: bool
    relevant_experiences: list[RelevantExperience]
    geography: Geography
    facts: list[str]


class RankedMatch(StrictModel):
    rank: int
    item_id: str
    similarity_score: float
    explanation: MatchExplanation


class ExcludedItem(StrictModel):
    item_id: str
    reasons: list[str]


class MatchingResponse(StrictModel):
    scenario: Literal["missions", "candidates", "replacements"]
    model: str
    score_semantics: str
    results: list[RankedMatch]
    excluded: list[ExcludedItem]
    automatic_assignment: Literal[False] = False


class HealthResponse(StrictModel):
    status: str


class ReadyResponse(StrictModel):
    ready: bool
    status: Literal["starting", "loading", "ready", "error"]
    models: dict[str, bool]
    startup_ms: float | None
    load_error: str | None


class ModelInfo(StrictModel):
    id: str
    version: str
    architecture: str
    limits: list[str]


class ModelsResponse(StrictModel):
    models: list[ModelInfo]
