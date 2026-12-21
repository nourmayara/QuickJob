"""Evidence-grounded explanations; no generated or inferred claims."""

from __future__ import annotations
from data_access import Mission,Worker

def explain(worker:Worker,mission:Mission,similarity:float,availability:bool,method:str="semantic")->dict:
    use_skill_ids=bool(worker.skill_ids and mission.required_skill_ids and len(worker.skill_ids)==len(worker.skill_names) and len(mission.required_skill_ids)==len(mission.required_skills))
    worker_keys=worker.skill_ids if use_skill_ids else [x.casefold() for x in worker.skill_names]
    required_keys=mission.required_skill_ids if use_skill_ids else [x.casefold() for x in mission.required_skills]
    worker_skills={key:name for key,name in zip(worker_keys,worker.skill_names)}
    required={key:name for key,name in zip(required_keys,mission.required_skills)}
    common=[name for key,name in required.items() if key in worker_skills]
    missing=[name for key,name in required.items() if key not in worker_skills]
    relevant=[{"title":x.title,"category":x.category} for x in worker.experiences if mission.category and x.category.casefold()==mission.category.casefold()]
    facts=[]
    if common:facts.append(f"{len(common)} compétence(s) obligatoire(s) correspondent.")
    if missing:facts.append(f"{len(missing)} compétence(s) obligatoire(s) ne figurent pas dans le profil structuré.")
    if relevant:facts.append(f"{len(relevant)} expérience(s) déclarée(s) dans la catégorie de la mission.")
    if worker.city and mission.city:facts.append("Même ville déclarée." if worker.city.casefold()==mission.city.casefold() else "Villes déclarées différentes; distance exacte inconnue.")
    score_name="semantic_similarity" if method=="semantic" else "tfidf_cosine_similarity"
    return {score_name:round(float(similarity),6),"score_semantics":"cosine similarity; not a success probability",
            "ranking_factors":[score_name],"common_skills":common,"missing_required_skills":missing,
            "availability_compatible":availability,"relevant_experiences":relevant,
            "geography":{"worker_city":worker.city or None,"mission_city":mission.city or None,"distance":None},"facts":facts}
