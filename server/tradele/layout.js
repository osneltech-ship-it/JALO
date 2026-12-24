// La agenda es de Sonora. No interpretar las fechas con la zona del servidor.
export const SHEET_ID = '1aQMKVOIrgvJdOY9rSGgWAIUBi7n6J63puL2ys9RsYHk';
export const TEMPLATE = 'MAYO 2027';
export const COLORS = ['92d050', 'f57190', 'ff0000'];
const MONTHS = 'ENERO FEBRERO MARZO ABRIL MAYO JUNIO JULIO AGOSTO SEPTIEMBRE OCTUBRE NOVIEMBRE DICIEMBRE'.split(' ');
const DAY = 'DOMINGO LUNES MARTES MIERCOLES JUEVES VIERNES SABADO'.split(' ');
export function fail(code) {
  const err = new Error('No se pudo verificar la agenda de TRADELE. Actualiza o contacta al negocio.');
  err.code = code;
  err.status = 503;
  throw err;
}
// La agenda usa tres filas fijas. Admitir sólo los nombres cortos y los
// nombres completos vistos en el perfil de TRADELE. No adivinar por prefijo.
export function professional(name) {
  const n=String(name||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()
    .replace(/[áéíóúü]/g,c=>({á:'a',é:'e',í:'i',ó:'o',ú:'u',ü:'u'})[c]);
  switch(n) {
    case 'edga': case 'edgar': case 'edgar gamez': return 0;
    case 'dulce': case 'dulce millan': return 1;
    case 'manuel': case 'manuel lopez': return 2;
    default: return -1;
  }
}
export function calendar(iso) {
  const d = new Date(iso+'T00:00:00Z');
  if (!/^20\d\d-\d\d-\d\d$/.test(iso) || !Number.isFinite(+d) || d.toISOString().slice(0,10)!==iso) fail('fecha');
  return {title:MONTHS[d.getUTCMonth()]+' '+d.getUTCFullYear(), weekday:DAY[d.getUTCDay()],serial:+d/86400000+25569};
}
export function daysOfMonth(date) {
  const days=[];
  for(let n=1;n<=31;n++) {
    const iso=date.slice(0,8)+String(n).padStart(2,'0');
    const d=new Date(iso+'T00:00:00Z');
    if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==iso) break;
    if(d.getUTCDay()) days.push(iso);
  }
  return days;
}
const cell=(tab,r,c)=>tab.data?.[0]?.rowData?.[r-1]?.values?.[c-1]||{};
const label=(tab,r,c)=>String(cell(tab,r,c).formattedValue||'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const rgb=v=>['red','green','blue'].map(k=>Math.round((v?.[k]||0)*255).toString(16).padStart(2,'0')).join('');
export function readDate(v) {
  const serial=v.effectiveValue?.numberValue;
  if(Number.isInteger(serial)&&serial>36000&&serial<74000) return new Date((serial-25569)*86400000).toISOString().slice(0,10);
  const m=String(v.formattedValue||'').trim().match(/^(\d{1,2})\/(\d{1,2})\/(20\d\d)$/);
  if (!m) return null;
  return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
}
export function locateDay(tab,iso) {
  const {weekday,title}=calendar(iso);
  if(tab.properties.title!==title||weekday==='DOMINGO')return null;
  let row=null;
  for(let r=7;r<=111;r+=4) {
    if(readDate(cell(tab,r+1,1))!==iso)continue;
    if(row!==null||label(tab,r,1)!==weekday)return null;
    row=r;
  }
  return row;
}
export function grid(tab,iso) {
  const base=locateDay(tab,iso);
  if(!base) return [];
  const result=[];
  for(let p=0;p<3;p++)for(let h=8;h<20;h++) {
    const row=base+p, col=h-6, v=cell(tab,row,col);
    const color=rgb(v.effectiveFormat?.backgroundColorStyle?.rgbColor||v.effectiveFormat?.backgroundColor);
    const value=v.userEnteredValue?.stringValue;
    const blank=!v.userEnteredValue && !v.effectiveValue && !v.formattedValue && !v.note && !v.hyperlink;
    const merged=tab.merges?.some(m=>(m.startRowIndex||0)<row&&m.endRowIndex>=row&&(m.startColumnIndex||0)<col&&m.endColumnIndex>=col);
    const header=label(tab,6,col)||label(tab,5,col);
    const clock=n=>String((n%12)||12)+':00';
    const validHeader=header.replace(/\s/g,'')===clock(h)+'-'+clock(h+1);
    result.push({date:iso,person:p,time:String(h).padStart(2,'0')+':00',sheetId:tab.properties.sheetId,row,col,
      allowed:!merged&&validHeader&&color===COLORS[p],blank,value,plain:typeof value==='string'&&!v.note&&!v.hyperlink});
  }
  return result;
}
export function sameSlot(a,b) {
  return !!a&&!!b&&a.date===b.date&&a.time===b.time&&a.person===b.person;
}
export function own(slot,reference) {
  return !!reference&&sameSlot(slot,reference)&&reference.sheetId===slot.sheetId&&slot.row===reference.row&&
    slot.col===reference.col&&slot.plain&&slot.value===reference.name;
}
export function range(sheetId,row,col,height=1,width=1) {
  return {sheetId,startRowIndex:row-1,endRowIndex:row-1+height,startColumnIndex:col-1,endColumnIndex:col-1+width};
}
export function put(sheetId,row,col,value) {
  return {updateCells:{range:range(sheetId,row,col),rows:[{values:[{userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:value}}]}],fields:'userEnteredValue'}};
}
export function makeMonth(template,date,id) {
  const {title}=calendar(date);
  if(template.properties.title!==TEMPLATE||template.properties.gridProperties.rowCount<113||
    daysOfMonth('2027-05-01').some((d,i)=>locateDay(template,d)!==7+i*4))fail('plantilla');
  const days=daysOfMonth(date);
  // No duplicar contenidos inesperados fuera del calendario.
  for(let r=1;r<=113;r++)for(let c=1;c<=13;c++){
    const v=cell(template,r,c);
    if((r>=110||r<=6&&v.note||r>6&&(r-6)%4===0&&v.note)&&
       (v.userEnteredValue||v.note))fail('plantilla');
  }
  const requests=[{duplicateSheet:{sourceSheetId:template.properties.sheetId,newSheetId:id,newSheetName:title}}];
  // Limpiar las 26 jornadas, incluidas fórmulas y notas, en la misma operación que duplica.
  for(let i=0;i<26;i++)requests.push({repeatCell:{range:range(id,7+4*i,2,3,12),cell:{},fields:'userEnteredValue,note'}});
  if(days.length===27) {
    requests.push({copyPaste:{source:range(id,106,1,4,13),destination:range(id,110,1,4,13),pasteType:'PASTE_NORMAL'}});
  }
  if(days.length<26)requests.push({repeatCell:{range:range(id,6+days.length*4,1,(26-days.length)*4,13),cell:{},fields:'userEnteredValue,note,userEnteredFormat'}});
  requests.push(put(id,2,2,'AGENDA '+title));
  days.forEach((d,i)=>{
    const {weekday,serial}=calendar(d);
    requests.push(put(id,7+4*i,1,weekday),put(id,8+4*i,1,serial));
  });
  return requests;
}
