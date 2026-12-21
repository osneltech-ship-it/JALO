export function phone(value){let n=String(value||'').replace(/\D/g,'');if(n.length===10)n='52'+n;if(/^521\d{10}$/.test(n))n='52'+n.slice(-10);return /^52\d{10}$/.test(n)?n:null;}
const clean=v=>String(v||'').replace(/[\r\n*~`_]/g,' ').trim().slice(0,180);
export function message(a,b,kind,details=false){
 const heading={confirmation:'Tu cita está confirmada',change:'Tu cita cambió de horario',cancel:'Tu cita fue cancelada',reminder24:'Recordatorio de tu cita de mañana',reminder2:'Tu cita se acerca'}[kind];
 const when=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Hermosillo',dateStyle:'full',timeStyle:'short'}).format(new Date(a.starts_at));
 return [`*JALO | ${heading}*`,`Hola${a.body?.name?', '+clean(a.body.name):''}. 👋`,`🏪 Negocio: ${clean(b.body?.name)}`,`📅 Fecha y hora: ${when}`,details&&a.body?.service?`Servicio y especificaciones: ${clean(a.body.service)}`:'', 'Consulta tus citas: https://jalocitas.com/#/citas','Para dejar de recibir avisos, responde BAJA.'].filter(Boolean).join('\n\n');
}
