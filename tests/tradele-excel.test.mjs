import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import JSZip from 'jszip';
import {openWorkbook,ORIGINAL,TRADELE} from '../server/tradele/excel-book.js';
import {mirrorExcel,projectDay} from '../server/tradele/excel-sync.js';
import {prepareMonth} from '../server/tradele/excel-month.js';
import {calendar,daysOfMonth} from '../server/tradele/layout.js';
import {availableWindows} from '../server/tradele/bridge.js';
import {drive,proof} from '../server/tradele/excel-drive.js';
import {generateKeyPairSync,createHash} from 'node:crypto';

const date='2027-01-14',staff=['Edgar Gámez','Dulce Millan','Manuel López'];
const desired={date,person:0,name:'Prueba & <test>',time:'10:00'};
const req={business_id:TRADELE,desired};
const cell=(r,s,v)=>'<c r="'+r+'" s="'+s+'"'+(v==null?'/>':typeof v==='number'?'><v>'+v+'</v></c>':' t="inlineStr"><is><t>'+v+'</t></is></c>');
async function demo(extra='',bad=false){
 const z=new JSZip(),base='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 z.file('xl/workbook.xml','<workbook xmlns:r="'+base+'"><sheets><sheet name="ENERO 2027" sheetId="43" r:id="rId1"/></sheets></workbook>');
 z.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Type="'+base+'/worksheet" Target="worksheets/sheet43.xml"/></Relationships>');
 z.file('[Content_Types].xml','<Types><Override PartName="/xl/worksheets/sheet43.xml"/></Types>');
 z.file('xl/styles.xml','<styleSheet><fonts count="2"><font><name val="Calibri"/></font><font><name val="Calibri"/><sz val="13"/><color rgb="FFFF0000"/><strike/></font></fonts><fills count="5"><fill/>'+['92D050','F57190','FF0000','FFFF00'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/></patternFill></fill>').join('')+'</fills><cellXfs count="5">'+[0,1,2,3,4].map(i=>'<xf fontId="'+(i?1:0)+'" fillId="'+i+'" borderId="1"><alignment horizontal="left"/></xf>').join('')+'</cellXfs></styleSheet>');
 z.file('xl/sharedStrings.xml','<sst><si><t>Recepción</t></si></sst>');
 z.file('other.bin',Buffer.from([2,3,4]));
 const dates=daysOfMonth(date),cols=[...'BCDEFGHIJKLM'],clock=h=>((h%12)||12)+':00';
 const header=r=>cols.map((c,i)=>cell(c+r,0,clock(i+8)+' - '+clock(i+9))).join('');
 const row=(r,t)=>'<row r="'+r+'">'+t+'</row>';
 let xml=row(2,cell('B2',0,'AGENDA ENERO 2027'))+row(5,header(5));
 for(let r=6;r<=113;r++){
  const k=(r-6)%4,day=dates[Math.floor((r-6)/4)],c=day?calendar(day):{};
  xml+=row(r,cell('A'+r,0,k===1?c.weekday:k===2?(bad&&r===52?45600:c.serial):null)+(k===0?header(r):cols.map(col=>{
   const pos=col+r;
   if(pos==='D51'&&extra)return extra;
   if(pos==='D52')return '<c s="2" r="D52" t="s"><v>0</v></c>';
   if(pos==='C51'&&extra)return '<c s="1" r="C51"><f>1+1</f><v>2</v></c>';
   return cell(pos,pos==='F51'?4:k);
  }).join('')));
 }
 z.file('xl/worksheets/sheet43.xml','<worksheet><sheetData>'+xml+'</sheetData></worksheet>');
 return z.generateAsync({type:'nodebuffer'});
}
const mem=bytes=>({bytes,count:0,async read(){return {bytes:this.bytes};},async write(s,b){this.bytes=b;this.count++;return true;}});
const slots=async io=>(await openWorkbook(io.bytes)).slots(date);
test('Excel: crea, edita, mueve y retira con formato aislado y conserva las otras entradas',async()=>{
 const io=mem(await demo()),old=await JSZip.loadAsync(io.bytes);
 const a=await mirrorExcel(req,io);assert.equal(a.fileId,ORIGINAL);assert.equal(a.row,51);assert.equal(a.col,4);
 const list=await slots(io),s=list.find(x=>x.cell==='D51');assert.equal(s.styled,true);assert.equal(s.value,desired.name);
 assert.equal(list.find(x=>x.cell==='D52').value,'Recepción');
 const next=await JSZip.loadAsync(io.bytes);
 for(const n of Object.keys(old.files).filter(n=>!old.files[n].dir&&!n.endsWith('styles.xml')&&!n.endsWith('sheet43.xml'))){
  assert.deepEqual(await next.file(n).async('nodebuffer'),await old.file(n).async('nodebuffer'));
 }
 const styles=await next.file('xl/styles.xml').async('text');
 assert.match(styles,/<font><b\/><color rgb="FF000000"\/><name val="Calibri"\/><sz val="13"\/><\/font>/);
 assert.match(styles,/<xf fontId="2" fillId="1" borderId="1" applyFont="1">/);
 assert.equal(projectDay(list,[{applied:a,state:'ok'}],staff,date).items.length,1);
 const c=await mirrorExcel({...req,applied:a,desired:{...desired,name:'Nuevo'}},io);
 const b=await mirrorExcel({...req,applied:c,desired:{...desired,time:'11:00'}},io);
 assert.equal((await slots(io)).find(x=>x.cell==='D51').blank,true);
 await mirrorExcel({...req,applied:b,desired:null},io);
 assert.equal((await slots(io)).find(x=>x.cell==='E51').blank,true);
 assert.equal(io.count,4);
});
test('Excel: manual de solo nombre, sin teléfono, no duplica ni libera un horario ajeno',async()=>{
 const io=mem(await demo(cell('D51',1,'Alguien'))),list=await slots(io);
 const {items}=projectDay(list,[],staff,date);
 assert.equal(items.length,2);assert.equal(items[0].name,'Alguien');assert.equal(items[0].phone,undefined);
 assert.equal(items[0].duration,60);assert.equal(items[0].fromExcel,true);
 const windows=availableWindows([{staff:staff[0],windows:[{start:'08:00',end:'20:00'}]}],list)[0].windows;
 assert.deepEqual(windows.map(s=>s.start).slice(0,3),['08:00','11:00','13:00']);
 await assert.rejects(mirrorExcel(req,io),e=>e.code==='destino');
 await assert.rejects(mirrorExcel({...req,applied:{...desired,row:51,col:4,sheetId:43},desired:null},io),e=>e.code==='origen');
 assert.equal(io.count,0);
});
test('Excel: una recepción que se adelanta no pierde su nombre al reintentar',async()=>{
 const io=mem(await demo());io.write=async()=>{io.bytes=await demo(cell('D51',1,'Otro'));return false;};
 await assert.rejects(mirrorExcel(req,io),e=>e.code==='destino');
 assert.equal((await slots(io)).find(x=>x.cell==='D51').value,'Otro');
});
test('Excel: si se movió la fecha, nunca asigna la fila por posición',async()=>{
 const io=mem(await demo('',true));assert.equal((await slots(io)).length,0);
 await assert.rejects(mirrorExcel(req,io),e=>e.code==='sin_fecha');
 assert.equal(io.count,0);
});
test('Excel: el mes siguiente se prepara sin nombres y sin modificar el libro de lectura',async()=>{
 const book=await openWorkbook(await demo()),out=await prepareMonth(book,'2027-02-02');
 assert.equal(book.months.length,1);
 assert.equal(out.months.length,2);
 const list=await out.slots('2027-02-02');assert.equal(list.length,36);
 assert.equal(list.some(x=>!!x.value),false);
 assert.equal((await out.slots(date)).find(x=>x.cell==='D52').value,'Recepción');
});
test('Excel: el servidor envía el ETag y no repite una escritura 412 sin nueva lectura',async t=>{
 const saved=global.fetch,old={...process.env};
 t.after(()=>{global.fetch=saved;for(const k of ['TRADELE_GOOGLE_JSON','TRADELE_XLSX_PROOF'])if(old[k])process.env[k]=old[k];else delete process.env[k];});
 const pk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
 process.env.TRADELE_GOOGLE_JSON=JSON.stringify({private_key:pk,private_key_id:'fixture',client_email:'test@example.iam.gserviceaccount.com',type:'service_account'});
 const bytes=await demo(),meta={id:ORIGINAL,version:'3',headRevisionId:'a',etag:'"3"',md5Checksum:createHash('md5').update(bytes).digest('hex'),fileSize:String(bytes.length),capabilities:{canModifyContent:true,canDownload:true},mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
 let writes=0;
 global.fetch=async(url,opts)=>{
  if(url.startsWith('https://oauth2.'))return Response.json({access_token:'fake',expires_in:3600});
  assert.ok(url.includes(ORIGINAL));
  if(opts.method==='PUT'){writes++;assert.equal(opts.headers['If-Match'],meta.etag);return new Response('',{status:412});}
  return url.includes('alt=media')?new Response(bytes):Response.json(meta);
 };
 const io=drive(),snapshot=await io.read();delete process.env.TRADELE_XLSX_PROOF;
 await assert.rejects(io.write(snapshot,bytes),e=>e.code==='seguridad');
 process.env.TRADELE_XLSX_PROOF=proof();assert.equal(await io.write(snapshot,bytes),false);assert.equal(writes,1);
});
test('Agenda: cambia el nombre manual sin escribir en data.bookings ni enviar mensajes',async()=>{
 let html='',poll,items=[{id:'excel-1',staff:staff[0],status:'confirmada',date,time:'10:00',name:'<Nombre>',fromExcel:true}];
 const b={id:TRADELE,name:'TRADELE'},data={role:'negocio',currentBusiness:b.id,businesses:[b],bookings:[]};
 const context={window:{jaloMorph:(_,v)=>{html=v;},addEventListener(){}},document:{createElement:()=>({}),head:{appendChild(){}},querySelector:()=>({querySelector:()=>null,querySelectorAll:()=>[]}),getElementById:()=>({}),addEventListener(){}},navigator:{onLine:true},location:{hash:'#/agenda'},data,find:()=>b,esc:v=>String(v).replace(/</g,'&lt;'),icon:()=>'',isBlocked:()=>false,contactClient(){},jaloEditAppointment(){},complete(){},cancelBooking(){},today:()=>date,shiftDate:()=>date,selectedBusinessDate:date,businessWorkspace:async()=>{},businessDashboard(){},setInterval:fn=>{poll=fn;},cloudAPI:async action=>{assert.equal(action,'tradele-agenda');return {items};},Date:class extends Date{static now(){return 15000*++clock;}}};
 let clock=0;vm.runInNewContext(readFileSync('public/business-layout.js','utf8'),context);
 await context.businessWorkspace('agenda');await new Promise(r=>setImmediate(r));
 assert.match(html,/Excel · Recepción/);assert.match(html,/&lt;Nombre>/);assert.doesNotMatch(html,/data-contact=/);
 items=[];await poll();await new Promise(r=>setImmediate(r));assert.doesNotMatch(html,/Excel · Recepción/);assert.equal(data.bookings.length,0);
});

test('TRADELE: reserva marzo antes que febrero, sin crear meses intermedios ni copiar citas',async()=>{
 const io=mem(await demo()),first={...desired,date:'2027-03-01'};
 const inserted=await mirrorExcel({business_id:TRADELE,desired:first},io);
 assert.equal(io.count,1);
 let book=await openWorkbook(io.bytes);
 assert.deepEqual(book.months,['ENERO 2027','MARZO 2027']);
 assert.equal((await book.slots(first.date)).find(s=>s.cell==='D7').value,first.name);
 assert.equal((await book.slots(first.date)).filter(s=>s.manual).length,1);
 await mirrorExcel({business_id:TRADELE,desired:{...first,date:'2027-02-01',person:2}},io);
 book=await openWorkbook(io.bytes);
 assert.deepEqual(book.months,['ENERO 2027','FEBRERO 2027','MARZO 2027']);
 assert.equal((await book.slots(first.date)).find(s=>s.cell==='D7').value,first.name);
 await mirrorExcel({business_id:TRADELE,applied:inserted,desired:null},io);
 assert.equal((await (await openWorkbook(io.bytes)).slots(first.date)).find(s=>s.cell==='D7').blank,true);
 assert.equal((await (await openWorkbook(io.bytes)).slots(date)).find(s=>s.cell==='D52').value,'Recepción');
});
test('TRADELE: un cierre aislado no se repite y empate de horario lo mantiene cerrado',async()=>{
 const z=await JSZip.loadAsync(await demo()),path='xl/worksheets/sheet43.xml';
 let raw=await z.file(path).async('text');
 const mondays=daysOfMonth(date).map((d,i)=>[d,7+4*i]).filter(([d])=>calendar(d).weekday==='LUNES');
 for(const [i,[,r]] of mondays.entries()){
  if(i<2)raw=raw.replace('r="D'+r+'" s="1"','r="D'+r+'" s="4"');
  if(!i)raw=raw.replace('r="E'+r+'" s="1"','r="E'+r+'" s="4"');
 }
 z.file(path,raw);
 const book=await openWorkbook(await z.generateAsync({type:'nodebuffer'}));
 const generated=await prepareMonth(book,'2027-03-01');
 const list=await generated.slots('2027-03-01');
 assert.equal(list.find(s=>s.cell==='D7').allowed,false);
 assert.equal(list.find(s=>s.cell==='E7').allowed,true);
 assert.equal(list.find(s=>s.cell==='E7').blank,true);
});
test('TRADELE: no crea hojas antes de 2027 ni escribe si el origen es histórico',async()=>{
 const io=mem(await demo());
 const book=await openWorkbook(io.bytes);
 await assert.rejects(prepareMonth(book,'2026-12-28'),e=>e.code==='plantilla');
 await assert.rejects(mirrorExcel({business_id:TRADELE,desired:{...desired,date:'2026-12-28'}},io),e=>e.code==='sin_fecha');
 assert.equal(io.count,0);
});
test('TRADELE: sin plantilla de enero, no se intenta copiar otra hoja',async()=>{
 const z=await JSZip.loadAsync(await demo());
 z.file('xl/workbook.xml',(await z.file('xl/workbook.xml').async('text')).replace('ENERO 2027','DICIEMBRE 2026'));
 const book=await openWorkbook(await z.generateAsync({type:'nodebuffer'}));
 await assert.rejects(prepareMonth(book,'2027-02-01'),e=>e.code==='plantilla');
});
