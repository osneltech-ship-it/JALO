// Sólo genera un mes inexistente al reservar. Leer horarios no modifica el archivo.
import {calendar,daysOfMonth,COLORS} from './layout.js';
import {openWorkbook} from './excel-book.js';
import {xml,one,many,change,replaceNode,append,writeCell,requireOK,escapeXml} from './excel-xml.js';
const ok=x=>requireOK(x,'plantilla');
const sheetType='http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const types='[Content_Types].xml',workbook='xl/workbook.xml',rels='xl/_rels/workbook.xml.rels';
const header=new Set(['B2','J2','B3','D3','J3','D4','A5',...'BCDEFGHIJKLM'.split('').map(c=>c+'5')]);
// Sólo los encabezados y el formato de ENERO 2027 son plantilla. Las demás
// pestañas, incluidas las recién creadas, nunca se usan para abrir horarios.
export const firstDay='2027-01-01';
const baseTitle=calendar(firstDay).title;
function period(name){
 const m=/^([A-Z]+) (20[0-9]{2})$/.exec(name);
 if(!m||m[2]<'2027')return null;
 for(let n=1;n<=12;n++){
  const d=m[2]+'-'+String(n).padStart(2,'0')+'-01';
  if(calendar(d).title===name)return d;
 }
 return null;
}
export async function prepareMonth(existing,date){
 const {title,weekday}=calendar(date);
 ok(date>=firstDay&&weekday!=='DOMINGO');
 if(existing.months.includes(title))return existing;
 ok(title!==baseTitle&&existing.months.includes(baseTitle));
 const b=await openWorkbook(await existing.serialize()),m=b.meta,tab=await b.load(baseTitle);
 ok(tab&&tab.doc.children.every(n=>['sheetPr','sheetViews','sheetFormatPr','cols','sheetData','mergeCells','printOptions','pageMargins','pageSetup','drawing','dimension'].includes(n.tag)));
 ok(many(one(tab.doc,'mergeCells'),'mergeCell').every(n=>/^([A-M][1-5]):([A-M][1-5])$/.test(n.a.ref)));
 const days=daysOfMonth(date),changes=[];
 const rPath='xl/worksheets/_rels/'+tab.file.split('/').pop()+'.rels';
 const drawings=many(tab.doc,'drawing');
 ok(drawings.length<=1);
 let drawing,drawId;
 if(m.zip.file(rPath)){
  const links=many(xml(await m.get(rPath)),'Relationship');
  ok(links.length===1&&links[0].a.Type.endsWith('/drawing')&&links[0].a.Id===drawings[0]?.a['r:id']);
  ok(/^\.\.\/drawings\/drawing\d+\.xml$/.test(links[0].a.Target));
  drawing=await m.get('xl/'+links[0].a.Target.slice(3));
  ok(!/r:(id|embed|link)=|<a:t>[^<]+/i.test(drawing));drawId=links[0].a.Id;
 }else ok(!drawings.length);
 const sample=tab.cells.get('B2');
 ok(sample&&/^AGENDA\s+/i.test(sample.val));
 // Votar por casilla y día de semana. No contar jornadas con fechas
 // inválidas ni usar la ausencia de M como indicio de cierre. Cierres
 // excepcionales no se trasladan a todo el mes; ante empate, cerrado.
 const existingRows=new Set(),byWeekday=new Map();
 for(const day of daysOfMonth(firstDay)){
  const slots=await b.slots(day);
  if(slots.length!==36)continue;
  const key=calendar(day).weekday;
  if(!byWeekday.has(key))byWeekday.set(key,Array.from({length:36},()=>[]));
  slots.forEach((s,i)=>{
   const cell=tab.cells.get(s.cell);
   if(!cell)return;
   ok(!cell.blocked&&!cell.formula);
   byWeekday.get(key)[i].push({cell,allowed:s.allowed});
  });
 }
 ok(byWeekday.size===6);
 const choose=(group,i)=>{
  ok(group.length>=1);
  const open=group.filter(x=>x.allowed).length>group.length/2;
  const pool=group.filter(x=>x.allowed===open);
  // Un color de cierre nunca debe convertirse en un turno por accidente.
  ok(pool.every(x=>open===(x.cell.color===COLORS[Math.floor(i/12)])));
  const count=new Map();
  for(const {cell} of pool)count.set(cell.color,(count.get(cell.color)||0)+1);
  pool.sort((a,b)=>count.get(b.cell.color)-count.get(a.cell.color)||
   Number(a.cell.hasContent)-Number(b.cell.hasContent)||
   Number(a.cell.styleOK)-Number(b.cell.styleOK));
  return {id:pool[0].cell.id,allowed:open};
 };
 for(const [day,group] of byWeekday)byWeekday.set(day,group.map(choose));
 const styleFor=(c,day,index)=>byWeekday.get(calendar(day).weekday)[index].id;
 for(const row of tab.rows){
  const r=+row.a.r;
  if(r>=6&&r<=113)existingRows.add(r);
  for(const n of many(row,'c')){
   const addr=n.a.r,cell=tab.cells.get(addr),col=addr[0];
   if(!cell){ok(!n.children.length);continue;}
   const {id,hasContent}=cell;
   if(r<6){
    if(hasContent)ok(header.has(addr)&&!cell.formula);
    if(addr==='B2')changes.push(replaceNode(n,writeCell(n,id,'AGENDA '+title)));
    continue;
   }
   ok(r<=113);
   const i=Math.floor((r-6)/4),part=(r-6)%4;
   ok(!cell.blocked);
   if(i>=days.length){changes.push(replaceNode(n,writeCell(n,0,null)));continue;}
   const c=calendar(days[i]);
   if(col==='A'){
    const v=part===1?c.weekday:part===2?c.serial:null;
    const dateStyle=tab.cells.get('A8')?.id;
    ok(dateStyle!=null);
    changes.push(replaceNode(n,writeCell(n,part===2?dateStyle:id,v,part===2)));
   }else if(part===0){
    ok(!cell.formula);
    const value=tab.cells.get(col+'5')?.val;
    ok(value&&/^\d+:00\s*-\s*\d+:00$/.test(value));
    changes.push(replaceNode(n,writeCell(n,tab.cells.get(col+'6')?.id||id,value)));
   }else{
    ok(!cell.formula);
    const index=(part-1)*12+col.charCodeAt(0)-66;
    changes.push(replaceNode(n,writeCell(n,styleFor(cell,days[i],index),null)));
   }
  }
 }
 ok(days.every((_,i)=>[0,1,2,3].every(j=>existingRows.has(6+4*i+j))));
 // Las filas extra vacías a veces carecen de M. Añadir sólo una celda
 // en la pestaña nueva si el patrón de ese día existe en la plantilla.
 for(const row of tab.rows){
  const r=+row.a.r;
  if(r<6||r>113||tab.cells.has('M'+r))continue;
  const part=(r-6)%4,day=days[Math.floor((r-6)/4)];
  if(!day)continue;
  const cs=many(row,'c');
  ok(!row.empty&&cs.length>0&&cs.every(c=>/^[A-L]\d+$/.test(c.a.r)));
  const id=part?styleFor(null,day,(part-1)*12+11):tab.cells.get('M6')?.id??tab.cells.get('L6')?.id;
  ok(id!=null);
  changes.push([row.close,row.close,writeCell({a:{r:'M'+r}},id,part?null:tab.cells.get('M5').val)]);
 }
 const id=Math.max(...m.sheets.map(n=>+n.a.sheetId))+1;
 let num=id;while(m.zip.file('xl/worksheets/sheet'+num+'.xml')||m.zip.file('xl/drawings/drawing'+num+'.xml'))num++;
 const file='xl/worksheets/sheet'+num+'.xml';
 let rid='rId'+(m.relList.length+1);
 while(m.relList.some(n=>n.a.Id===rid))rid='rId'+(+rid.slice(3)+1);
 const newXml=change(tab.raw,changes);
 m.save(file,newXml);
 const later=m.sheets.find(n=>{const key=period(n.a.name.trim().toUpperCase());return key&&key>date.slice(0,7)+'-01';});
 const pos=later?.start??m.sheetGroup.close;
 const tag='<sheet name="'+escapeXml(title)+'" sheetId="'+id+'" state="visible" r:id="'+rid+'"/>';
 m.save(workbook,change(m.wb,[[pos,pos,tag]]));
 m.save(rels,append(m.rr,m.rt,'<Relationship Id="'+rid+'" Type="'+sheetType+'" Target="'+file.slice(3)+'"/>'));
 const t=await m.get(types);let overrides='<Override PartName="/'+file+'" ContentType="'+mime+'"/>';
 if(drawing){
  const target='drawings/drawing'+num+'.xml';
  m.save('xl/'+target,drawing);
  m.save('xl/worksheets/_rels/sheet'+num+'.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="'+escapeXml(drawId)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../'+target+'"/></Relationships>');
  overrides+='<Override PartName="/xl/'+target+'" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
 }
 m.save(types,append(t,xml(t),overrides));
 const result=await openWorkbook(await b.serialize());
 for(const d of days){
  const slots=await result.slots(d);
  const pattern=byWeekday.get(calendar(d).weekday);
  ok(slots.length===36&&slots.every((x,i)=>!x.value&&x.allowed===pattern[i].allowed&&(!x.allowed||x.blank)));
 }
 return result;
}
