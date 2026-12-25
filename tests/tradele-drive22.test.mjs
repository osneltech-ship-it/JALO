import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {drive,proof,ready} from '../server/tradele/excel-drive.js';
import {testDummy} from '../scripts/tradele-original.mjs';
import {ORIGINAL,TRADELE} from '../server/tradele/excel-book.js';
import {mirrorExcel} from '../server/tradele/excel-sync.js';
import {SHEET_ID} from '../server/tradele/layout.js';
const dummy='fixture01234567890123456789';
const link='https://docs.google.com/spreadsheets/d/'+dummy+'/edit';
const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'});
const md5=b=>createHash('md5').update(b).digest('hex');
const fixture=Buffer.from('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','base64');
function mock(t,mode='normal',bytes=fixture){
 const old=global.fetch;
 const variables=['TRADELE_GOOGLE_JSON','TRADELE_XLSX_PROOF'];
 const saved=variables.map(k=>process.env[k]);
 t.after(()=>{global.fetch=old;variables.forEach((k,i)=>{if(saved[i]==null)delete process.env[k];else process.env[k]=saved[i]})});
 process.env.TRADELE_GOOGLE_JSON=JSON.stringify({private_key:key,private_key_id:'fake',client_email:'test@demo.iam.gserviceaccount.com',type:'service_account'});
 delete process.env.TRADELE_XLSX_PROOF;
 let head=1,version=0,puts=0,gets=0,stale=0;
 global.fetch=async (url,opt)=>{
  if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'fixture',expires_in:3600});
  const u=new URL(url),id=u.pathname.split('/').pop();
  assert.ok(id===dummy||id===ORIGINAL);
  assert.equal(u.hostname,'www.googleapis.com');
  if(opt.method==='PUT'){
   puts++;
   if(opt.headers['If-Match']!=='"v'+version+'"'){stale++;
    if(mode!=='ignored')return new Response(null,{status:412});
   }
   if(mode==='timeout')throw Error('timeout');
   bytes=Buffer.from(opt.body);head++;
  }
  if(u.searchParams.get('alt')==='media'){
   gets++;
   if(mode==='change'&&gets===1){head++;bytes=Buffer.from('nuevo');}
   if(mode==='corrupt')return new Response('incompleto');
   if(mode==='nopin'&&u.searchParams.has('revisionId'))return new Response(null,{status:403});
   return new Response(bytes);
  }
  version++;
  return Response.json({id,title:id===dummy?'JALO-PRUEBA-TRADELE.xlsx':'agenda.xlsx',version:String(version),headRevisionId:String(head),
    etag:'"v'+version+'"',md5Checksum:md5(bytes),fileSize:String(bytes.length),capabilities:{canModifyContent:true,canDownload:true},
    mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 };
 return {get bytes(){return bytes},get writes(){return puts},get stale(){return stale},get reads(){return gets}};
}
test('22: aunque cambian versión y ETag en cada GET, se verifica el contenido y se exige 412',async t=>{
 const m=mock(t);await testDummy(link);
 assert.equal(m.writes,2);assert.equal(m.stale,1);
 assert.ok(!m.bytes.equals(fixture));assert.equal(ready(),false);
});
test('22: sin 412 no se autoriza la escritura',async t=>{
 const m=mock(t,'ignored');await assert.rejects(testDummy(link),e=>e.safe?.includes('NO rechazó'));
 assert.equal(m.writes,2);assert.equal(m.stale,1);assert.equal(ready(),false);
 await assert.rejects(testDummy(link),e=>e.safe?.includes('ya aceptó'));assert.equal(m.writes,2);
});
test('22: la prueba nunca acepta la agenda original ni la copia de Sheets',async t=>{
 const m=mock(t);for(const id of [ORIGINAL,SHEET_ID])await assert.rejects(testDummy(link.replace(dummy,id)));
 assert.equal(m.writes,0);assert.equal(m.reads,0);
});
test('22: si cambió el contenido se vuelve a leer, no se valida el antiguo',async t=>{
 const m=mock(t,'change');const d=drive();const result=await d.read();assert.equal(m.reads,2);assert.equal(result.bytes.toString(),'nuevo');assert.equal(m.writes,0);
});
test('22: si la huella no corresponde, no se acepta el contenido',async t=>{
 const m=mock(t,'corrupt');await assert.rejects(drive().read(),e=>e.code==='revision');assert.equal(m.writes,0);
});
test('22: si la revisión fijada no está disponible se exige igualmente doble lectura y huella',async t=>{
 const m=mock(t,'nopin');const snap=await drive().read();assert.ok(snap.bytes.equals(fixture));assert.equal(m.reads,2);assert.equal(m.writes,0);
});
test('22: no se escribe sin la autorización y no se repite un PUT incierto',async t=>{
 const m=mock(t,'timeout'),d=drive(),snap=await d.read();
 await assert.rejects(d.write(snap,Buffer.from('otro')),e=>e.code==='seguridad');assert.equal(m.writes,0);
 process.env.TRADELE_XLSX_PROOF=proof();assert.equal(ready(),true);
 await assert.rejects(d.write(snap,Buffer.from('otro')),e=>e.code==='incierta'&&e.conflict);
 assert.equal(m.writes,1);
});
test('22: la integración del original no ofrece modo de prueba sobre la agenda',async t=>{
 const m=mock(t);assert.equal(drive().testStale,undefined);assert.throws(()=>drive(SHEET_ID));assert.equal(m.writes,0);
});
test('22: la cola no vuelve a enviar una escritura no confirmada',async t=>{
 const m=mock(t);await assert.rejects(mirrorExcel({business_id:TRADELE,last_error:'incierta',desired:{date:'2027-01-14',person:0,time:'10:00',name:'Demo'}}),e=>e.code==='incierta'&&e.conflict);
 assert.equal(m.writes,0);
});
