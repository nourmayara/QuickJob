"""Hard eligibility constraints, independent from semantic ranking."""

from __future__ import annotations
from dataclasses import dataclass
from data_access import Mission,Worker

@dataclass
class Eligibility:
    eligible:bool
    reasons:list[str]
    availability_compatible:bool

def overlaps(a,b,c,d):return a<d and b>c

def check_eligibility(worker:Worker,mission:Mission,engagements:list[tuple]=[],cancelled_worker_id:int|None=None,require_opt_in:bool=True)->Eligibility:
    reasons=[]
    if worker.suspended:reasons.append("worker_suspended")
    if require_opt_in and not worker.recommendation_opt_in:reasons.append("recommendation_opt_out")
    if cancelled_worker_id==worker.id:reasons.append("cancelled_worker_excluded")
    if mission.status!="PUBLISHED":reasons.append("mission_not_published")
    if mission.accepted_count>=mission.capacity:reasons.append("mission_capacity_full")
    use_skill_ids=bool(worker.skill_ids and mission.required_skill_ids)
    worker_skills=set(worker.skill_ids) if use_skill_ids else {x.casefold() for x in worker.skill_names}
    required_skills=set(mission.required_skill_ids) if use_skill_ids else {x.casefold() for x in mission.required_skills}
    if required_skills-worker_skills:reasons.append("missing_required_skills")
    availability=False
    if not mission.start_at or not mission.end_at:reasons.append("mission_schedule_missing")
    else:
        slots=[x for x in worker.availabilities if overlaps(x[0],x[1],mission.start_at,mission.end_at)]
        unavailable=any(x[2]=="UNAVAILABLE" for x in slots)
        conflict=any(overlaps(a,b,mission.start_at,mission.end_at) for a,b,*_ in engagements)
        if unavailable:reasons.append("declared_unavailable")
        if conflict:reasons.append("engagement_schedule_conflict")
        availability=not unavailable and not conflict
    return Eligibility(not reasons,reasons,availability)
