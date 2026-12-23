export function normalizeWeeklyHours(input,legacy,old={}){
 const weekly=input?.weekly ?? old?.weekly;if(!weekly)return legacy;
 const result={},days=[];let open='23:59',close='00:00';
 for(let day=0;day<7;day++){
  const row=weekly[String(day)];if(!row||typeof row.closed!=='boolean')throw new Error('Completa el horario de los siete días');
  if(row.closed){result[day]={closed:true};continue;}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.open||'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.close||'')||row.open>=row.close)throw new Error('La apertura debe ser anterior al cierre de cada día');
  const hasBreak = row.breakStart != null || row.breakEnd != null;
  if(hasBreak && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.breakStart||'') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.breakEnd||'') || !(row.open<row.breakStart && row.breakStart<row.breakEnd && row.breakEnd<row.close))) throw new Error('La pausa debe estar dentro del horario de atención');
  result[day]={closed:false,open:row.open,close:row.close,...(hasBreak?{breakStart:row.breakStart,breakEnd:row.breakEnd}:{})};days.push(day);if(row.open<open)open=row.open;if(row.close>close)close=row.close;
 }
 if(!days.length)throw new Error('Selecciona al menos un día de atención');
 return {open,close,days,weekly:result};
}
