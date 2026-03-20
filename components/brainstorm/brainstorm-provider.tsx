"use client";

import {
  createContext,
  useCallback,
  useContext,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import type {
  BrainstormAction,
  BrainstormConfig,
  BrainstormSession,
  BrainstormState,
  StopReason,
} from "@/lib/brainstorm/types";
import { createSession } from "@/lib/brainstorm/session";
import { useTickEngine } from "@/lib/brainstorm/tick-engine";
import { generateThought } from "@/lib/brainstorm/single-engine";
import { generateMessage } from "@/lib/brainstorm/multi-engine";

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

function reducer(state: BrainstormState, action: BrainstormAction): BrainstormState {
  switch (action.type) {
    case "START":
      return { session: action.session };

    case "STOP": {
      if (!state.session) return state;
      return {
        session: { ...state.session, active: false, stopReason: action.reason },
      };
    }

    case "TICK_SINGLE": {
      if (!state.session) return state;
      const s = state.session;
      const idle = action.idle;
      const newIdleCount = idle ? s.consecutiveIdleCount + 1 : 0;
      return {
        session: {
          ...s,
          roundCount: s.roundCount + 1,
          consecutiveIdleCount: newIdleCount,
          lastProgressAt: idle ? s.lastProgressAt : Date.now(),
          thoughtStack: [...s.thoughtStack, action.entry],
          ideaPool: [...s.ideaPool, action.entry.idea],
          openQuestions: action.openQuestion
            ? [...s.openQuestions, action.openQuestion]
            : s.openQuestions,
        },
      };
    }

    case "TICK_MULTI": {
      if (!state.session) return state;
      const s = state.session;
      const msg = action.message;
      const idle = action.idle;
      const newIdleCount = idle ? s.consecutiveIdleCount + 1 : 0;

      let ideaPool = s.ideaPool;
      let rejectedIdeas = s.rejectedIdeas;
      if (msg.extractedIdea) {
        if (msg.rejected) {
          rejectedIdeas = [...rejectedIdeas, msg.extractedIdea];
        } else {
          ideaPool = [...ideaPool, msg.extractedIdea];
        }
      }

      return {
        session: {
          ...s,
          roundCount: s.roundCount + 1,
          consecutiveIdleCount: newIdleCount,
          lastProgressAt: idle ? s.lastProgressAt : Date.now(),
          lastSpeaker: msg.speaker,
          conversationLog: [...s.conversationLog, msg],
          ideaPool,
          rejectedIdeas,
          openQuestions: action.openQuestion
            ? [...s.openQuestions, action.openQuestion]
            : s.openQuestions,
        },
      };
    }

    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

type BrainstormContextValue = {
  session: BrainstormSession | null;
  start: (config: BrainstormConfig) => void;
  stop: () => void;
};

const BrainstormContext = createContext<BrainstormContextValue>({
  session: null,
  start: () => {},
  stop: () => {},
});

export function useBrainstorm() {
  return useContext(BrainstormContext);
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function BrainstormProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { session: null });
  const stateRef = useRef(state);
  stateRef.current = state;

  const start = useCallback((config: BrainstormConfig) => {
    const session = createSession(config);
    dispatch({ type: "START", session });
  }, []);

  const stop = useCallback(() => {
    dispatch({ type: "STOP", reason: "manual" });
  }, []);

  const onTick = useCallback(() => {
    const s = stateRef.current.session;
    if (!s || !s.active) return;

    // Check expiry
    if (Date.now() >= s.expiresAt) {
      dispatch({ type: "STOP", reason: "expired" });
      return;
    }

    // Check idle threshold
    if (s.consecutiveIdleCount >= s.idleThreshold) {
      dispatch({ type: "STOP", reason: "idle" });
      return;
    }

    // Check max rounds
    if (s.roundCount >= s.maxRounds) {
      dispatch({ type: "STOP", reason: "maxRounds" });
      return;
    }

    // Run the appropriate engine
    if (s.mode === "single") {
      const result = generateThought(s);
      dispatch({
        type: "TICK_SINGLE",
        entry: result.entry,
        idle: result.idle,
        openQuestion: result.openQuestion,
      });
    } else {
      const result = generateMessage(s);
      dispatch({
        type: "TICK_MULTI",
        message: result.message,
        idle: result.idle,
        openQuestion: result.openQuestion,
      });
    }
  }, []);

  useTickEngine(
    state.session?.active ?? false,
    state.session?.tickIntervalMs ?? 4000,
    onTick,
  );

  return (
    <BrainstormContext.Provider value={{ session: state.session, start, stop }}>
      {children}
    </BrainstormContext.Provider>
  );
}
