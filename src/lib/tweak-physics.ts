export const CAD_COYOTE_SNAP_MS = 140;
export const CAD_SEAL_IMPACT_FRAME_MS = 48;
export const CAD_ROLLBACK_MS = 180;

export interface CadParamSeal {
  sealId: string;
  signatureHex: string;
  verifiedAtMs: number;
}

export type CadParamTweakState =
  | {
      phase: "idle";
      paramKey: string;
      committedValue: number;
      displayValue: number;
      lastSeal: CadParamSeal | null;
    }
  | {
      phase: "previewing";
      paramKey: string;
      committedValue: number;
      displayValue: number;
      tweakId: number;
      coyoteDeadlineMs: number;
      lastSeal: CadParamSeal | null;
    }
  | {
      phase: "committing";
      paramKey: string;
      committedValue: number;
      displayValue: number;
      tweakId: number;
      snappedAtMs: number;
      lastSeal: CadParamSeal | null;
    }
  | {
      phase: "seal_impact";
      paramKey: string;
      committedValue: number;
      displayValue: number;
      tweakId: number;
      seal: CadParamSeal;
      impactUntilMs: number;
      lastSeal: CadParamSeal;
    }
  | {
      phase: "rolling_back";
      paramKey: string;
      committedValue: number;
      displayValue: number;
      tweakId: number;
      fromValue: number;
      reason: string;
      rollbackUntilMs: number;
      lastSeal: CadParamSeal | null;
    };

export type CadParamTweakAction =
  | { type: "preview_param"; tweakId: number; value: number; nowMs: number }
  | { type: "tick"; nowMs: number }
  | { type: "seal_verified"; tweakId: number; seal: CadParamSeal; nowMs: number }
  | { type: "commit_failed"; tweakId: number; reason: string; nowMs: number };

export function initialCadParamTweakState(
  paramKey: string,
  initialValue: number,
  lastSeal: CadParamSeal | null = null,
): CadParamTweakState {
  return {
    phase: "idle",
    paramKey,
    committedValue: initialValue,
    displayValue: initialValue,
    lastSeal,
  };
}

export function cadParamTweakReducer(
  state: CadParamTweakState,
  action: CadParamTweakAction,
): CadParamTweakState {
  switch (action.type) {
    case "preview_param":
      return {
        phase: "previewing",
        paramKey: state.paramKey,
        committedValue: state.committedValue,
        displayValue: action.value,
        tweakId: action.tweakId,
        coyoteDeadlineMs: action.nowMs + CAD_COYOTE_SNAP_MS,
        lastSeal: state.lastSeal,
      };
    case "tick": {
      if (state.phase === "previewing" && action.nowMs >= state.coyoteDeadlineMs) {
        return {
          phase: "committing",
          paramKey: state.paramKey,
          committedValue: state.committedValue,
          displayValue: state.displayValue,
          tweakId: state.tweakId,
          snappedAtMs: action.nowMs,
          lastSeal: state.lastSeal,
        };
      }
      if (state.phase === "seal_impact" && action.nowMs >= state.impactUntilMs) {
        return {
          phase: "idle",
          paramKey: state.paramKey,
          committedValue: state.committedValue,
          displayValue: state.committedValue,
          lastSeal: state.lastSeal,
        };
      }
      if (state.phase === "rolling_back" && action.nowMs >= state.rollbackUntilMs) {
        return {
          phase: "idle",
          paramKey: state.paramKey,
          committedValue: state.committedValue,
          displayValue: state.committedValue,
          lastSeal: state.lastSeal,
        };
      }
      return state;
    }
    case "seal_verified": {
      if (
        (state.phase !== "committing" && state.phase !== "previewing") ||
        state.tweakId !== action.tweakId
      ) {
        return state;
      }
      return {
        phase: "seal_impact",
        paramKey: state.paramKey,
        committedValue: state.displayValue,
        displayValue: state.displayValue,
        tweakId: action.tweakId,
        seal: action.seal,
        impactUntilMs: action.nowMs + CAD_SEAL_IMPACT_FRAME_MS,
        lastSeal: action.seal,
      };
    }
    case "commit_failed": {
      if (
        (state.phase !== "committing" && state.phase !== "previewing") ||
        state.tweakId !== action.tweakId
      ) {
        return state;
      }
      return {
        phase: "rolling_back",
        paramKey: state.paramKey,
        committedValue: state.committedValue,
        displayValue: state.committedValue,
        tweakId: action.tweakId,
        fromValue: state.displayValue,
        reason: action.reason,
        rollbackUntilMs: action.nowMs + CAD_ROLLBACK_MS,
        lastSeal: state.lastSeal,
      };
    }
  }
}
