import JSZip from 'jszip';
// Corrección controlada de la cabecera, nunca del contenido de las citas.
// No se ejecuta en el cron. No asignar por posición si hay nombres/datos ajenos.
import {calendar,daysOfMonth,readDate} from '../server/tradele/layout.js';
import {openWorkbook} from '../server/tradele/excel-book.js';
import {change,writeCell,replaceNode,one,rawOf,requireOK} from '../server/tradele/excel-xml.js';


const periods=['2027-01-01'];
const col=[...'BCDEFGHIJKLM'];
const norm=s=>String(s??'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const dateOf=(tab,r)=>readDate(tab.data[0].rowData[r]?.values?.[0]||{});
const occupied=(tab,r)=>col.flatMap(c=>[r,r+1,r+2].map(n=>c+n)).filter(k=>{
 const cell=tab.cells.get(k);return cell?.hasContent||cell?.blocked;
});
const actualDay=(tab,r)=>norm(tab.cells.get('A'+r)?.val);
const valid=(tab,r,d)=>dateOf(tab,r)===d&&actualDay(tab,r)===calendar(d).weekday;
const clock=h=>((h%12)||12)+':00';
const isGrid=(tab,r)=>col.every((c,i)=>{
 const h=tab.cells.get(c+(r-1)),x=h?.val||tab.cells.get(c+'5')?.val;
 return !h?.blocked&&!h?.formula&&x?.replace(/\s/g,'')===clock(i+8)+'-'+clock(i+9);
});
export async function report(book,now){
 let total=0,issues=0;
 const months=book.months.filter(x=>/^[A-Z]+ 20\d\d$/.test(x));
 for(const iso of periods){
  const {title}=calendar(iso),tab=await book.load(title);
  if(!tab){console.log(title+' · falta la pestaña');continue;}
  let correct=0,invalid=[],needsReview=[];
  for(const date of daysOfMonth(iso)){
   if(date<now)continue;
   const slots=await book.slots(date);
   if(slots.length===36&&slots.some(s=>s.allowed))correct++;
   else{
    invalid.push(date.slice(-2));
    const r=7+4*daysOfMonth(iso).indexOf(date);
    const count=occupied(tab,r).length;
    if(count)needsReview.push('A'+r+' ('+count+' celdas)');
   }
  }
  total+=correct;issues+=invalid.length;
  console.log(title+': '+correct+' jornadas reconocidas.'+(invalid.length?' Bloqueadas: '+invalid.join(', '):''));
  if(needsReview.length)console.log('  Revisar con recepción antes de corregir: '+needsReview.join(', '));
 }
 if(!total){
  // Permitir verificar el libro cuando los meses anteriores ya pasaron.
  for(let i=0;i<12;i++){
   const month=new Date(now.slice(0,7)+'-01T12:00:00Z');
   month.setUTCMonth(month.getUTCMonth()+i);
   const date=month.toISOString().slice(0,10);
   if(date<'2027-01-01'||!months.includes(calendar(date).title))continue;
   for(const day of daysOfMonth(date)){
    if(day>=now&&(await book.slots(day)).some(s=>s.allowed))total++;
   }
  }
 }
 if(issues)console.log('Las jornadas dudosas no se ofrecerán. Consulta el apartado Calendario de la guía.');
 return total;
}
export async function calendarPlan(bytes){
 const untouched=await JSZip.loadAsync(bytes),b=await openWorkbook(bytes),modified=new Map(),changes=[],skipped=[],hold=[];
 for(const iso of periods){
  const title=calendar(iso).title,tab=await b.load(title);
  if(!tab){skipped.push('No existe ENERO 2027.');continue;}
  const days=daysOfMonth(iso),edits=[],checkCells=new Set(),labels=[];
  const sample=tab.cells.get('A8'),weekday=tab.cells.get('A7');
  if(!sample||!weekday||sample.blocked||weekday.blocked||sample.formula||
    !/^\d+(?:\.0+)?$/.test(sample.val)||!sample.n.a.s||!weekday.n.a.s||
    !/^AGENDA\s+[A-Z]+ 20\d\d$/.test(norm(tab.cells.get('B2')?.val))){skipped.push(title+' · estructura distinta');continue;}
  const style=b.meta.info.formats[sample.id]?.a.numFmtId;
  if(!style||+style===0){skipped.push(title+' · formato de fecha no reconocido');continue;}
  let safe=true;
  const replace=(cell,xml)=>{edits.push(replaceNode(cell.n,xml));checkCells.add(cell.n.a.r);};
  for(let i=0;i<27;i++){
   const day=days[i],r=7+i*4;
   const a=tab.cells.get('A'+r),v=tab.cells.get('A'+(r+1));
   if(!day&&(!a?.hasContent&&!v?.hasContent))continue;
   if(day&&valid(tab,r,day)&&!a?.blocked&&!v?.blocked)continue;
   if(r!==59||day!=='2027-01-16'||v?.val!=='16/017/2027'||actualDay(tab,r)!=='SABADO'){
    skipped.push(title+' · A'+r+' no coincide; no se toca');safe=false;continue;
   }
   const used=occupied(tab,r);
   const knownNumber=day&&i===3&&iso!=='2027-01-01'&&used.length===1&&used[0]==='E21'&&
     !tab.cells.get('E21').formula&&!tab.cells.get('E21').blocked&&/^\d+(?:\.\d+)?(?:E[+-]?\d+)?$/i.test(tab.cells.get('E21').val);
   if(used.length&&!knownNumber){skipped.push(title+' · A'+r+' contiene datos; no se toca');safe=false;continue;}
   if(knownNumber)hold.push(title+' E21 se conserva y sigue bloqueada (fecha propuesta: '+day+').');
   if(!a||!v||a.blocked||v.blocked||a.formula||!isGrid(tab,r)||(!day&&v.formula)||
      (a.hasContent&&!['LUNES','MARTES','MIERCOLES','JUEVES','VIERNES','SABADO'].includes(actualDay(tab,r)))){
    skipped.push(title+' · A'+r+' tiene una cabecera diferente');safe=false;continue;
   }
   if(!day){
    replace(a,writeCell(a.n,a.id,null));replace(v,writeCell(v.n,v.id,null));labels.push('A'+r+' sin jornada');continue;
   }
   const c=calendar(day);
   if(actualDay(tab,r)!==c.weekday)replace(a,writeCell(a.n,a.id,c.weekday));
   if(v.formula){
    const f=one(v.n,'f'),cache=one(v.n,'v');
    if(!f||!cache||Object.keys(f.a).length||
      f.text.replace(/\s/g,'').toUpperCase()!=='+A'+(r-3)+'+IF(A'+r+'="LUNES",2,1)'){
     skipped.push(title+' · fórmula no reconocida en A'+(r+1));safe=false;continue;
    }
    // Conservar la fórmula y el formato; actualizar sólo su resultado almacenado.
    replace(v,change(rawOf(tab.raw,v.n),[[cache.start-v.n.start,cache.end-v.n.start,'<v>'+c.serial+'</v>']]));
   }else if(!v.hasContent||/^\d+(?:\.0+)?$/.test(v.val)||v.val==='16/017/2027'){
    replace(v,writeCell(v.n,sample.id,c.serial,true));
   }else{skipped.push(title+' · fecha no reconocida en A'+(r+1));safe=false;continue;}
   labels.push('A60: 16/017/2027 → 16/01/2027');
  }
  if(!safe)continue;
  const headline=tab.cells.get('B2');
  if(norm(headline.val)!=='AGENDA '+title){skipped.push(title+' · B2 diferente');continue;}
  if(!edits.length)continue;
  const changed=change(tab.raw,edits);
  b.meta.save(tab.file,changed);
  modified.set(tab.file,{title,tab,checkCells,days});
  changes.push(title+' · '+labels[0]);
 }
 const out=await b.serialize(),after=await openWorkbook(out);
 for(const [file,{title,tab,checkCells,days}] of modified){
  const t=await after.load(title);
  for(const [ref,c] of tab.cells){
   if(checkCells.has(ref))continue;
   const a=t.cells.get(ref);
   requireOK(a&&rawOf(tab.raw,c.n)===rawOf(t.raw,a.n));
  }
  for(const day of days){
   const slots=await after.slots(day);
   requireOK(slots.length===36&&slots.some(s=>s.allowed));
  }
 }
 // Verificar que no cambie ninguna otra parte del paquete ZIP.
 for(const [path,entry] of Object.entries(b.meta.zip.files)){
  if(!modified.has(path)&&!entry.dir){
   const orig=await untouched.file(path).async('nodebuffer');
   requireOK(orig.equals(await after.meta.zip.file(path).async('nodebuffer')));
  }
 }
 return {out,changes,skipped,hold,book:after};
}
