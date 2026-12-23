export function phone(value){let n=String(value||'').replace(/\D/g,'');if(n.length===10)n='52'+n;if(/^521\d{10}$/.test(n))n='52'+n.slice(-10);return /^52\d{10}$/.test(n)?n:null;}
const clean=v=>String(v||'').replace(/[\r\n*~`_]/g,' ').trim().slice(0,180);
export function message(a,b,kind,details=false){
 const heading={confirmation:'Tu cita está confirmada',change:'Tu cita cambió de horario',cancel:'Tu cita fue cancelada',reminder24:'Recordatorio de tu cita de mañana',reminder2:'Tu cita se acerca'}[kind];
 const when=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Hermosillo',dateStyle:'full',timeStyle:'short'}).format(new Date(a.starts_at));
 return [`*JALO | ${heading}*`,`Hola${a.body?.name?', '+clean(a.body.name):''}. 👋`,`🏪 Negocio: ${clean(b.body?.name)}`,`📅 Fecha y hora: ${when}`,details&&a.body?.service?`Servicio y especificaciones: ${clean(a.body.service)}`:'', 'Consulta tus citas: https://jalocitas.com/#/citas'].filter(Boolean).join('\n\n');
}
export function alertPhone(b){return phone(b?.body?.whatsappAlerts==='secondary'&&b?.body?.whatsapp2?b.body.whatsapp2:b?.body?.phone);}
export function businessMessage(a,b,deposit=null){
 const price=Number(a.price_cents)/100,amount=deposit?Number(deposit.amount_cents)/100:0;
 const home=a.body?.mode==='domicilio';
 const when=new Intl.DateTimeFormat('es-MX',{timeZone:'America/Hermosillo',dateStyle:'full',timeStyle:'short'}).format(new Date(a.starts_at));
 const currency=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(v);
 return [
  '*JALO | '+(home?'Solicitud a domicilio': 'Comprobante de anticipo')+'*',
  '🏪 '+clean(b.body?.name),
  '👤 *Cliente:* '+clean(a.body?.name)+'\n📱 *Teléfono:* +'+clean(a.body?.phone),
  '✂️ *Servicio:* '+clean(a.body?.service)+'\n📅 *Fecha y hora:* '+when+'\n👤 *Profesional:* '+clean(a.staff),
  '💵 *Importe provisional:* '+currency(price)+(deposit?'\n*Anticipo por verificar:* '+currency(amount)+'\n*Restante estimado:* '+currency(Math.max(0,price-amount)):''),
  home?'🏠 Consulta la dirección en tu agenda privada. Confirma que podrás atender el domicilio.':'',
  deposit?'Verifica el abono bancario antes de aprobar.':'La reserva está pendiente de tu aceptación.',
  '📲 *Revisar solicitud en JALO:*\nhttps://jalocitas.com/#/negocio-panel/agenda?cita='+a.id
 ].filter(Boolean).join('\n\n');
}
