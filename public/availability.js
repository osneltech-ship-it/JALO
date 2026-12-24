// El servidor devuelve las jornadas efectivas de la fecha consultada.
// La selección nunca se calcula a partir de un perfil que podría estar desactualizado.
(() => {
 'use strict';
 const minute = value => Number(value.slice(0,2))*60+Number(value.slice(3,5));
 const label = n => String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 window.jaloAvailableTimes = (result,staff,date,duration,original='',now=Date.now()) => {
  const windows=result.windows?.find(person=>person.staff===staff)?.windows || [];
  const busy=(result.busy||[]).filter(a=>a.staff===staff);
  if(!Number.isInteger(duration)||duration<=0)return [];
  const valid = start => Date.parse(date+'T'+label(start)+':00-07:00')>now &&
   !busy.some(a=>start<minute(a.time)+Number(a.duration)&&start+duration>minute(a.time));
  const times=new Set();
  for(const w of windows){
   const from=minute(w.start),to=minute(w.end);
   for(let t=from;t+duration<=to;t+=15)if(valid(t))times.add(label(t));
   if(original&&minute(original)>=from&&minute(original)+duration<=to&&valid(minute(original)))times.add(original.slice(0,5));
  }
  return [...times].sort();
 };
 window.jaloSlotOptions = (times,label='Selecciona un horario') =>
  '<option value="">'+(times.length?label:'Sin horarios disponibles')+'</option>'+times.map(t=>'<option>'+t+'</option>').join('');
})();
