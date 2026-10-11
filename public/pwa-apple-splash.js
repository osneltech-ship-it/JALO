/* Cargar en head. Las pantallas no listadas usan el arranque estándar. */
(() => {
const dimensions=[[640,1136],[750,1334],[828,1792],[1125,2436],[1170,2532],[1179,2556],[1206,2622],[1242,2688],[1284,2778],[1290,2796],[1320,2868],[1536,2048],[1620,2160],[1640,2360],[1668,2224],[1668,2388],[2048,2732]];
const ratio=window.devicePixelRatio || 1,w=Math.round(Math.min(screen.width,screen.height)*ratio),h=Math.round(Math.max(screen.width,screen.height)*ratio);
if(!dimensions.some(([x,y])=>x===w&&y===h))return;
for(const orientation of ['portrait','landscape']){
 const link=document.createElement('link');link.rel='apple-touch-startup-image';
 link.href=`./splash/apple-${orientation==='portrait'?w+'x'+h:h+'x'+w}.png`;
 link.media=`(orientation: ${orientation})`;
 document.head.appendChild(link);
}
})();
