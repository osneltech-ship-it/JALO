import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../public/business-detail.js',import.meta.url),'utf8');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const context={window:{},document:{querySelector:()=>null},data:{businessRatings:[]},route(){},loadBusinessReviews(){},clientCard(){},setInterval(){},esc:escape,icon:()=>'<svg aria-hidden="true"></svg>'};
vm.runInNewContext(source,context);
const markup=context.window.jaloContactMarkup;
const b={id:'b',name:'JALO Prueba',address:'Calle 5 & Norte, #100',city:'Hermosillo',state:'Sonora',phone:'642 111 1111',whatsapp2:'+52 642 222 2222',whatsappLabel:'Citas',whatsapp2Label:'Información'};

test('los dos WhatsApps tienen destino y propósito independientes',()=>{
 const html=markup(b);
 assert.match(html,/href="https:\/\/wa.me\/526421111111"/);
 assert.match(html,/href="https:\/\/wa.me\/526422222222"/);
 assert.match(html,/<small>Citas<\/small>/);
 assert.match(html,/<small>Información<\/small>/);
 assert.match(html,/href="tel:\+526421111111"/);
 assert.equal((html.match(/>Enviar WhatsApp</g)||[]).length,2);
});
test('Maps usa la dirección real y la ciudad del negocio, con enlace a indicaciones',()=>{
 const html=markup(b);
 const url=new URL(html.match(/href="(https:\/\/www\.google\.com\/maps\/[^"]+)"/)[1].replaceAll('&amp;','&'));
 assert.equal(url.pathname,'/maps/dir/');
 assert.equal(url.searchParams.get('destination'),'Calle 5 & Norte, #100, Hermosillo, Sonora, México');
 assert.match(html,/Cómo llegar/);
 assert.match(html,/Calle 5 &amp; Norte, #100/);
});
test('Maps prioriza coordenadas válidas, no las vacías ni fuera de rango',()=>{
 assert.match(markup({...b,lat:27.08,lng:-109.44}),/destination=27.08%2C-109.44/);
 assert.match(markup({...b,lat:'',lng:''}),/destination=Calle/);
 assert.match(markup({...b,lat:95,lng:-109.44}),/destination=Calle/);
 assert.doesNotMatch(markup({name:'Sin ubicación'}),/google\.com\/maps/);
});
test('los números ausentes, inválidos o duplicados no crean botones falsos',()=>{
 assert.doesNotMatch(markup({name:'Sin contacto',phone:'',whatsapp2:'abc'}),/wa\.me/);
 assert.equal((markup({...b,whatsapp2:'+5216421111111'}).match(/https:\/\/wa.me\//g)||[]).length,1);
 assert.equal((markup({...b,whatsapp2:''}).match(/https:\/\/wa.me\//g)||[]).length,1);
});
test('el nombre y etiquetas personalizadas se escapan y los enlaces son seguros',()=>{
 const html=markup({...b,name:'<b>Negocio</b>',whatsappLabel:'<script>prueba</script>'});
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/&lt;script&gt;prueba&lt;\/script&gt;/);
 assert.equal((html.match(/target="_blank" rel="noopener noreferrer"/g)||[]).length,3);
});
test('el perfil registrado y el acceso directo usan el mismo componente',()=>{
 assert.match(context.window.jaloPublicProfileMarkup({...b,cat:'Belleza',tag:'J',gallery:[]}),/jcontact-panel/);
 assert.match(readFileSync(new URL('../public/access-sharing.js',import.meta.url),'utf8'),/window\.jaloContactMarkup\(b\)/);
});
