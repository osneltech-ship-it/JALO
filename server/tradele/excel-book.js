import JSZip from 'jszip';
import {posix as path} from 'node:path';
import {calendar,daysOfMonth,grid,locateDay,fail,COLORS} from './layout.js';
import {xml,one,many,rawOf,change,replaceNode,append,attr,escapeXml,rich,cellText,address,intersects,writeCell,requireOK} from './excel-xml.js';

export const ORIGINAL='1Gmb9J3ikEVa4sIGVB_wgvPTmpVGs9Hru';
export const TRADELE='negocio-38de0e4f-34a3-4a07-8e12-960953f668ea';
const workbook='xl/workbook.xml',rels='xl/_rels/workbook.xml.rels',styles='xl/styles.xml',types='[Content_Types].xml';
const sheetType='http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
const mimeSheet='application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const at=(r,c)=>String.fromCharCode(64+c)+r;
const fmt=(v)=>v.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const colRGB=s=>({red:parseInt(s.slice(0,2),16)/255,green:parseInt(s.slice(2,4),16)/255,blue:parseInt(s.slice(4),16)/255});
const safeNum=s=>/^\d+(?:\.0+)?$/.test(s)?Number(s):null;
function solid(fill){
 const p=one(fill,'patternFill'),c=one(p,'fgColor')?.a;
 if(p?.a.patternType!=='solid'||!c||c.tint||!/^([a-f0-9]{6}|ff[a-f0-9]{6})$/i.test(c.rgb||''))return '';
 return c.rgb.slice(-6).toLowerCase();
}
function styleInfo(raw){
 const root=xml(raw),fonts=one(root,'fonts'),xfs=one(root,'cellXfs');
 const fontList=many(fonts,'font'),formats=many(xfs,'xf'),fills=many(one(root,'fills'),'fill').map(solid);
 requireOK(fontList.length&&formats.length&&fills.length&&fontList.length<60000&&formats.length<60000);
 return {fonts,xfs,fontList,formats,fills};
}
function makeStyle(raw,info,id){
 const xf=info.formats[id],font=info.fontList[Number(xf?.a.fontId||0)];
 requireOK(xf&&font);
 const cut=rawOf(raw,font);
 const next=change(cut,font.children.filter(n=>['b','color','strike'].includes(n.tag)).map(n=>[n.start-font.start,n.end-font.start,'']));
 const newFont=font.empty?'<font><b/><color rgb="FF000000"/></font>':
  next.replace(/^<font(?:\s[^>]*)?>/,m=>m+'<b/><color rgb="FF000000"/>');
 requireOK(newFont.includes('<b/>')&&!newFont.includes('<strike'));
 let fontId=info.fontList.findIndex(n=>rawOf(raw,n)===newFont);
 const changes=[];
 const add=(node,count,part)=>{
  requireOK(!node.empty);
  changes.push([node.start,node.openEnd,attr(raw.slice(node.start,node.openEnd),'count',count+1)],[node.close,node.close,part]);
 };
 if(fontId<0){fontId=info.fontList.length;add(info.fonts,fontId,newFont);}
 const newXf=attr(attr(raw.slice(xf.start,xf.openEnd),'fontId',fontId),'applyFont',1)+raw.slice(xf.openEnd,xf.end);
 let style=info.formats.findIndex(n=>rawOf(raw,n)===newXf);
 if(style<0){style=info.formats.length;add(info.xfs,style,newXf);}
 return {raw:change(raw,changes),style};
}
function styleOK(info,id){
 const xf=info.formats[id],font=info.fontList[Number(xf?.a.fontId||0)];
 const yes=n=>n&&!['false','0'].includes(n.a.val);
 return !!font&&yes(one(font,'b'))&&!yes(one(font,'strike'))&&one(font,'color')?.a.rgb?.toUpperCase()==='FF000000'&&xf.a.applyFont!=='0';
}
const relpath=(filename,target)=>{
 requireOK(typeof target==='string'&&!target.includes('\\')&&!target.includes(':'));
 const value=target.startsWith('/')?target.slice(1):path.normalize(path.join(path.dirname(filename),target));
 requireOK(!value.startsWith('../'));return value;
};
const related=part=>path.join(path.dirname(part),'_rels',path.basename(part)+'.rels');
const isOn=s=>s==='1'||s==='true';
export async function openWorkbook(bytes){
 const zip=await JSZip.loadAsync(bytes).catch(()=>fail('estructura'));
 const items=Object.values(zip.files);
 requireOK(items.length<2000&&items.every(x=>!x.unsafeOriginalName||x.unsafeOriginalName===x.name)&&
  !items.some(x=>/vbaProject|_xmlsignatures|encryptedPackage/i.test(x.name)));
 let size=0;
 for(const x of items){if(x.dir)continue;size+=x._data?.uncompressedSize;requireOK(size<40_000_000);}
 const get=async name=>{
  const part=zip.file(name);requireOK(part);
  const b=await part.async('nodebuffer');
  const s=b.toString('utf8');requireOK(Buffer.from(s).equals(b));return s;
 };
 const save=(file,contents)=>zip.file(file,contents,{createFolders:false,date:zip.file(file)?.date||new Date()});
 const wb=await get(workbook),w=xml(wb),rr=await get(rels),rt=xml(rr);
 const sheetGroup=one(w,'sheets'),relList=many(rt,'Relationship'),sheets=many(sheetGroup,'sheet');
 requireOK(!isOn(one(w,'workbookPr')?.a.date1904)&&!one(w,'workbookProtection')&&sheets.length);
 const sheetMap=new Map(),ids=new Set();
 for(const n of sheets){
  const title=fmt(n.a.name),rid=n.a['r:id'],id=Number(n.a.sheetId),r=relList.filter(q=>q.a.Id===rid);
  requireOK(!sheetMap.has(title)&&Number.isSafeInteger(id)&&id>0&&!ids.has(id)&&r.length===1);
  ids.add(id);
  if(r[0].a.Type!==sheetType||r[0].a.TargetMode==='External')continue;
  const file=relpath(workbook,r[0].a.Target);
  requireOK(/^xl\/worksheets\/[^/]+\.xml$/.test(file));
  sheetMap.set(title,{file,title,id,hidden:n.a.state&&n.a.state!=='visible'});
 }
 let styleRaw=await get(styles),info=styleInfo(styleRaw);
 const sst=zip.file('xl/sharedStrings.xml')?many(xml(await get('xl/sharedStrings.xml')),'si'):[];
 const tabs=new Map();
 async function load(title){
  if(tabs.has(title))return tabs.get(title);
  const meta=sheetMap.get(title);if(!meta)return null;
  requireOK(!meta.hidden);
  const raw=await get(meta.file),doc=xml(raw),rows=many(one(doc,'sheetData'),'row');
  requireOK(rows.length&&!one(doc,'sheetProtection')&&!one(doc,'protectedRanges'));
  const cells=new Map(),data=[],notes=new Set(),avoids=[];
  const merges=many(one(doc,'mergeCells'),'mergeCell').map(n=>n.a.ref);
  for(const h of many(one(doc,'hyperlinks'),'hyperlink'))avoids.push(h.a.ref);
  for(const h of many(doc,'conditionalFormatting'))avoids.push(...(h.a.sqref||'').split(/\s+/));
  const relsName=related(meta.file);
  if(zip.file(relsName)){
   for(const r of many(xml(await get(relsName)),'Relationship')){
    if(/\/(?:comments|threadedComment)$/i.test(r.a.Type)){
     const x=xml(await get(relpath(meta.file,r.a.Target)));
     for(const n of [...many(one(x,'commentList'),'comment'),...many(x,'ThreadedComment')])notes.add(n.a.ref);
    }
    if(/\/(?:table|pivotTable|queryTable)$/i.test(r.a.Type))fail('estructura');
   }
  }
  const hidden=many(one(doc,'cols'),'col').filter(c=>isOn(c.a.hidden));
  for(const row of rows)for(const c of many(row,'c')){
   const range=one(c,'f')?.a.ref;
   if(range)avoids.push(range);
  }
  const tab={...meta,raw,doc,rows,cells,properties:{title,sheetId:meta.id,gridProperties:{rowCount:113,columnCount:13}},data:[{rowData:data}]};
  for(const row of rows){
   const r=Number(row.a.r);
   for(const n of many(row,'c')){
    const [nr,c]=address(n.a.r);if(nr>113||c>13)continue;
    requireOK(nr===r&&!cells.has(n.a.r));
    const id=Number(n.a.s||0),xf=info.formats[id];requireOK(xf);
    const color=info.fills[Number(xf.a.fillId||0)]||'';
    const val=cellText(n,sst),formula=!!one(n,'f'),number=!n.a.t||n.a.t==='n';
    const hasContent=!!n.children.length;
    const blocked=isOn(row.a.hidden)||hidden.some(k=>c>=+k.a.min&&c<=+k.a.max)||notes.has(n.a.r)||
     avoids.some(x=>intersects(x,r,c))||(c>1&&merges.some(x=>intersects(x,r,c)))||Object.keys(n.a).some(k=>!['s','r','t'].includes(k));
    const plain=!formula&&['inlineStr','s','str'].includes(n.a.t)&&!!val;
    const cell={formattedValue:val};
    if(c===1&&number&&safeNum(val)!==null)cell.effectiveValue={numberValue:safeNum(val)};
    if(plain)cell.userEnteredValue={stringValue:val};
    else if(hasContent)cell.userEnteredValue={other:true};
    if(blocked)cell.note='protegida';
    if(color&&!blocked)cell.effectiveFormat={backgroundColor:colRGB(color)};
    const a=data[r-1]??={values:[]};a.values[c-1]=cell;
    cells.set(n.a.r,{n,id,color,blocked,val,plain,formula,hasContent,styleOK:styleOK(info,id)});
   }
  }
  tabs.set(title,tab);return tab;
 }
 async function slots(date){
  const {title,weekday}=calendar(date);
  if(weekday==='DOMINGO')return [];
  const tab=await load(title);
  if(!tab)return [];
  const base=locateDay(tab,date);if(!base)return [];
  const dayCell=tab.cells.get('A'+base),dateCell=tab.cells.get('A'+(base+1));
  if(!dayCell||!dateCell||dayCell.blocked||dateCell.blocked)return [];
  const cell=(r,c)=>tab.cells.get(at(r,c));
  return grid(tab,date).map(s=>{
   const c=cell(s.row,s.col),header=cell(base-1,s.col),hour=+s.time.slice(0,2);
   const clock=h=>((h%12)||12)+':00';
   const label=(header?.val||cell(5,s.col)?.val||'').replace(/\s/g,'');
   const valid=!header?.formula&&!header?.blocked&&label===clock(hour)+'-'+clock(hour+1);
   const allowed=valid&&!!c&&!c.blocked&&c.color===COLORS[s.person]&&c.id>=0;
   return {...s,allowed,blank:allowed&&s.blank&&!c.hasContent,plain:!!c?.plain&&!c?.blocked,
    style:c?.id,styled:c?.styleOK,manual:!!c?.plain&&valid&&!!c.val.trim()&&c.val.length<=140,
    fileId:ORIGINAL,cell:at(s.row,s.col),title};
  });
 }
 async function edit(slot,name){
  const tab=await load(slot.title),c=tab.cells.get(slot.cell);
  requireOK(c&&!c.blocked&&slot.allowed&&slot.sheetId===tab.id&&slot.fileId===ORIGINAL);
  let style=c.id;
  if(name!==null){
   requireOK(typeof name==='string'&&name.trim()&&name.length<=80&&!/[\u0000-\u001f\uFFFE\uFFFF]/.test(name),'invalida');
   const styled=makeStyle(styleRaw,info,style);style=styled.style;
   if(styled.raw!==styleRaw){styleRaw=styled.raw;info=styleInfo(styleRaw);save(styles,styleRaw);}
   requireOK(styleOK(info,style)&&info.fills[Number(info.formats[style].a.fillId||0)]===c.color);
  }
  save(tab.file,change(tab.raw,[replaceNode(c.n,writeCell(c.n,style,name))]));
  tabs.delete(tab.title);
 }
 async function serialize(){
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:5},platform:'DOS'});
 }
 return {slots,edit,serialize,load,months:[...sheetMap.keys()],meta:{zip,get,save,wb,w,rr,rt,sheetGroup,relList,sheets,sheetMap,info,sst}};
}
