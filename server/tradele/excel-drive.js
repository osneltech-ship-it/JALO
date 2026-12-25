import {createHash,createSign,createHmac,timingSafeEqual} from 'node:crypto';
import {ORIGINAL,TRADELE,openWorkbook} from './excel-book.js';
import {fail,SHEET_ID} from './layout.js';

const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const root='https://www.googleapis.com/drive/v2/files/';
const upload='https://www.googleapis.com/upload/drive/v2/files/';
const auth='https://oauth2.googleapis.com/token';
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const md5=bytes=>createHash('md5').update(bytes).digest('hex');
const headers='id,title,mimeType,version,headRevisionId,etag,md5Checksum,fileSize,labels(trashed),capabilities(canModifyContent,canDownload)';
const key=()=>{
 try{
  const k=JSON.parse(process.env.TRADELE_GOOGLE_JSON);
  if(k.type==='service_account'&&k.client_email?.endsWith('.gserviceaccount.com')&&k.private_key)return k;
 }catch{}
 fail('credenciales');
};
export function proof(){
 const k=key();
 return createHmac('sha256',k.private_key).update('JALO-TRADELE-22/Drive-v2/verified-media/If-Match/'+ORIGINAL+'/'+TRADELE).digest('hex');
}
export const ready=()=>{
 const value=process.env.TRADELE_XLSX_PROOF?.trim();
 return !!value&&/^[a-f0-9]{64}$/.test(value)&&timingSafeEqual(Buffer.from(value,'hex'),Buffer.from(proof(),'hex'));
};
// La versión incluye cambios de metadatos. Para el contenido, exigir la misma
// revisión binaria, el mismo tamaño y el mismo MD5. ETag sólo para el If-Match.
const same=(a,b)=>a.id===b.id&&a.headRevisionId===b.headRevisionId&&
 a.md5Checksum===b.md5Checksum&&+a.fileSize===+b.fileSize;
const matches=(m,b)=>m.md5Checksum===md5(b)&&+m.fileSize===b.length;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const uncertain=()=>{
 const err=new Error('TRADELE: escritura sin confirmar. No se reintentará automáticamente.');
 err.code='incierta';err.conflict=true;throw err;
};
const cache=new Map();
const request=(url,opts)=>fetch(url,{...opts,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9500)}).catch(()=>fail('google'));
async function access(write=false){
 const k=key(),scope='https://www.googleapis.com/auth/drive'+(write?'':'.readonly');
 const id=scope+k.client_email+k.private_key_id;
 const cached=cache.get(id);
 if(cached?.until>Date.now()+90000)return cached.token;
 const iat=Math.floor(Date.now()/1000);
 const data=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:k.client_email,scope,aud:auth,iat,exp:iat+3600});
 const assertion=data+'.'+createSign('RSA-SHA256').update(data).sign(k.private_key,'base64url');
 const r=await request(auth,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
 const token=await r.json().catch(()=>fail('credenciales'));
 if(!r.ok||!token.access_token)fail('credenciales');
 cache.set(id,{until:Date.now()+Number(token.expires_in||0)*1000,token:token.access_token});
 return token.access_token;
}
export function drive(id=ORIGINAL){
 const dummy=id!==ORIGINAL;
 if(!/^[A-Za-z0-9_-]{20,120}$/.test(id)||id===SHEET_ID)fail('identidad');
 const fetchDrive=async(url,opts={},write=false)=>{
  const Authorization='Bearer '+await access(write);
  const r=await request(url,{...opts,headers:{Authorization,...opts.headers}});
  if(r.status===401)cache.clear();
  if(!r.ok&&!(write&&r.status===412))fail(r.status===403||r.status===404?'permisos':r.status===429?'cuota':'google');
  return r;
 };
 async function meta(write=false){
  const r=await fetchDrive(root+id+'?'+new URLSearchParams({fields:headers,supportsAllDrives:'true'}),{},write);
  const m=await r.json().catch(()=>fail('respuesta'));
  if(m.id!==id||m.mimeType!==mime||m.labels?.trashed||!m.capabilities?.canDownload||
   !m.capabilities?.canModifyContent||!m.version||!m.headRevisionId||!/^"[^"\r\n]+"$/.test(m.etag||'')||
   !/^[a-f0-9]{32}$/i.test(m.md5Checksum||'')||!(Number(m.fileSize)>0&&Number(m.fileSize)<8_000_000))fail('permisos');
  if(dummy&&m.title!=='JALO-PRUEBA-TRADELE.xlsx')fail('identidad');
  return m;
 }
 async function read(){
  // Una edición simultánea sí invalida la lectura. Una diferencia sólo de
  // versión o de ETag no invalida bytes identificados por su revisión.
  for(let n=0;n<3;n++){
   if(n>0)await pause(n*180);
   const before=await meta();
   const query='?alt=media&supportsAllDrives=true';
   const path=root+id+query;
   let r;
   try{r=await fetchDrive(path+'&revisionId='+encodeURIComponent(before.headRevisionId));}
   catch(e){
    // Algunos entornos no permiten descargar versiones por ID. El control
    // de doble lectura sigue siendo obligatorio también en este caso.
    if(e.code!=='permisos'&&e.code!=='google')throw e;
    r=await fetchDrive(path);
   }
   const bytes=Buffer.from(await r.arrayBuffer().catch(()=>fail('google')));
   const after=await meta();
   if(same(before,after)&&matches(after,bytes))return {bytes,meta:after};
  }
  fail('revision');
 }
 async function put(tag,bytes){
  const q=new URLSearchParams({uploadType:'media',supportsAllDrives:'true',newRevision:'true',
   fields:'id,version,md5Checksum,etag,headRevisionId,fileSize'});
  const r=await fetchDrive(upload+id+'?'+q,
   {method:'PUT',headers:{'Content-Type':mime,'If-Match':tag},body:bytes},true);
  return {status:r.status,reply:r.ok?await r.json().catch(()=>null):null};
 }
 let testTag, testRevision;
 async function write(snapshot,bytes){
  if(snapshot.meta.id!==id||(!dummy&&!ready()))fail('seguridad');
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>=8_000_000)fail('estructura');
  if(!matches(snapshot.meta,snapshot.bytes))fail('revision');
  // Revalidar el contenido con el MISMO permiso de escritura antes de enviar.
  const recent=await meta(true);
  if(!same(recent,snapshot.meta))return false;
  
  if(dummy){testTag=recent.etag;testRevision=recent.headRevisionId;}
  const ack=await put(recent.etag,bytes).catch(e=>{
   if(['permisos','cuota','credenciales'].includes(e.code))throw e;
   uncertain();
  });
  if(ack.status===412)return false;
  const out=ack.reply;
  if(out?.id!==id||out.md5Checksum!==md5(bytes)||out.headRevisionId===recent.headRevisionId||
    (out.fileSize!=null&&+out.fileSize!==bytes.length))uncertain();
  // Sólo volver a leer; jamás repetir el PUT por una respuesta ambigua.
  for(const ms of [0,250,700,1500]){
   if(ms)await pause(ms);
   const after=await meta(true).catch(()=>null);
   if(!after||same(after,recent))continue;
   if(!matches(after,bytes)||(out.headRevisionId&&out.headRevisionId!==after.headRevisionId))uncertain();
   return true;
  }
  uncertain();
 }
 // Únicamente para el libro de prueba verificado por el instalador. No hay
 // acceso a esta opción desde el servidor ni se admite el ID del original.
 async function testStale(old,bytes){
  if(!dummy||old.meta.id!==id||!matches(old.meta,old.bytes)||!Buffer.isBuffer(bytes)||
   !bytes.length||bytes.length>120000||old.bytes.equals(bytes))fail('seguridad');
  const now=await meta(true);
  if(!testTag||testRevision!==old.meta.headRevisionId||same(old.meta,now)||now.etag===testTag)fail('revision');
  const tag=testTag;testTag=undefined;
  return (await put(tag,bytes)).status;
 }
 return {read,write,meta,...(dummy?{testStale}:{})};
}
export async function readOriginal(){
 const {bytes,meta}=await drive().read();
 return {book:await openWorkbook(bytes),meta};
}
// Solo reutilizar lecturas de la misma revisión; nunca usar una caché para reservar.
let current, inflight;
export async function displayBook(){
 if(inflight)return inflight;
 inflight=(async()=>{
  const m=await drive().meta();
  if(current&&same(current.meta,m))return current.book;
  current=await readOriginal();return current.book;
 })();
 try{return await inflight;}finally{inflight=null;}
}
