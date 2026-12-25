// Analizar las partes OOXML sin reserializar las hojas ajenas, dibujos o formatos.
import sax from 'sax';
import {fail} from './layout.js';
export function requireOK(condition,code='estructura'){if(!condition)fail(code);}
export function xml(raw) {
 requireOK(typeof raw==='string'&&raw.length<10_000_000&&!/<!DOCTYPE|<!ENTITY/i.test(raw));
 const p=sax.parser(true,{strictEntities:true,trim:false,normalize:false});
 const stack=[];let doc;
 p.onopentag=tag=>{
  const item={tag:tag.name,a:tag.attributes,start:p.startTagPosition-1,openEnd:p.position,
    children:[],text:'',empty:tag.isSelfClosing};
  const parent=stack.at(-1);
  if(parent)parent.children.push(item);else doc=item;
  requireOK(stack.length<48);stack.push(item);
 };
 p.ontext=p.oncdata=t=>{if(stack.length)stack.at(-1).text+=t;};
 p.onclosetag=()=>{const n=stack.pop();n.close=n.empty?n.openEnd:p.startTagPosition-1;n.end=p.position;};
 try{p.write(raw).close();}catch{fail('estructura');}
 requireOK(doc&&stack.length===0);
 return doc;
}
export const one=(node,tag)=>node?.children.find(x=>x.tag===tag);
export const many=(node,tag)=>node?.children.filter(x=>x.tag===tag)||[];
export const rawOf=(s,n)=>s.slice(n.start,n.end);
export const escapeXml=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
export function attr(s,k,v){
 const key=new RegExp('\\s'+k+'\\s*=\\s*("[^"]*"|\'[^\']*\')');
 const value=' '+k+'="'+escapeXml(v)+'"';
 return key.test(s)?s.replace(key,()=>value):s.replace(/\/?>$/,m=>value+m);
}
export function change(s,edits){
 let result='',last=0;
 for(const [start,end,value] of edits.sort((a,b)=>a[0]-b[0])){
  requireOK(start>=last&&end>=start&&end<=s.length);
  result+=s.slice(last,start)+value;last=end;
 }
 return result+s.slice(last);
}
export const replaceNode=(n,s)=>[n.start,n.end,s];
export function append(s,root,value){
 requireOK(root&&!root.empty);return change(s,[[root.close,root.close,value]]);
}
export function rich(n){
 if(!n)return '';
 return n.children.map(c=>c.tag==='t'?c.text:c.tag==='r'?one(c,'t')?.text||'':'').join('');
}
export function cellText(n,sst){
 const v=one(n,'v')?.text;
 if(n.a.t==='inlineStr')return rich(one(n,'is'));
 if(n.a.t==='s'){requireOK(/^\d+$/.test(v)&&sst[+v]);return rich(sst[+v]);}
 return v??'';
}
export function address(s){
 const m=/^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/.exec(s);
 requireOK(m);return [Number(m[2]),[...m[1]].reduce((a,c)=>a*26+c.charCodeAt(0)-64,0)];
}
export function intersects(ref,r,c){
 const [a,b=a]=ref.split(':'),[r1,c1]=address(a),[r2,c2]=address(b);
 return r>=r1&&r<=r2&&c>=c1&&c<=c2;
}
export function writeCell(n,style,text,numeric=false){
 const a=' r="'+n.a.r+'" s="'+style+'"';
 if(text==null)return '<c'+a+'/>';
 return numeric?'<c'+a+'><v>'+text+'</v></c>':'<c'+a+' t="inlineStr"><is><t xml:space="preserve">'+escapeXml(text)+'</t></is></c>';
}
