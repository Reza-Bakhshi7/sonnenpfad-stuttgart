"""Mobility profiles: what they exclude, how they weigh a way, and what is given up step by step.

Must stay equal to src/engine/profiles.js and src/engine/costs.js; tests/server-parity.test.js compares both.
"""

import math

REFERENCE_COMMIT = "dbee3295afc0cc429d8f9b1d23fa95bd6c342227"
PROFILES = {
    "standard": dict(slopeMode="none", speedMpm=75, ascentMinutesPer10m=1),
    "wheelchair": dict(
        avoidSteps=True,
        avoidEscalators=True,
        avoidPoorSurface=True,
        avoidWheelchairNo=True,
        maxSlope=6,
        slopeMode="both",
        slopeFactor=0.9,
        surfaceFactor=1.3,
        wayFactor=1.1,
        wheelchairFactor=1.4,
        unknownFactor=0.65,
        speedMpm=60,
        ascentMinutesPer10m=1.4,
    ),
    "powerWheelchair": dict(
        avoidSteps=True,
        avoidEscalators=True,
        avoidPoorSurface=True,
        avoidWheelchairNo=True,
        maxSlope=10,
        slopeMode="both",
        slopeFactor=0.55,
        surfaceFactor=1,
        wayFactor=1,
        wheelchairFactor=1.1,
        unknownFactor=0.5,
        speedMpm=75,
        ascentMinutesPer10m=0.5,
    ),
    "walkingAid": dict(
        avoidSteps=True,
        avoidEscalators=True,
        avoidPoorSurface=True,
        maxSlope=10,
        slopeMode="both",
        slopeFactor=0.65,
        surfaceFactor=0.9,
        wayFactor=0.7,
        benchFactor=1.2,
        shelterFactor=0.35,
        unknownFactor=0.45,
        speedMpm=50,
        ascentMinutesPer10m=1.6,
    ),
    "vision": dict(
        slopeMode="none",
        wayFactor=0.9,
        crossingFactor=1.5,
        stairGuidanceFactor=1.2,
        unknownFactor=0.25,
        speedMpm=65,
        ascentMinutesPer10m=1.1,
    ),
    "stroller": dict(
        avoidSteps=True,
        avoidEscalators=True,
        avoidPoorSurface=True,
        maxSlope=12,
        slopeMode="both",
        slopeFactor=0.7,
        downhillFactor=0.25,
        surfaceFactor=1,
        wayFactor=1.2,
        benchFactor=0.35,
        unknownFactor=0.4,
        speedMpm=65,
        ascentMinutesPer10m=1.2,
    ),
}


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def resolved_options(options=None):
    options = dict(options or {})
    profile = options.get("mobilityProfile") or "standard"
    if profile not in (*PROFILES, "custom"):
        raise ValueError("Unsupported mobility profile")
    if options.get("preference", "balanced") not in ("balanced", "shade", "sun"):
        raise ValueError("Unsupported preference")
    return {**({} if profile == "custom" else PROFILES[profile]), **options}


def signed_slope(edge, forward=True):
    raw = edge.get("sf")
    if not finite(raw):
        dz = edge.get("dz")
        raw = math.copysign(abs(edge.get("s", 0)), dz) if finite(dz) and abs(dz) > 0.01 else None
    return None if raw is None else raw if forward else -raw


def edge_allowed(edge, options, forward=True):
    if options.get("avoidSteps") and edge.get("steps"):
        return False
    if options.get("avoidEscalators") and edge.get("escalator"):
        return False
    if options.get("avoidPoorSurface") and edge.get("surface") == 3:
        return False
    if options.get("avoidWheelchairNo") and edge.get("wheelchair") == 3:
        return False
    slope = signed_slope(edge, forward)
    return not (options.get("maxSlope") and slope is not None and abs(slope) > options["maxSlope"])


def cost_multiplier(edge, options, shade=0, forward=True):
    preference = options.get("preference", "balanced")
    exposure = 1 - shade if preference == "shade" else shade if preference == "sun" else 0
    solar = options.get("solarWeight")
    solar = max(0, min(1, solar if finite(solar) else 1))
    directed = signed_slope(edge, forward)
    mode = options.get("slopeMode") or ("both" if options.get("gentle") else "none")
    cost = 1 + exposure * 1.6 * solar
    if mode != "none":
        slope = (
            24
            if directed is None
            else max(0, directed)
            if mode == "uphill"
            else max(0, -directed)
            if mode == "downhill"
            else abs(directed)
        )
        factor = options.get("slopeFactor")
        cost += min(5, slope / 6) * (1 if factor is None else factor)
    if options.get("downhillFactor") and directed is not None:
        cost += min(3, max(0, -directed) / 8) * options["downhillFactor"]
    if options.get("surfaceFactor"):
        cost += (2.5 if edge.get("surface") == 3 else 0.7 if edge.get("surface") == 2 else 0) * options[
            "surfaceFactor"
        ]
    if options.get("wayFactor"):
        cost += (1.7 if edge.get("way") == 3 else 0.35 if edge.get("way") == 2 else 0) * options["wayFactor"]
    if options.get("wheelchairFactor"):
        cost += (4 if edge.get("wheelchair") == 3 else 1.3 if edge.get("wheelchair") == 2 else 0) * options[
            "wheelchairFactor"
        ]
    if options.get("crossingFactor") and edge.get("crossing"):
        cost += (2.4 if edge["crossing"] == 1 else 0.55 if edge["crossing"] == 2 else 0) * options[
            "crossingFactor"
        ]
    if options.get("stairGuidanceFactor") and edge.get("steps"):
        # Preserve the current core formula exactly (not multiplied by factor).
        cost += (0 if edge.get("handrail") else 1.2) + (0 if edge.get("tactile") else 1.2)
    if options.get("benchFactor"):
        bench = edge.get("bench")
        # A bench at 0 m is the best case; only a missing value means "none within 1000 m" (?? in costs.js).
        cost += (
            min(2, max(0, (min(1000 if bench is None else bench, 1000) - 100) / 450)) * options["benchFactor"]
        )
    if options.get("shelterFactor"):
        shelter = edge.get("shelter")
        cost += (
            min(1.2, max(0, (min(1000 if shelter is None else shelter, 1000) - 200) / 650))
            * options["shelterFactor"]
        )
    if options.get("unknownFactor"):
        unknown = int(edge.get("surface") == 0) + int(not finite(edge.get("sf")))
        unknown += int(bool(options.get("avoidWheelchairNo")) and edge.get("wheelchair") == 0)
        cost += unknown * options["unknownFactor"]
    return cost


def directed_costs(edge, options=None, shade=None):
    if not finite(edge.get("l")) or edge["l"] <= 0:
        raise ValueError("Invalid edge length")
    options = resolved_options(options)
    if options.get("preference") in ("shade", "sun") and (not finite(shade) or not 0 <= shade <= 1):
        raise ValueError("Shadow fraction is required; unknown is not zero")

    def cost(forward):
        if (forward and edge.get("dir") == -1) or (not forward and edge.get("dir") == 1):
            return -1
        if not edge_allowed(edge, options, forward):
            return -1
        return edge["l"] * cost_multiplier(edge, options, shade or 0, forward)

    return dict(cost=cost(True), reverse_cost=cost(False))


def relaxation_tiers(options=None):
    current = resolved_options(options)
    tiers = [dict(options=dict(current), relaxed_criteria=[])]
    relaxed = []
    for key, label, value in [
        ("maxSlope", "maxSlope", 0),
        ("avoidPoorSurface", "poorSurface", False),
        ("avoidWheelchairNo", "wheelchairNo", False),
        ("avoidEscalators", "escalators", False),
        ("avoidSteps", "steps", False),
    ]:
        if current.get(key):
            current[key] = value
            relaxed.append(label)
            tiers.append(dict(options=dict(current), relaxed_criteria=list(relaxed)))
    return tiers
