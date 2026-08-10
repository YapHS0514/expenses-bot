from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_serializer


class OnboardingPrefsResponse(BaseModel):
    onboarding_completed_at: datetime | None = None
    tour_dismissed_at: datetime | None = None
    terms_accepted_at: datetime | None = None


class OnboardingPrefsPatch(BaseModel):
    onboarding_completed_at: datetime | None = None
    tour_dismissed_at: datetime | None = None
    terms_accepted_at: datetime | None = None


# Analytics anomaly threshold. Bounds mirror the NUMERIC(10,2) column: gt=0
# matches the CHECK constraint, le keeps a client from sending a value the
# column can't store (which would surface as a 500 from PostgREST).
MAX_ANOMALY_THRESHOLD = Decimal("99999999.99")


class AnomalyPrefsResponse(BaseModel):
    anomaly_threshold: Decimal

    @field_serializer("anomaly_threshold")
    def serialize_threshold(self, v: Decimal) -> float:
        # Same convention as ExpenseResponse.amount — the client compares this
        # against expense amounts, which arrive as plain JSON numbers.
        return float(v)


class AnomalyPrefsPatch(BaseModel):
    anomaly_threshold: Decimal = Field(gt=0, le=MAX_ANOMALY_THRESHOLD)
