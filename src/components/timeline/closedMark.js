// How a closed day (section 19) looks in the month cells and the week columns.
import { TEXT } from '../../lib/closedDays.js';

// Light diagonal hatching over the day's usual background, so the chips of reservations that
// already exist stay readable on top of it.
export const CLOSED_DAY_BACKGROUND = {
  backgroundImage:
    'repeating-linear-gradient(135deg, rgba(230, 65, 100, 0.07) 0 6px, transparent 6px 12px)',
};

/** The mark's hover title: 'Closed' and the whole reason. */
export const closedMarkTitle = (reason) => (reason ? `${TEXT.mark} — ${reason}` : TEXT.mark);
