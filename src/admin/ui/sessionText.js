// How a class or event is named in one line wherever a page lists sessions (Feedback, simulator
// history): "Sepsis course · Event · 24 Nov 2026, 09:00". The type is left out when the name
// already says it ("Year 3 class · 26 Nov 2026, 10:00", "Class · …"); the start time is always
// shown, since several lessons of one year share a day.
import { fmt } from '../format.js';

export const KIND_LABEL = { class: 'Class', event: 'Event' };

const saysKind = (name, kind) => name === KIND_LABEL[kind] || (kind === 'class' && /\bclass$/i.test(name));

export const sessionLine = (name, kind, startMs) =>
  [name, saysKind(name, kind) ? null : KIND_LABEL[kind], fmt.dateTime(startMs)].filter(Boolean).join(' · ');
