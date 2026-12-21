const base=process.env.SUPABASE_URL;
const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
export async function req(path,method='GET',body,prefer='return=representation'){
 const r=await fetch(`${base}/rest/v1/${path}`,{method,headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`}), 'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!r.ok) throw Error(`Supabase HTTP ${r.status}`);
 const t=await r.text();return t?JSON.parse(t):null;
}
export const one=async(table,filter)=>(await req(`${table}?${filter}&limit=1`))[0];
