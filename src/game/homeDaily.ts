/**
 * Home daily card A → B transition gate (v0.4.9 §1). The flip/count-up/stamp
 * sequence plays ONCE: the first time Home shows the "done" card after the
 * daily was finished in this app run. The session store marks the day when a
 * daily is completed here; Home consumes the mark when it renders state B.
 *
 * In memory on purpose: killing and reopening the app opens Home straight in
 * state B with no animation (the "Please send back" check 3).
 */
import { create } from 'zustand';

interface HomeDailyState {
  /** Riga day (YYYY-MM-DD) whose daily was just finished and not yet celebrated on Home. */
  pendingReveal: string | null;
  markFinished: (day: string) => void;
  /** True once for `day` (and clears the mark); false otherwise. */
  consume: (day: string) => boolean;
}

export const useHomeDaily = create<HomeDailyState>((set, get) => ({
  pendingReveal: null,
  markFinished: (day) => set({ pendingReveal: day }),
  consume: (day) => {
    if (get().pendingReveal !== day) return false;
    set({ pendingReveal: null });
    return true;
  },
}));
