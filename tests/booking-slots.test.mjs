import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const window = { jaloHoursFor: (hours, day) => hours.weekly[day] };
vm.runInNewContext(readFileSync(new URL('../public/booking-slots.js', import.meta.url), 'utf8'), { window });

test('los horarios respetan día, duración, personal, cancelaciones y límites de la cita', () => {
  const result = window.jaloAvailableTimes({
    date: '2026-11-19', staff: 'Ana', duration: 30,
    hours: { weekly: { 4: { open: '09:00', close: '11:00' } } },
    now: Date.parse('2026-11-19T09:00:00-07:00'),
    busy: [
      { staff: 'Ana', time: '09:45', duration: 30, status: 'confirmada' },
      { staff: 'Ana', time: '09:15', duration: 30, status: 'cancelada' },
      { staff: 'Luis', time: '10:15', duration: 45, status: 'confirmada' },
    ],
  });
  assert.deepEqual(Array.from(result), ['09:15', '10:15', '10:30']);
});
