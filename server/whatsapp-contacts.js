export function mexicanPhone(value){
 let n=String(value||'').replace(/\D/g,'');
 if(n.length===10)n='52'+n;
 if(/^521\d{10}$/.test(n))n='52'+n.slice(-10);
 if(!/^52\d{10}$/.test(n))throw Error('Escribe un WhatsApp mexicano válido de 10 dígitos');
 return n;
}
export function normalizeContacts(input,primary,old={}){
 const label=v=>String(v||'').trim().slice(0,40);
 const secondRaw=input.whatsapp2===undefined?old.whatsapp2:input.whatsapp2;
 const second=secondRaw?mexicanPhone(secondRaw):'';
 const first=primary?mexicanPhone(primary):'';
 if(second&&!first)throw Error('Configura el primer WhatsApp antes del segundo');
 if(second&&second===first)throw Error('Los dos números de WhatsApp deben ser diferentes');
 const route=input.whatsappAlerts===undefined?old.whatsappAlerts:input.whatsappAlerts;
 return {phone:first,whatsapp2:second,whatsappLabel:label(input.whatsappLabel??old.whatsappLabel)||'Reservaciones',whatsapp2Label:label(input.whatsapp2Label??old.whatsapp2Label)||'Información',whatsappAlerts:route==='secondary'&&second?'secondary':'primary'};
}
export function alertPhone(b){return b?.whatsappAlerts==='secondary'&&b?.whatsapp2?b.whatsapp2:b?.phone;}
