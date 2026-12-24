// Reglas de disponibilidad. Las ventanas son [inicio, fin), en hora de Sonora.
export const emptySchedule = () => ({revision:0, blocks:[], staff:[]});
const time = v => typeof v==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const validDate = v => typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+'T12:00:00Z')) && new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const mins = v => Number(v.slice(0,2))*60+Number(v.slice(3));
const fmt = n => String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function interval(v){
 if(!v||!time(v.start)||!time(v.end)||v.start>=v.end)throw Error('Revisa los intervalos: el inicio debe ser anterior al fin.');
 return {start:v.start,end:v.end};
}
export function normalizeSchedule(input, professionals){
 if(!input||!Array.isArray(input.blocks)||!Array.isArray(input.staff)||input.blocks.length>500||input.staff.length>30)throw Error('Configuración de disponibilidad inválida.');
 const blocks=input.blocks.map(b=>{
  if(!b||!validDate(b.date))throw Error('Fecha de bloqueo inválida.');
  if(b.full===true)return {date:b.date,full:true};
  return {date:b.date,full:false,...interval(b)};
 }).sort((a,b)=>a.date.localeCompare(b.date)||String(a.start||'').localeCompare(String(b.start||'')));
 const seen=new Set();
 const staff=input.staff.map(s=>{
  if(!s||!professionals.includes(s.name)||seen.has(s.name)||!s.days||typeof s.days!=='object'||Array.isArray(s.days))throw Error('Profesional inválido. Actualiza la lista.');
  seen.add(s.name);
  const days={};
  for(let d=0;d<7;d++){
   const list=s.days[d];
   if(!Array.isArray(list)||list.length>4)throw Error('Completa el horario de cada profesional.');
   days[d]=list.map(interval).sort((a,b)=>a.start.localeCompare(b.start));
   if(days[d].some((v,i)=>i>0&&v.start<days[d][i-1].end))throw Error('Los turnos de un profesional no pueden superponerse.');
  }
  return {name:s.name,days};
 });
 return {blocks,staff};
}
function subtract(windows,cut){
 return windows.flatMap(([a,b])=>cut[1]<=a||cut[0]>=b?[[a,b]]:[[a,Math.min(b,cut[0])],[Math.max(a,cut[1]),b]].filter(([x,y])=>x<y));
}
export function availabilityWindows(body,schedule,date){
 if(!validDate(date))throw Error('Fecha inválida');
 const weekday=new Date(date+'T12:00:00Z').getUTCDay(),h=body.hours||{};
 const row=h.weekly?h.weekly[weekday]:(h.days||[]).includes(weekday)?h:null;
 let base=row&&!row.closed&&time(row.open)&&time(row.close)&&row.open<row.close?[[mins(row.open),mins(row.close)]]:[];
 if(time(row?.breakStart)&&time(row?.breakEnd))base=subtract(base,[mins(row.breakStart),mins(row.breakEnd)]);
 for(const block of schedule?.blocks||[]){
  if(block.date!==date)continue;
  if(block.full){base=[];break;}
  if(time(block.start)&&time(block.end))base=subtract(base,[mins(block.start),mins(block.end)]);
 }
 return (body.staff||[]).map(name=>{
  const custom=(schedule?.staff||[]).find(s=>s.name===name);
  const windows=custom?base.flatMap(([a,b])=>(custom.days?.[weekday]||[]).map(s=>[Math.max(a,mins(s.start)),Math.min(b,mins(s.end))]).filter(([x,y])=>x<y)):base;
  return {staff:name,windows:windows.map(([a,b])=>({start:fmt(a),end:fmt(b)}))};
 });
}
