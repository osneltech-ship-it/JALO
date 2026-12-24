// Solo lectura del perfil público y de horarios. Sin sesión, sin claves y sin reservar.
// Usar únicamente con el dominio de tu propio proyecto JALO.
const business='negocio-38de0e4f-34a3-4a07-8e12-960953f668ea';
const input=process.argv[2]||'https://jalocitas.com';
function safeURL(value) {
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')throw Error('dominio');
  return u.origin;
}
async function call(origin,action,params,body) {
  const url=new URL('/api/index',origin);
  url.search=new URLSearchParams({action,...params});
  const r=await fetch(url,{method:body?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(14000),
    headers:body?{'Content-Type':'application/json',Origin:origin}:{},body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>null);
  return {status:r.status,data};
}
async function run() {
  const domain=safeURL(input);
  console.log('Dominio comprobado:',domain);
  const profile=await call(domain,'biz-public-detail',{}, {business});
  if(profile.status===403&&profile.data?.error==='Origen no autorizado'){
    console.log('Perfil: HTTP 403 · Origen no autorizado. Revisa APP_ALLOWED_ORIGINS y el despliegue de Producción.');
    process.exitCode=1;
    return;
  }
  if(profile.status!==200||profile.data?.business?.id!==business){
    console.log('Perfil: HTTP',profile.status,'· No se confirmó el perfil. Revisa el dominio y el despliegue.');
    process.exitCode=1;
    return;
  }
  console.log('Perfil: HTTP 200 · El servidor aceptó este origen en la consulta pública.');
  const date='2027-05-03';
  const slots=await call(domain,'availability',{business,date});
  if(slots.status!==200||!Array.isArray(slots.data?.windows)){
    console.log('Horarios: HTTP',slots.status,'· No se pudo confirmar la conexión de TRADELE.');
    process.exitCode=1;
    return;
  }
  console.log('Horarios: HTTP 200 · Google Sheets:',slots.data.liveSheet===true?'activo':'no detectado en esta respuesta');
  console.log('Esta prueba no envía ninguna reserva ni demuestra que Google permita escribir.');
}
await run().catch(()=>{console.error('No se pudo verificar. Usa solo la dirección raíz HTTPS de tu JALO y revisa tu conexión.');process.exitCode=1;});
