import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStatus,normalizeClient,isOrder,paymentStatus,LocalClientRepository,salesOptions,salesAssignment,salesKey} from '../dist/repository.js';
import {supabaseConfig} from '../dist/supabase-config.js';
import {SupabaseSession,SupabaseClientRepository,saveConfig,removeConfig,readConfig} from '../dist/supabase.js';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
globalThis.localStorage=memory();globalThis.sessionStorage=memory();
const config={url:'https://exemplo.supabase.co',publishableKey:'sb_publishable_fake_for_test_only'};
const admin={user_id:'admin-id',organization_id:'org-id',display_name:'Admin',role:'admin',active:true};
const seller={user_id:'seller-id',display_name:'Vendedor',role:'seller',active:true};
const fixture={id:'client-id',organization_id:'org-id',name:'Cliente fictício',phone:'5513900000000',status:'negotiating',seller_id:'seller-id',interest:'Sofá',followup_date:'2026-12-20',followup_time:'14:00:00',notes:'Teste'};
function response(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}})}
test('valida chave pública e rejeita configuração secreta',()=>{
 assert.throws(()=>saveConfig({...config,publishableKey:'sb_secret_abcdefg'}),/somente a chave/);
 assert.throws(()=>saveConfig({...config,url:'https://outro.example'}),/HTTPS/);
 saveConfig(config);if(supabaseConfig.url){assert.equal(readConfig().url,supabaseConfig.url);assert.equal(readConfig().fixed,true);removeConfig();assert.equal(readConfig().url,supabaseConfig.url)}else{assert.equal(readConfig().url,config.url);removeConfig();assert.equal(readConfig(),null)}
});
test('login, vínculo, leitura, cadastro e logout com API simulada',async()=>{
 const calls=[];globalThis.fetch=async(url,opts)=>{
 calls.push({url,opts});assert.equal(opts.headers.apikey,config.publishableKey);assert.equal(opts.credentials,'omit');
 if(url.includes('/token?grant_type=password'))return response({access_token:'access-test',refresh_token:'refresh-test',expires_in:3600,user:{id:'admin-id'}});
 if(url.includes('/crm_members?')&&url.includes('user_id=eq.'))return response([admin]);
 if(url.includes('/crm_members?'))return response([admin,seller]);
 if(url.includes('/logout?'))return response({});
 if(url.includes('select=id&'))return response([]);
 if(opts.method==='POST'&&url.includes('/crm_clients')){const p=JSON.parse(opts.body);assert.equal(p.organization_id,'org-id');assert.equal(p.seller_id,'seller-id');assert.equal(p.followup_time,'14:00');return response([{...fixture,...p}],201)}
 if(url.includes('/crm_clients?'))return response([fixture]);
 throw Error('Unexpected API route');
 };
 const a=new SupabaseSession(config);await a.signIn('admin@example.invalid','not-a-real-password');
 assert.equal(a.member.role,'admin');const repo=new SupabaseClientRepository(a);const [c]=await repo.list();assert.equal(c.seller,'Vendedor');assert.equal(c.followupTime,'14:00');assert.equal((await repo.upsert(c)).id,c.id);assert.ok(calls.filter(x=>x.url.includes('/rest/v1/')).every(x=>x.opts.headers.Authorization==='Bearer access-test'));
 await a.signOut();assert.equal(a.session,null)
});
test('vendedor não pode importar backups nem escolher outro responsável',async()=>{
 const a={member:{...seller,organization_id:'org-id'},team:[seller]};const repo=new SupabaseClientRepository(a);
 assert.equal(repo.payload({name:'Teste',phone:'13900000000',status:'new',sellerId:'admin-id'}).seller_id,'seller-id');
 await assert.rejects(()=>repo.importRows([]),/Somente administradores/)
});
test('conta autenticada sem vínculo não entra no CRM',async()=>{
 globalThis.fetch=async(url)=>url.includes('/token?')?response({access_token:'a',refresh_token:'r',expires_in:3600,user:{id:'nobody'}}):response([]);
 const a=new SupabaseSession(config);await assert.rejects(()=>a.signIn('nobody@example.invalid','fake'),/sem acesso/);assert.equal(a.session,null)
});


test('etapas antigas são preservadas como aguardando cliente; pagamento muda a sublista',()=>{
 assert.equal(normalizeStatus('negotiating'),'new');assert.equal(normalizeStatus('new'),'new');assert.equal(normalizeStatus('followup'),'followup');
 assert.equal(paymentStatus(false),'pending');assert.equal(paymentStatus(true),'completed');assert.equal(isOrder('pending'),true);assert.equal(isOrder('completed'),true);assert.equal(isOrder('followup'),false);
 assert.equal(normalizeClient({status:'negotiating'}).important,false);
});
test('marcação de importante e motivo são compartilhados, sem afetar etapa ou permissão',async()=>{
 const a={member:admin,team:[seller]};const repo=new SupabaseClientRepository(a);
 const c=repo.toClient({...fixture,important:true,attention_note:'Atenção especial'});
 assert.equal(c.status,'new');assert.equal(c.important,true);assert.equal(c.attentionNote,'Atenção especial');
 const p=repo.payload({...c,status:paymentStatus(true),orderNumber:'42'});
 assert.equal(p.status,'completed');assert.equal(p.important,true);assert.equal(p.attention_note,'Atenção especial');assert.equal(p.order_number,'42');
 assert.equal(repo.payload({...c,important:false}).important,false);
 const local=new LocalClientRepository();await local.replace([{...c,status:'negotiating'}]);let [saved]=await local.list();assert.equal(saved.status,'new');assert.equal(saved.important,true);
 await local.upsert({...saved,status:'followup',important:false});[saved]=await local.list();assert.equal(saved.status,'followup');assert.equal(saved.important,false);assert.equal(saved.attentionNote,'Atenção especial');
});


test('Priscila pode ser responsável com um único login, mantendo o vínculo existente de Lucas',()=>{
 const team=[{...admin,display_name:'Lucas Medina'}];
 const opts=salesOptions(team);assert.deepEqual(opts,[['admin-id','Lucas Medina'],['name:Priscila','Priscila']]);
 const assignment=salesAssignment('name:Priscila',team);assert.equal(assignment.sellerId,'');assert.equal(assignment.responsibleName,'Priscila');assert.equal(salesKey(assignment,team),'name:Priscila');
 const repo=new SupabaseClientRepository({member:admin,team});const payload=repo.payload({...fixture,...assignment,phone:fixture.phone});assert.equal(payload.seller_id,null);assert.equal(payload.responsible_name,'Priscila');
 const c=repo.toClient({...fixture,...payload,seller_id:null});assert.equal(c.seller,'Priscila');assert.equal(c.responsibleName,'Priscila');assert.equal(salesKey(c,team),'name:Priscila');
 assert.deepEqual(salesAssignment('admin-id',team),{sellerId:'admin-id',responsibleName:''});
 const sellerRepo=new SupabaseClientRepository({member:{...seller,organization_id:'org-id'},team:[seller]});assert.equal(sellerRepo.payload({...fixture,...assignment}).responsible_name,null);
});
