from datetime import datetime

from pydantic import BaseModel


class OnboardingPrefsResponse(BaseModel):
    onboarding_completed_at: datetime | None = None
    tour_dismissed_at: datetime | None = None
    terms_accepted_at: datetime | None = None


class OnboardingPrefsPatch(BaseModel):
    onboarding_completed_at: datetime | None = None
    tour_dismissed_at: datetime | None = None
    terms_accepted_at: datetime | None = None
