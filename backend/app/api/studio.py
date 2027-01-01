"""ArchAI Studio API — procedural design, simulation and local AI copilot.

These endpoints are intentionally local-only: no external services, no API keys.
"""

from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.domains.studio.ai import handle_prompt
from app.domains.studio.data import FEATURES, ROOMS, SOILS, STYLES, TEMPLATES
from app.domains.studio.engine import generate_plan, normalize_land
from app.domains.studio.simulation import apply_scenario, simulate

router = APIRouter(prefix="/studio", tags=["ArchAI Studio"])


class PlanRequest(BaseModel):
    land: Dict[str, Any] = Field(default_factory=dict)
    config: Dict[str, Any] = Field(default_factory=dict)


class SimulateRequest(BaseModel):
    state: Dict[str, Any]


class ScenarioRequest(BaseModel):
    state: Dict[str, Any]
    action: str


class PromptRequest(BaseModel):
    prompt: str
    state: Optional[Dict[str, Any]] = None


@router.get("/catalog")
async def get_catalog() -> Dict[str, Any]:
    """Return the local library of templates, rooms, site features and styles."""
    return {
        "templates": list(TEMPLATES.values()),
        "rooms": ROOMS,
        "features": FEATURES,
        "soils": SOILS,
        "styles": STYLES,
        "engine": {"name": "ArchAI Local Engine", "version": "2.0", "offline": True},
    }


@router.post("/plan")
async def create_plan(request: PlanRequest) -> Dict[str, Any]:
    """Generate a complete architectural design + simulation from land and config."""
    try:
        result = generate_plan(request.land, request.config)
    except Exception as exc:  # pragma: no cover - defensive
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Plan generation failed: {exc}")
    state = result["state"]
    return {
        "state": state,
        "message": result["message"],
        "simulation": simulate(state),
    }


@router.post("/simulate")
async def run_simulation(request: SimulateRequest) -> Dict[str, Any]:
    """Run the full simulation suite for a given design state."""
    try:
        state = request.state
        if not state.get("design"):
            raise ValueError("Missing design in state")
        return {"simulation": simulate(state)}
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Simulation failed: {exc}")


@router.post("/scenario")
async def run_scenario(request: ScenarioRequest) -> Dict[str, Any]:
    """Simulate and apply a 'what can be done' scenario to the given state."""
    try:
        return apply_scenario(request.state, request.action)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Scenario failed: {exc}")


@router.post("/prompt")
async def run_prompt(request: PromptRequest) -> Dict[str, Any]:
    """Process a natural-language architectural request with the local ArchAI engine."""
    try:
        return handle_prompt(request.prompt, request.state)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"ArchAI could not process that: {exc}")
