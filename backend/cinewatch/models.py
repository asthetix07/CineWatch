from typing import Literal
from pydantic import BaseModel, Field, ConfigDict, field_validator, PositiveInt
from .taxonomy import CURRENT, MOODS, GENRES, WEIGHTS


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Filters(Strict):
    max_runtime: int | None = Field(None, ge=1, le=600)
    languages: list[str] = Field(default_factory=list, max_length=20)
    company: Literal["alone","partner","friends","family"] | None = None
    intensity: Literal["light","balanced","intense"] | None = None
    period: Literal["classic","2000s","2010s","2020s"] | None = None
    excluded_genres: list[int] = Field(default_factory=list, max_length=19)
    gems: bool = False

    @field_validator("languages")
    @classmethod
    def codes(cls, values):
        if any(not (v.isascii() and v.isalpha() and len(v)==2) for v in values):
            raise ValueError("Invalid language")
        return values

    @field_validator("excluded_genres")
    @classmethod
    def genres(cls, values):
        if not set(values) <= GENRES.keys():
            raise ValueError("Unknown genre")
        return values


class Profile(Strict):
    current_moods: list[str] = Field(default_factory=list, max_length=2)
    desired_moods: list[str] = Field(min_length=1,max_length=2)
    partner_moods: list[str] = Field(default_factory=list,max_length=2)
    reference_tmdb_id: PositiveInt | None = None
    preferences: Filters = Filters()
    excluded_movie_ids: list[PositiveInt] = Field(default_factory=list,max_length=5000)
    taste: dict[str,float] = Field(default_factory=dict,max_length=128)
    weights: dict[str,float] = Field(default_factory=dict,max_length=6)
    limit: int = Field(12,ge=1,le=30)

    @field_validator("current_moods","desired_moods","partner_moods")
    @classmethod
    def moods(cls, values, info):
        options = CURRENT if info.field_name=="current_moods" else MOODS
        if len(set(values))!=len(values) or not set(values)<=options.keys():
            raise ValueError("Choose distinct supported moods")
        return values

    @field_validator("weights","taste")
    @classmethod
    def values(cls, values, info):
        if info.field_name=="weights":
            if not set(values)<=WEIGHTS["reference"].keys() or any(not 0<=x<=100 for x in values.values()):
                raise ValueError("Invalid ranking weights")
        elif any(len(k)>20 or not -1<=v<=1 for k,v in values.items()):
            raise ValueError("Invalid preference")
        return values


class PersonalizedProfile(Profile):
    # The homepage can match a library before the viewer takes the quiz.
    desired_moods: list[str] = Field(default_factory=list, max_length=2)
    liked_movie_ids: list[PositiveInt] = Field(default_factory=list, max_length=5000)
    saved_movie_ids: list[PositiveInt] = Field(default_factory=list, max_length=5000)
