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
  // TRADELE: la atención dura 50 o 60 minutos; siempre se ocupa una hora completa.
  // No se cambia la duración del servicio ni el fin almacenado de la cita.
  if(result.liveSheet===true){
   if(duration!==50 && duration!==60)return [];
   duration=60;
  }
  const valid = start => Date.parse(date+'T'+label(start)+':00-07:00')>now &&
   !busy.some(a=>start<minute(a.time)+Number(a.duration)&&start+duration>minute(a.time));
  const times=new Set();
  for(const w of windows){
   const from=minute(w.start),to=minute(w.end);
   if(result.liveSheet===true){
    if(from%60===0 && to===from+60 && valid(from))times.add(label(from));
    continue;
   }
   for(let t=from;t+duration<=to;t+=15)if(valid(t))times.add(label(t));
   if(original&&minute(original)>=from&&minute(original)+duration<=to&&valid(minute(original)))times.add(original.slice(0,5));
  }
  return [...times].sort();
 };
 // Solo TRADELE, mientras el selector permanezca abierto y visible.
 const tracked=new WeakMap();
 window.jaloWatchSlots=(response,field,reload)=>{
  if(!response.liveSheet||!field||typeof document==='undefined')return;
  if(tracked.has(field)){tracked.get(field).stamp=Date.now();return;}
  const state={stamp:Date.now(),busy:false};
  tracked.set(field,state);
  const signal=new AbortController();
  const monitor=new MutationObserver(()=>{if(!field.isConnected){signal.abort();monitor.disconnect();}});
  monitor.observe(document.body,{childList:true,subtree:true});
  const refresh=async()=>{
   if(!field.isConnected||document.hidden||navigator.onLine===false||state.busy||Date.now()-state.stamp<11000||field.form?.querySelector('[type=submit]:disabled'))return;
   state.stamp=Date.now();state.busy=true;
   try{await reload(true);}finally{state.busy=false;}
  };
  const timer=setInterval(refresh,15000);
  signal.signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
  document.addEventListener('visibilitychange',refresh,{signal:signal.signal});
  field.addEventListener('focus',refresh,{signal:signal.signal});
 };
 window.jaloUpdateOptions=(field,times,selected)=>{
  const options=window.jaloSlotOptions(times);
  const keep=times.includes(selected);
  if(field.innerHTML!==options)field.innerHTML=options;
  field.value=keep?selected:'';
  return keep;
 };
 window.jaloSlotOptions = (times,label='Selecciona un horario') =>
  '<option value="">'+(times.length?label:'Sin horarios disponibles')+'</option>'+times.map(t=>'<option>'+t+'</option>').join('');
})();
