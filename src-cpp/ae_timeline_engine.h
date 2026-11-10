#pragma once
#include <stdint.h>
#include <stddef.h>

/* ============================================================================
 * Cosmic Nix v5.0 — Native After Effects Timeline Engine (TDB / BEE / TLW)
 * Derived from Adobe After Effects 2026 C++ Architecture:
 *   - TDB.dll       : TDB_StreamBase, TDB_ParamLayerStream, ReadKeyframes,
 *                     Cubic Bezier / Hermite velocity & temporal influence
 *   - BEE.dll       : BEE_Layer, BEE_AVLayer, BEE_KeyScrap, BEE_MarkerStream,
 *                     BEE_TimeRemapStream, SplitLayer_2158, TimeStretch_2024
 *   - AfterFXLib.dll: TLW (Timeline Window), TimeNeedle_Scrub, CPaneItemRuler,
 *                     SetWorkAreaStart/End, TrimComptoWorkArea, QuickEase
 * ============================================================================ */

#ifdef __cplusplus
extern "C" {
#endif

typedef enum TDB_InterpMode {
    TDB_INTERP_LINEAR      = 0,
    TDB_INTERP_EASY_EASE   = 1,
    TDB_INTERP_EASE_IN     = 2,
    TDB_INTERP_EASE_OUT    = 3,
    TDB_INTERP_HOLD        = 4,
    TDB_INTERP_AUTO_BEZIER = 5
} TDB_InterpMode;

typedef struct TDB_Keyframe {
    int32_t frame;
    double  value;
    double  speedIn;
    double  speedOut;
    double  influenceIn;   /* 0.1 .. 100.0 (%) */
    double  influenceOut;  /* 0.1 .. 100.0 (%) */
    int32_t interpMode;    /* TDB_InterpMode */
} TDB_Keyframe;

typedef struct BEE_LayerRange {
    int32_t id;
    int32_t startFrame;
    int32_t durationFrames;
    int32_t inPoint;
    int32_t outPoint;
    double  stretchPercent; /* 10.0 .. 1000.0 (%) */
} BEE_LayerRange;

/* ── TDB Stream Evaluation (Cubic Bezier Temporal + Velocity Solver) ─────── */
double TDB_SolveCubicBezierX(double x1, double x2, double targetX);

double TDB_EvaluateSegment(
    const TDB_Keyframe* k0,
    const TDB_Keyframe* k1,
    double currentFrame,
    double fps
);

double TDB_EvaluateStreamAtFrame(
    const TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    double currentFrame,
    double fps,
    double defaultValue
);

double TDB_ComputeSpeedAtFrame(
    const TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    double currentFrame,
    double fps
);

/* ── TDB Keyframe Navigation & QuickEase (F9) ────────────────────────────── */
int32_t TDB_FindNearestKeyframeIndex(
    const TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    int32_t currentFrame,
    int32_t direction /* -1 = prev (J), +1 = next (K) */
);

void TDB_ApplyQuickEase(
    TDB_Keyframe* kf,
    int32_t mode /* TDB_InterpMode */
);

/* ── BEE Layer Split, Trim, Stretch & Work Area Operations ───────────────── */
int32_t BEE_SplitLayerAtFrame(
    const BEE_LayerRange* sourceLayer,
    int32_t splitFrame,
    BEE_LayerRange* outLowerPart,
    BEE_LayerRange* outUpperPart
);

void BEE_TrimLayerInPoint(
    BEE_LayerRange* layer,
    int32_t newInFrame,
    int32_t minDurationFrames
);

void BEE_TrimLayerOutPoint(
    BEE_LayerRange* layer,
    int32_t newOutFrame,
    int32_t minDurationFrames
);

void BEE_TimeStretchLayer(
    BEE_LayerRange* layer,
    TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    double newStretchPercent
);

/* ── TLW Magnetic Snapping Engine (TimeNeedle & Splitter Snapping) ───────── */
int32_t TLW_ComputeMagneticSnapFrame(
    int32_t rawFrame,
    int32_t thresholdFrames,
    int32_t playheadFrame,
    int32_t workAreaStart,
    int32_t workAreaEnd,
    int32_t fps,
    const int32_t* snapTargets,
    int32_t numSnapTargets
);

#ifdef __cplusplus
}
#endif
