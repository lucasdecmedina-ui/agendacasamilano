// A interface usa somente este contrato assíncrono: list, upsert, remove, replace.
// A implementação é escolhida na inicialização, sem misturar dados locais e remotos.
export const statuses={new:'Aguardando cliente',pending:'Pagamento pendente',completed:'Pedido pago',followup:'Não convertido / Follow-up'};
// Os cadastros da etapa antiga continuam válidos e aparecem em Aguardando cliente.
export const normalizeStatus=s=>s==='negotiating'?'new':s;
export const normalizeClient=c=>({...c,status:normalizeStatus(c.status),important:c.important===true,attentionNote:String(c.attentionNote||'')});
export const isOrder=s=>s==='pending'||s==='completed';
export const paymentStatus=paid=>paid?'completed':'pending';
// Responsáveis comerciais podem existir sem conta de autenticação.
export const standaloneSalespeople=['Priscila'];
export function salesOptions(team){const members=(team||[]).filter(m=>m.active).map(m=>[m.user_id,m.display_name]);return [...members,...standaloneSalespeople.filter(n=>!members.some(([,label])=>label.toLocaleLowerCase('pt-BR')===n.toLocaleLowerCase('pt-BR'))).map(n=>['name:'+n,n])];}
export function salesAssignment(key,team){const opt=salesOptions(team).find(([id])=>id===key);if(!opt)return {sellerId:'',responsibleName:''};return key.startsWith('name:')?{sellerId:'',responsibleName:opt[1]}:{sellerId:key,responsibleName:''};}
export function salesKey(c,team){if(c?.sellerId)return c.sellerId;if(!c?.responsibleName)return '';return salesOptions(team).find(([,name])=>name.toLocaleLowerCase('pt-BR')===c.responsibleName.toLocaleLowerCase('pt-BR'))?.[0]||'name:'+c.responsibleName;}
export const STORAGE_KEY='casamilano.crm.clients.v1';
export const digits=v=>String(v??'').replace(/\D/g,'');
export function normalizePhone(v){let p=digits(v);if(p.length===10||p.length===11)p='55'+p;return p}
export function validPhone(v){const p=normalizePhone(v);return /^(55[1-9]\d{9,10})$/.test(p)}
export function localDate(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export function shiftDate(n){const d=new Date();d.setDate(d.getDate()+n);return localDate(d)}
export function demoClients(){
 const examples=[
 ['Mariana Lopes','Sofá retrátil 3 lugares','negotiating','Lucas',0,'10:30','Confirmar visita à loja',''],
 ['Ricardo Almeida','Mesa de jantar 6 lugares','pending','Priscila',0,'14:00','Aguardando pagamento via Pix','CM-2184'],
 ['Beatriz Costa','Guarda-roupa 6 portas','new','Jéssica',0,'','Enviar opções e medidas',''],
 ['Fábio Ribeiro','Poltrona decorativa','followup','Lucas',-1,'16:00','Retomar orçamento enviado',''],
 ['Camila Martins','Cama queen box','negotiating','Jéssica',1,'11:00','Cliente pediu retorno amanhã',''],
 ['Juliana Santos','Rack e painel','new','Priscila',3,'','Apresentar modelos disponíveis',''],
 ['André Oliveira','Sofá em tecido linho','completed','Lucas',null,'','','CM-2179'],
 ['Patrícia Lima','Mesa de centro','completed','Jéssica',null,'','','CM-2175'],
 ];
 return examples.map((e,i)=>({id:'demo-'+i,name:e[0],phone:'',interest:e[1],status:normalizeStatus(e[2]),important:i===0||i===3,attentionNote:i===0?'Confirmar disponibilidade antes da visita.':'',seller:e[3],followupDate:e[4]===null?'':shiftDate(e[4]),followupTime:e[5],reason:e[6],orderNumber:e[7],notes:'Registro fictício para demonstração.',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),lastContactAt:null,demo:true}))
}
export class LocalClientRepository{
 async list(){const raw=localStorage.getItem(STORAGE_KEY);if(raw===null){const data=demoClients();await this.replace(data);return data}const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw new Error('Dados locais inválidos');return parsed.map(normalizeClient)}
 async replace(data){localStorage.setItem(STORAGE_KEY,JSON.stringify(data));return data}
 async upsert(client){const rows=await this.list();const duplicate=rows.find(c=>c.id!==client.id&&client.phone&&normalizePhone(c.phone)===normalizePhone(client.phone));if(duplicate)throw new Error('Esse telefone já está cadastrado para '+duplicate.name+'.');const i=rows.findIndex(c=>c.id===client.id);const saved={...normalizeClient(client),updatedAt:new Date().toISOString()};if(i<0)rows.unshift(saved);else rows[i]=saved;await this.replace(rows);return saved}
 async remove(id){return this.replace((await this.list()).filter(c=>c.id!==id))}
}
export let repository=new LocalClientRepository();
export function setRepository(next){repository=next}
