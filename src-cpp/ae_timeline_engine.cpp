#include "ae_timeline_engine.h"
#include <math.h>
#include <algorithm>

/* ============================================================================
 * Cosmic Nix v5.0 — Native After Effects Timeline Engine Implementation
 * Compile to WebAssembly (Emscripten):
 *   emcc src-cpp/ae_timeline_engine.cpp -O3 -s WASM=1 \
 *     -s EXPORTED_FUNCTIONS='["_TDB_EvaluateStreamAtFrame","_TDB_ComputeSpeedAtFrame","_TDB_FindNearestKeyframeIndex","_TDB_ApplyQuickEase","_BEE_SplitLayerAtFrame","_BEE_TrimLayerInPoint","_BEE_TrimLayerOutPoint","_BEE_TimeStretchLayer","_TLW_ComputeMagneticSnapFrame"]' \
 *     -o frontend/public/wasm/ae_timeline_engine.wasm
 * ============================================================================ */

static inline double clamp_d(double v, double lo, double hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

static inline int32_t clamp_i32(int32_t v, int32_t lo, int32_t hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

/* Newton-Raphson + Bisection solver for 1D Cubic Bezier parameter u in [0,1]
   given normalized time x in [0,1] and temporal influence handles x1, x2 */
extern "C" double TDB_SolveCubicBezierX(double x1, double x2, double targetX) {
    if (targetX <= 0.0) return 0.0;
    if (targetX >= 1.0) return 1.0;

    double c1 = clamp_d(x1, 0.01, 0.99);
    double c2 = clamp_d(x2, 0.01, 0.99);

    double u = targetX;
    for (int i = 0; i < 8; ++i) {
        double inv = 1.0 - u;
        double bx = 3.0 * inv * inv * u * c1
                  + 3.0 * inv * u * u * c2
                  + u * u * u;
        double dx = bx - targetX;
        if (fabs(dx) < 1e-6) return u;

        double dbx = 3.0 * inv * inv * c1
                   + 6.0 * inv * u * (c2 - c1)
                   + 3.0 * u * u * (1.0 - c2);
        if (fabs(dbx) < 1e-6) break;
        u = clamp_d(u - dx / dbx, 0.0, 1.0);
    }
    return u;
}

extern "C" double TDB_EvaluateSegment(
    const TDB_Keyframe* k0,
    const TDB_Keyframe* k1,
    double currentFrame,
    double fps
) {
    if (!k0 || !k1) return 0.0;
    if (currentFrame <= (double)k0->frame) return k0->value;
    if (currentFrame >= (double)k1->frame) return k1->value;

    /* Hold Keyframe (HoldLayerInPoint / TDB_INTERP_HOLD) */
    if (k0->interpMode == TDB_INTERP_HOLD) {
        return k0->value;
    }

    double spanFrames = (double)(k1->frame - k0->frame);
    if (spanFrames <= 1e-5) return k1->value;

    double normTime = (currentFrame - (double)k0->frame) / spanFrames;

    /* Pure Linear Interpolation */
    if (k0->interpMode == TDB_INTERP_LINEAR && k1->interpMode == TDB_INTERP_LINEAR) {
        return k0->value + (k1->value - k0->value) * normTime;
    }

    /* After Effects Temporal Bezier Interpolation (Easy Ease / Ease In / Ease Out / Bezier) */
    double infOut = clamp_d(k0->influenceOut / 100.0, 0.05, 0.95);
    double infIn  = clamp_d(k1->influenceIn  / 100.0, 0.05, 0.95);

    if (k0->interpMode == TDB_INTERP_LINEAR) infOut = 0.01;
    if (k1->interpMode == TDB_INTERP_LINEAR) infIn  = 0.01;

    double x1 = infOut;
    double x2 = 1.0 - infIn;
    double u  = TDB_SolveCubicBezierX(x1, x2, normTime);

    double durationSec = spanFrames / (fps > 0.0 ? fps : 30.0);
    double y0 = k0->value;
    double y3 = k1->value;

    /* Tangents driven by outgoing/incoming velocity (speedOut / speedIn) */
    double y1 = y0 + (k0->speedOut * durationSec * infOut);
    double y2 = y3 - (k1->speedIn  * durationSec * infIn);

    double inv = 1.0 - u;
    return (inv * inv * inv * y0)
         + (3.0 * inv * inv * u * y1)
         + (3.0 * inv * u * u * y2)
         + (u * u * u * y3);
}

extern "C" double TDB_EvaluateStreamAtFrame(
    const TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    double currentFrame,
    double fps,
    double defaultValue
) {
    if (!keyframes || numKeyframes <= 0) return defaultValue;
    if (numKeyframes == 1 || currentFrame <= (double)keyframes[0].frame) {
        return keyframes[0].value;
    }
    if (currentFrame >= (double)keyframes[numKeyframes - 1].frame) {
        return keyframes[numKeyframes - 1].value;
    }

    for (int32_t i = 0; i < numKeyframes - 1; ++i) {
        if (currentFrame >= (double)keyframes[i].frame &&
            currentFrame <= (double)keyframes[i + 1].frame) {
            return TDB_EvaluateSegment(&keyframes[i], &keyframes[i + 1], currentFrame, fps);
        }
    }
    return keyframes[numKeyframes - 1].value;
}

extern "C" double TDB_ComputeSpeedAtFrame(
    const TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    double currentFrame,
    double fps
) {
    if (!keyframes || numKeyframes < 2) return 0.0;
    double safeFps = fps > 0.0 ? fps : 30.0;
    double dt = 0.25; /* quarter-frame central difference */
    double v0 = TDB_EvaluateStreamAtFrame(keyframes, numKeyframes, currentFrame - dt, safeFps, 0.0);
    double v1 = TDB_EvaluateStreamAtFrame(keyframes, numKeyframes, currentFrame + dt, safeFps, 0.0);
    return ((v1 - v0) / (2.0 * dt)) * safeFps;
}

extern "C" int32_t TDB_FindNearestKeyframeIndex(
    const TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    int32_t currentFrame,
    int32_t direction
) {
    if (!keyframes || numKeyframes <= 0) return -1;
    if (direction < 0) {
        for (int32_t i = numKeyframes - 1; i >= 0; --i) {
            if (keyframes[i].frame < currentFrame) return i;
        }
        return 0;
    } else {
        for (int32_t i = 0; i < numKeyframes; ++i) {
            if (keyframes[i].frame > currentFrame) return i;
        }
        return numKeyframes - 1;
    }
}

extern "C" void TDB_ApplyQuickEase(TDB_Keyframe* kf, int32_t mode) {
    if (!kf) return;
    kf->interpMode = mode;
    switch (mode) {
        case TDB_INTERP_EASY_EASE:
            kf->influenceIn  = 33.33;
            kf->influenceOut = 33.33;
            kf->speedIn      = 0.0;
            kf->speedOut     = 0.0;
            break;
        case TDB_INTERP_EASE_IN:
            kf->influenceIn  = 33.33;
            kf->influenceOut = 16.67;
            kf->speedIn      = 0.0;
            break;
        case TDB_INTERP_EASE_OUT:
            kf->influenceIn  = 16.67;
            kf->influenceOut = 33.33;
            kf->speedOut     = 0.0;
            break;
        case TDB_INTERP_HOLD:
            kf->influenceIn  = 0.1;
            kf->influenceOut = 0.1;
            kf->speedIn      = 0.0;
            kf->speedOut     = 0.0;
            break;
        case TDB_INTERP_LINEAR:
        default:
            kf->influenceIn  = 16.67;
            kf->influenceOut = 16.67;
            break;
    }
}

extern "C" int32_t BEE_SplitLayerAtFrame(
    const BEE_LayerRange* sourceLayer,
    int32_t splitFrame,
    BEE_LayerRange* outLowerPart,
    BEE_LayerRange* outUpperPart
) {
    if (!sourceLayer || !outLowerPart || !outUpperPart) return 0;
    int32_t endFrame = sourceLayer->startFrame + sourceLayer->durationFrames;
    if (splitFrame <= sourceLayer->startFrame || splitFrame >= endFrame) {
        return 0;
    }

    int32_t splitOffset = splitFrame - sourceLayer->startFrame;

    *outLowerPart = *sourceLayer;
    outLowerPart->durationFrames = splitOffset;
    outLowerPart->outPoint = sourceLayer->inPoint + splitOffset;

    *outUpperPart = *sourceLayer;
    outUpperPart->startFrame = splitFrame;
    outUpperPart->durationFrames = endFrame - splitFrame;
    outUpperPart->inPoint = sourceLayer->inPoint + splitOffset;
    outUpperPart->outPoint = sourceLayer->outPoint;
    return 1;
}

extern "C" void BEE_TrimLayerInPoint(
    BEE_LayerRange* layer,
    int32_t newInFrame,
    int32_t minDurationFrames
) {
    if (!layer) return;
    int32_t endFrame = layer->startFrame + layer->durationFrames;
    int32_t maxIn = endFrame - std::max(1, minDurationFrames);
    int32_t clampedStart = clamp_i32(newInFrame, 0, maxIn);
    int32_t delta = clampedStart - layer->startFrame;
    layer->startFrame = clampedStart;
    layer->durationFrames = endFrame - clampedStart;
    layer->inPoint = std::max(0, layer->inPoint + delta);
}

extern "C" void BEE_TrimLayerOutPoint(
    BEE_LayerRange* layer,
    int32_t newOutFrame,
    int32_t minDurationFrames
) {
    if (!layer) return;
    int32_t minEnd = layer->startFrame + std::max(1, minDurationFrames);
    int32_t clampedEnd = std::max(minEnd, newOutFrame);
    layer->durationFrames = clampedEnd - layer->startFrame;
    layer->outPoint = layer->inPoint + layer->durationFrames;
}

extern "C" void BEE_TimeStretchLayer(
    BEE_LayerRange* layer,
    TDB_Keyframe* keyframes,
    int32_t numKeyframes,
    double newStretchPercent
) {
    if (!layer) return;
    double oldStretch = layer->stretchPercent > 1.0 ? layer->stretchPercent : 100.0;
    double clampedNew = clamp_d(newStretchPercent, 10.0, 1000.0);
    double ratio = clampedNew / oldStretch;

    layer->durationFrames = std::max(1, (int32_t)llround((double)layer->durationFrames * ratio));
    layer->outPoint = layer->inPoint + layer->durationFrames;
    layer->stretchPercent = clampedNew;

    if (keyframes && numKeyframes > 0) {
        for (int32_t i = 0; i < numKeyframes; ++i) {
            int32_t rel = keyframes[i].frame - layer->startFrame;
            keyframes[i].frame = layer->startFrame + (int32_t)llround((double)rel * ratio);
        }
    }
}

extern "C" int32_t TLW_ComputeMagneticSnapFrame(
    int32_t rawFrame,
    int32_t thresholdFrames,
    int32_t playheadFrame,
    int32_t workAreaStart,
    int32_t workAreaEnd,
    int32_t fps,
    const int32_t* snapTargets,
    int32_t numSnapTargets
) {
    int32_t bestFrame = rawFrame;
    int32_t bestDist = thresholdFrames + 1;

    auto checkTarget = [&](int32_t target) {
        int32_t dist = abs(rawFrame - target);
        if (dist <= thresholdFrames && dist < bestDist) {
            bestDist = dist;
            bestFrame = target;
        }
    };

    checkTarget(playheadFrame);
    checkTarget(workAreaStart);
    checkTarget(workAreaEnd);

    if (fps > 0) {
        int32_t nearestSecFrame = (int32_t)llround((double)rawFrame / (double)fps) * fps;
        checkTarget(nearestSecFrame);
    }

    if (snapTargets && numSnapTargets > 0) {
        for (int32_t i = 0; i < numSnapTargets; ++i) {
            checkTarget(snapTargets[i]);
        }
    }

    return bestFrame;
}
