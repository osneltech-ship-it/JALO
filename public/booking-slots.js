(() => {
  'use strict';
  const toMinutes = time => Number(String(time ?? "").slice(0, 2)) * 60 + Number(String(time ?? "").slice(3, 5));

  window.jaloAvailableTimes = function ({ date, staff, duration, hours, busy = [], now = Date.now() }) {
    if (!date || !staff || !Number.isFinite(duration) || duration <= 0) return [];
    const day = new Date(date + 'T12:00:00Z').getUTCDay();
    const row = window.jaloHoursFor(hours, day);
    if (row.closed || !row.open || !row.close) return [];
    const conflicts = busy.filter(item => item.staff === staff && item.status !== 'cancelada');
    const options = [];
    for (let start = toMinutes(row.open); start + duration <= toMinutes(row.close); start += 15) {
      const time = String(Math.floor(start / 60)).padStart(2, '0') + ':' + String(start % 60).padStart(2, '0');
      if (Date.parse(date + 'T' + time + ':00-07:00') <= now) continue;
      if (conflicts.some(item => start < toMinutes(item.time) + Number(item.duration) &&
          start + duration > toMinutes(item.time))) continue;
      options.push(time);
    }
    return options;
  };

  window.jaloBindBookingSlots = function (form, business, getDuration) {
    const { time: select, date, staff } = form.elements;
    let revision = 0;
    return async function refresh({ preserve = false } = {}) {
      const current = ++revision;
      const oldTime = preserve ? select.value : '';
      const duration = getDuration();
      const day = date.value;
      const professional = staff.value;
      select.disabled = true;
      if (!day || !professional || duration <= 0) {
        select.replaceChildren(new Option('Completa los datos de tu cita', ''));
        return;
      }
      select.replaceChildren(new Option('Consultando horarios…', ''));
      try {
        const { busy } = await cloudAPI('availability', null, { business: business.id, date: day });
        if (current !== revision || !form.isConnected) return;
        const times = window.jaloAvailableTimes({ date: day, staff: professional, duration, hours: business.hours, busy });
        select.replaceChildren(new Option(times.length ? 'Elige un horario' : 'Sin horarios disponibles', ''),
          ...times.map(time => new Option(time, time)));
        if (times.includes(oldTime)) select.value = oldTime;
      } catch (error) {
        if (current !== revision || !form.isConnected) return;
        select.replaceChildren(new Option('No se pudieron consultar horarios', ''));
        cloudError(error);
      } finally {
        if (current === revision && form.isConnected) select.disabled = false;
      }
    };
  };
})();
