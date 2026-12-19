// Cliente leve para Supabase Auth e PostgREST. Não utiliza service_role.
import {supabaseConfig} from './supabase-config.js';
import {normalizePhone,normalizeStatus} from './repository.js';

const CONFIG_KEY='cm.crm.supabase.config.v1';
function validateConfig(c){
 const url=String(c?.url||'').trim().replace(/\/$/,'');
 const key=String(c?.publishableKey||'').trim();
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url))throw Error('Informe a URL HTTPS do projeto Supabase (…supabase.co).');
 let isPublic=key.startsWith('sb_publishable_') && key.length>25;
 if(!isPublic){
   try{const parts=key.split('.');if(parts.length===3){
     const payload=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
     isPublic=payload.role==='anon';
   }}catch{}
 }
 if(!isPublic)throw Error('Use somente a chave publishable ou anon. Chaves secretas/service_role não são aceitas.');
 return {url,publishableKey:key}
}
export function readConfig(){
 if(supabaseConfig.url&&supabaseConfig.publishableKey)return {...validateConfig(supabaseConfig),fixed:true};
 const raw=localStorage.getItem(CONFIG_KEY);
 if(!raw)return null;
 return {...validateConfig(JSON.parse(raw)),fixed:false};
}
export function saveConfig(c){const v=validateConfig(c);localStorage.setItem(CONFIG_KEY,JSON.stringify(v));return v}
export function removeConfig(){localStorage.removeItem(CONFIG_KEY)}
export class SessionExpired extends Error{constructor(message='Sua sessão expirou. Entre novamente.'){super(message);this.name='SessionExpired'}}
export class SupabaseSession{
 constructor(config){this.config=validateConfig(config);this.storageKey='cm.crm.session.'+new URL(this.config.url).hostname;this.session=null;this.member=null;this.team=[];this.refreshing=null}
 async request(path,{method='GET',body,token,headers={}}={}){
   const h={apikey:this.config.publishableKey,Accept:'application/json',...headers};
   if(token)h.Authorization='Bearer '+token;
   if(body!==undefined)h['Content-Type']='application/json';
   let res;
   try{res=await fetch(this.config.url+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error'})}catch{throw Error('Não foi possível comunicar com o Supabase. Verifique a conexão e a URL do projeto.')}
   let data=null;const raw=await res.text();if(raw)try{data=JSON.parse(raw)}catch{data=null}
   if(!res.ok){if(res.status===401&&token)throw new SessionExpired();
     if(data?.code==='23505')throw Error('Este telefone já foi cadastrado na loja.');
     if(res.status===403||data?.code==='42501')throw Error('Você não tem permissão para esta operação.');
     if(data?.code==='PGRST205'||data?.code==='42P01')throw Error('O banco CRM ainda não foi configurado. Execute o esquema SQL.');
     if(data?.error_code==='invalid_credentials'||data?.error==='invalid_grant'&&path.includes('password'))throw Error('E-mail ou senha incorretos.');
     throw Error(String(data?.msg||data?.message||data?.error_description||'Falha na comunicação com o Supabase.').slice(0,220));
   }
   return data;
 }
 store(s){if(!s?.access_token||!s?.refresh_token||!s?.user?.id)throw Error('Sessão inválida retornada pelo Supabase.');this.session={access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at||Math.floor(Date.now()/1000)+Number(s.expires_in||3600),user:s.user};sessionStorage.setItem(this.storageKey,JSON.stringify(this.session))}
 clear(){this.session=null;this.member=null;this.team=[];sessionStorage.removeItem(this.storageKey)}
 async signIn(email,password){const s=await this.request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});this.store(s);try{await this.loadMembership()}catch(e){this.clear();throw e}return this.member}
 async restore(){const raw=sessionStorage.getItem(this.storageKey);if(!raw)return null;try{this.session=JSON.parse(raw);await this.token();await this.loadMembership();return this.member}catch(e){if(e instanceof SessionExpired){this.clear();return null}throw e}}
 async token(force=false){if(!this.session)throw new SessionExpired();if(!force&&Number(this.session.expires_at)>Math.floor(Date.now()/1000)+60)return this.session.access_token;
  if(!this.refreshing)this.refreshing=(async()=>{try{const s=await this.request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:this.session.refresh_token}});this.store(s);return this.session.access_token}catch(e){if(/refresh token|invalid grant/i.test(e.message)){this.clear();throw new SessionExpired()}throw e}finally{this.refreshing=null}})();
  return this.refreshing;
 }
 async api(path,options={}){let token=await this.token();try{return await this.request('/rest/v1/'+path,{...options,token})}catch(e){if(!(e instanceof SessionExpired))throw e;token=await this.token(true);return this.request('/rest/v1/'+path,{...options,token})}}
 async loadMembership(){
   const u=this.session.user.id;
   const rows=await this.api('crm_members?select=organization_id,user_id,display_name,role,active&user_id=eq.'+encodeURIComponent(u)+'&active=eq.true');
   if(!rows?.length)throw Error('Conta sem acesso à Casa Milano. Solicite seu vínculo ao administrador.');
   if(rows.length!==1)throw Error('Esta conta pertence a mais de uma organização; selecione um projeto exclusivo do CRM.');
   this.member=rows[0];this.team=await this.api('crm_members?select=user_id,display_name,active,role&organization_id=eq.'+encodeURIComponent(this.member.organization_id)+'&order=display_name.asc');
   return this.member;
 }
 async signOut(){try{if(this.session)await this.request('/auth/v1/logout?scope=local',{method:'POST',token:this.session.access_token})}finally{this.clear()}}
}
export class SupabaseClientRepository{
 constructor(session){this.auth=session;this.remote=true}
 get org(){return this.auth.member.organization_id}
 get user(){return this.auth.member.user_id}
 get admin(){return this.auth.member.role==='admin'}
 toClient(r){return {id:r.id,name:r.name,phone:r.phone,interest:r.interest||'',orderNumber:r.order_number||'',status:normalizeStatus(r.status),important:r.important===true,attentionNote:r.attention_note||'',sellerId:r.seller_id||'',responsibleName:r.responsible_name||'',seller:this.auth.team.find(s=>s.user_id===r.seller_id)?.display_name||r.responsible_name||'',followupDate:r.followup_date||'',followupTime:r.followup_time?.slice(0,5)||'',reason:r.reason||'',notes:r.notes||'',createdAt:r.created_at,updatedAt:r.updated_at,lastContactAt:r.last_contact_at,demo:false}}
 async list(){
  const result=[];for(let offset=0;;offset+=500){const batch=await this.auth.api('crm_clients?select=*&organization_id=eq.'+encodeURIComponent(this.org)+'&order=updated_at.desc,id.asc&limit=500&offset='+offset);result.push(...batch.map(r=>this.toClient(r)));if(batch.length<500)break}return result
 }
 payload(c){return {name:c.name,phone:normalizePhone(c.phone),interest:c.interest||null,order_number:c.orderNumber||null,status:normalizeStatus(c.status),important:c.important===true,attention_note:c.attentionNote||null,seller_id:this.admin?(c.sellerId||null):this.user,responsible_name:this.admin&&!c.sellerId?(c.responsibleName||null):null,followup_date:c.followupDate||null,followup_time:c.followupTime||null,reason:c.reason||null,notes:c.notes||null,last_contact_at:c.lastContactAt||null}}
 async upsert(c){
  const existing=await this.auth.api('crm_clients?select=id&organization_id=eq.'+encodeURIComponent(this.org)+'&id=eq.'+encodeURIComponent(c.id));
  const p=this.payload(c);
  const response=existing.length?await this.auth.api('crm_clients?id=eq.'+encodeURIComponent(c.id)+'&organization_id=eq.'+encodeURIComponent(this.org),{method:'PATCH',body:p,headers:{Prefer:'return=representation'}}):await this.auth.api('crm_clients',{method:'POST',body:{...p,id:c.id,organization_id:this.org},headers:{Prefer:'return=representation'}});
  if(!response?.length)throw Error('Registro não alterado. Verifique sua permissão.');
  return this.toClient(response[0])
 }
 async remove(id){const result=await this.auth.api('crm_clients?id=eq.'+encodeURIComponent(id)+'&organization_id=eq.'+encodeURIComponent(this.org),{method:'DELETE',headers:{Prefer:'return=representation'}});if(!result?.length)throw Error('Não foi possível excluir o cliente.')}
 // Importação é somente aditiva; nunca substituir/deletar a base compartilhada.
 async importRows(rows){if(!this.admin)throw Error('Somente administradores podem importar backups.');let n=0;for(const r of rows){const p=this.payload(r);const result=await this.auth.api('crm_clients?on_conflict=organization_id,phone',{method:'POST',body:{...p,id:crypto.randomUUID(),organization_id:this.org},headers:{Prefer:'resolution=ignore-duplicates,return=representation'}});n+=result?.length||0}return n}
}
