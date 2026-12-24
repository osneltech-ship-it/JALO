// Node 20+; sin escritura, sin datos de pacientes, sin mostrar claves.
import {readFile} from 'node:fs/promises';
import {slots} from '../server/tradele/google.js';
try {
  if(process.argv[2])process.env.TRADELE_GOOGLE_JSON=await readFile(process.argv[2],'utf8');
  const day=await slots('2027-05-03');
  if(day.length!==36||![0,1,2].every(i=>day.some(s=>s.person===i&&s.allowed)))throw Error('plantilla');
  console.log('Google Sheets: lectura OK. Plantilla MAYO 2027: tres profesionales reconocidos.');
} catch(e){
  const codes={credenciales:'Verifica el JSON de la cuenta de servicio',permisos:'Revisa el permiso de Editor y la API de Sheets',cuota:'Espera antes de reintentar',google:'Revisa la conexión y el acceso a la copia'};
  console.error('No se activó nada. '+(codes[e.code]||'No se pudo validar la plantilla.'));
  process.exitCode=1;
}
