import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {BufferJSON,initAuthCreds,proto} from '@whiskeysockets/baileys';
import {req,one} from './db.js';
export async function auth(){
 const key=Buffer.from(process.env.WA_SESSION_KEY||'','hex');if(key.length!==32)throw Error('WA_SESSION_KEY debe tener 64 caracteres hexadecimales');
 const row=await one('jalo_wa_session','id=eq.main');let data={creds:initAuthCreds(),keys:{}};
 if(row){const [iv,tag,ct]=row.ciphertext.split('.').map(x=>Buffer.from(x,'base64'));const d=createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);data=JSON.parse(Buffer.concat([d.update(ct),d.final()]).toString(),BufferJSON.reviver);}
 let chain=Promise.resolve();
 function save(){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv),ct=Buffer.concat([c.update(JSON.stringify(data,BufferJSON.replacer)),c.final()]);const ciphertext=[iv,c.getAuthTag(),ct].map(x=>x.toString('base64')).join('.');chain=chain.catch(()=>{}).then(()=>req('jalo_wa_session?on_conflict=id','POST',{id:'main',ciphertext},'resolution=merge-duplicates,return=minimal'));return chain;}
 return {state:{creds:data.creds,keys:{get:async(type,ids)=>Object.fromEntries(ids.filter(id=>data.keys[type]?.[id]!=null).map(id=>[id,type==='app-state-sync-key'?proto.Message.AppStateSyncKeyData.fromObject(data.keys[type][id]):data.keys[type][id]])),set:async(values)=>{for(const [type,items] of Object.entries(values)){data.keys[type]??={};for(const [id,value] of Object.entries(items)){if(value==null)delete data.keys[type][id];else data.keys[type][id]=value;}}await save();}}},save};
}
