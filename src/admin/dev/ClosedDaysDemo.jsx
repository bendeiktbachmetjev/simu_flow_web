import React, { useState } from 'react';
import SimulatorTimeline from '../../components/SimulatorTimeline';
import { createClosedDaysDemoClient, demoDays, readClosedDaysDemo } from './closedDaysDemo';

// Dev-server-only: the calendar with closed days on the in-memory stand-in from
// ./closedDaysDemo.js (no sign-in, no backend). AdminRoute loads this file lazily behind
// `import.meta.env.DEV`.

const LINKS = [
  ['Month', '?closedDaysDemo&view=month&date=closed'],
  ['Week', '?closedDaysDemo&view=week&date=closed'],
  ['Day (closed, 3 reservations)', '?closedDaysDemo&view=day&date=closed'],
  ['Dialog', '?closedDaysDemo&view=month&date=closed&open=closedDays'],
  ['Dialog, list fails', '?closedDaysDemo=list-error&view=month&date=closed&open=closedDays'],
  ['Dialog, saving fails', '?closedDaysDemo=write-fails&view=day&date=closed&open=closedDays'],
  ['Event form with banner', '?closedDaysDemo&view=day&date=closed&open=event'],
  ['Event form, check fails (refusal on Save)', '?closedDaysDemo=check-fails&view=day&date=closed&open=event'],
];

export default function ClosedDaysDemo() {
  const [setup] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const scenario = readClosedDaysDemo(window.location.search) ?? 'ok';
    const days = demoDays();
    const date = params.get('date');
    return {
      scenario,
      client: createClosedDaysDemoClient(scenario),
      date: date === 'closed' ? days.closed : date === 'past' ? days.past : /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : null,
      view: params.get('view'),
      open: params.get('open'),
    };
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#FFFFFF] via-[#DCDCDC]/20 to-[#FFFFFF] text-[#414141] font-sans">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-4 px-4 py-3 rounded-[16px] border border-dashed border-[#78003F]/40 text-xs font-medium text-[#414141]/75">
          <p>
            <span className="font-bold text-[#78003F]">Dev stand-in: closed days</span> · scenario{' '}
            <code>{setup.scenario}</code> · nothing is saved, reload to start again. In the dialog the reason
            “Past” answers day_in_past and “Denied” answers not_allowed.
          </p>
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
            {LINKS.map(([label, href]) => (
              <a key={href} href={`/admin${href}`} className="underline hover:text-[#78003F]">
                {label}
              </a>
            ))}
          </p>
        </div>
        <SimulatorTimeline
          client={setup.client}
          initialDate={setup.date}
          initialView={setup.view}
          initialOpen={setup.open}
        />
      </main>
    </div>
  );
}
