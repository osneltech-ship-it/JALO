import {createSign,randomInt} from 'node:crypto';
import {SHEET_ID,TEMPLATE,calendar,daysOfMonth,grid,makeMonth,fail} from './layout.js';

const authUrl='https://oauth2.googleapis.com/token';
const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+SHEET_ID;
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
let token=null;
async function accessToken() {
  const json=process.env.TRADELE_GOOGLE_JSON;
  if(!json)fail('credenciales');
  if(token?.json===json&&token.until>Date.now()+60000)return token.value;
  let key,assertion;
  try {
    key=JSON.parse(json);
    if(key.type!=='service_account'||!key.client_email?.endsWith('.gserviceaccount.com'))fail('credenciales');
    const iat=Math.floor(Date.now()/1000);
    const payload=b64({alg:'RS256',typ:'JWT'})+'.'+b64({
      iss:key.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:authUrl,iat,exp:iat+3600
    });
    assertion=payload+'.'+createSign('RSA-SHA256').update(payload).sign(key.private_key,'base64url');
  } catch {fail('credenciales');}
  const response=await fetch(authUrl,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(6500),redirect:'error'}).catch(()=>fail('google'));
  if(!response.ok)fail('credenciales');
  const data=await response.json().catch(()=>fail('google'));
  if(!data.access_token)fail('credenciales');
  token={json,value:data.access_token,until:Date.now()+Number(data.expires_in||0)*1000};
  return token.value;
}
async function request(path,body) {
  const auth=await accessToken();
  const r=await fetch(endpoint+path,{
    headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000),redirect:'error'
  }).catch(()=>fail('google'));
  if(r.status===401)token=null;
  if(!r.ok)fail(r.status===403?'permisos':r.status===429?'cuota':'google');
  return r.json().catch(()=>fail('google'));
}
const fields='sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),merges,data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue,hyperlink,note,effectiveFormat(backgroundColor,backgroundColorStyle)))))';
async function read(title) {
  const qs=new URLSearchParams({ranges:"'"+title+"'!A1:M113",fields});
  const data=await request('?'+qs);
  const tab=data.sheets?.find(s=>s.properties.title===title);
  if(!tab||!tab.data?.[0]?.rowData||tab.properties.gridProperties.columnCount<13)fail('estructura');
  return tab;
}
export async function batch(requests) {return request(':batchUpdate',{requests});}
const lastTemplateMonth='2027-05';
export async function slots(date,create=false) {
  const {title,weekday}=calendar(date);
  if(weekday==='DOMINGO')return [];
  const info=await request('?fields=sheets(properties(sheetId,title))');
  if(!info.sheets?.length)fail('estructura');
  if(info.sheets.some(t=>t.properties.title===title)) return grid(await read(title),date);
  if(date.slice(0,7)<=lastTemplateMonth)return [];
  if(info.sheets.some(t=>t.properties.title.trim().toUpperCase()===title))fail('estructura');
  const tpl=await read(TEMPLATE);
  const changes=makeMonth(tpl,date,randomInt(10000000,2000000000));
  if(!create) {
    // Vista previa solamente. No copiar nombres de mayo ni crear pestañas al navegar.
    const i=daysOfMonth(date).indexOf(date);
    const sample=daysOfMonth('2027-05-01')[Math.min(i,25)];
    return grid(tpl,sample).map(s=>({...s,date,blank:true,value:undefined,plain:false,preview:true}));
  }
  // Evitar que la duplicación propague datos ajenos fuera de las 26 jornadas.
  const infoTemplate=await request('?'+new URLSearchParams({
    ranges:"'"+TEMPLATE+"'",
    fields:'sheets(properties(sheetId,title),data(rowData(values(userEnteredValue,note,hyperlink))))'
  }));
  const full=infoTemplate.sheets?.find(x=>x.properties.sheetId===tpl.properties.sheetId);
  if(!full?.data?.[0]?.rowData)fail('plantilla');
  for(const [i,row] of full.data[0].rowData.entries()){
    for(const [j,v] of (row.values||[]).entries()){
      if(!(v.userEnteredValue||v.note||v.hyperlink))continue;
      const service=i>=6&&i<109&&i%4!==1&&j>=1&&j<=12;
      const calendarDate=j===0&&i>=6&&i<109&&[2,3].includes(i%4);
      const header=i<6&&j<=12||i>=6&&i<109&&i%4===1&&j<=12;
      if(!service&&!calendarDate&&!header||!service&&(v.note||v.hyperlink))fail('plantilla');
    }
  }
  try{await batch(changes);}catch(err){
    // Otra cita pudo crear el mes entre la consulta y la escritura.
    try{return grid(await read(title),date);}catch{throw err;}
  }
  return grid(await read(title),date);
}
