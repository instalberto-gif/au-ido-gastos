import {myMapsLinks} from './my-maps.mjs';
import {preparePrivateImport} from './travel-people.mjs';
export const TRAVEL_BACKUP='au-ido-viajes-backup-v1';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function oneDriveFolderUrl(value){
 const s=String(value??'').trim();if(!s)return '';
 if(s.length>2000)throw Error('El enlace de OneDrive es demasiado largo.');
 let u;try{u=new URL(s)}catch{throw Error('Pega un enlace web válido de la carpeta de OneDrive.')}
 const h=u.hostname.toLowerCase(),allowed=h==='1drv.ms'||h==='onedrive.live.com'||h==='onedrive.com'||h.endsWith('.onedrive.com')||h==='sharepoint.com'||h.endsWith('.sharepoint.com');
 if(u.protocol!=='https:'||!allowed||u.username||u.password||u.port)throw Error('Utiliza un enlace HTTPS de OneDrive o SharePoint, sin credenciales.');
 return s;
}
export function validateTravelData(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||typeof data.nombre!=='string'||!data.nombre.trim()||data.nombre.length>160)throw Error('Cada viaje debe tener un nombre de hasta 160 caracteres.');
 if(new TextEncoder().encode(JSON.stringify(data)).length>2_000_000)throw Error('El viaje supera el límite de 2 MB. Reduce el tamaño de los recorridos o de la portada.');
 const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 if(['inicio','fin'].some(k=>data[k]&&!validDate(data[k]))||data.inicio&&data.fin&&data.fin<data.inicio)throw Error('Revisa las fechas del viaje.');
 if(data.rutas!==undefined&&(!Array.isArray(data.rutas)||data.rutas.length>1000||data.rutas.some(r=>!r||typeof r.nombre!=='string'||!Array.isArray(r.coords)||r.coords.some(p=>!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>90||Math.abs(p[1])>180))))throw Error('La copia contiene rutas no válidas.');
 if(Array.isArray(data.rutas)&&data.rutas.some(r=>r.routeStops!==undefined&&(!Array.isArray(r.routeStops)||r.routeStops.length<2||r.routeStops.length>50||r.routeStops.some(p=>!p||!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lon)||Math.abs(p.lon)>180||typeof p.label!=='string'||p.label.length>150||p.pointId!==null&&p.pointId!==undefined&&!uuid(p.pointId)))))throw Error('La lista de puntos del tramo no es válida.');
 if(data.waypoints!==undefined&&(!Array.isArray(data.waypoints)||data.waypoints.length>3000||data.waypoints.some(p=>!p||typeof p.nombre!=='string'||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)))throw Error('La copia contiene puntos no válidos.');
 for(const key of ['kmSalida','kmLlegada']){
  const reading=data[key];
  if(reading!=null&&(!Number.isSafeInteger(reading)||reading<0))throw Error('La lectura del cuentakilómetros debe ser un número entero positivo o cero.');
 }
 if(data.kmSalida!=null&&data.kmLlegada!=null&&data.kmLlegada<data.kmSalida)throw Error('Los kilómetros de llegada deben ser iguales o superiores a los de salida.');
 if(data.presupuestoCentimos!==undefined&&data.presupuestoCentimos!==null&&(!Number.isSafeInteger(data.presupuestoCentimos)||data.presupuestoCentimos<0||data.presupuestoCentimos>999999999))throw Error('Presupuesto no válido.');

 if(data.restaurantes!==undefined){
  const text=(x,max)=>typeof x==='string'&&x.length<=max,optionalInt=(x,min,max)=>x===null||x===undefined||(Number.isSafeInteger(x)&&x>=min&&x<=max),picture=x=>x===''||x===undefined||typeof x==='string'&&x.length<=90000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(x);
  if(!Array.isArray(data.restaurantes)||data.restaurantes.length>100||data.restaurantes.some(v=>!v||!uuid(v.id)||!uuid(v.restauranteId)||!text(v.nombre,120)||!v.nombre.trim()||!text(v.localidad||'',120)||!text(v.direccion||'',250)||!text(v.telefono||'',40)||!text(v.web||'',500)||!['Pendiente','Visitado','Descartado'].includes(v.estado)||!!v.fecha&&!validDate(v.fecha)||!optionalInt(v.valoracion,1,5)||!optionalInt(v.totalCentimos,0,99999999)||!optionalInt(v.comensales,1,100)||!text(v.nota||'',1000)||!picture(v.foto)||!Array.isArray(v.platos)||v.platos.length>50||v.platos.some(p=>!p||!text(p.nombre,120)||!p.nombre.trim()||!optionalInt(p.valoracion,1,5)||!optionalInt(p.precioCentimos,0,99999999)||!text(p.nota||'',300)||!picture(p.foto))||!!v.gastoId&&!uuid(v.gastoId)||!!v.gastoCuentaId&&!uuid(v.gastoCuentaId)))throw Error('La información de restaurantes o platos no es válida.');
 }

 if(Array.isArray(data.rutas)&&data.rutas.some(route=>route.fecha!==undefined&&!validDate(route.fecha)))throw Error('La fecha de un tramo no es válida.');
 if(data.actividades!==undefined&&(!Array.isArray(data.actividades)||data.actividades.some(item=>!item||!uuid(item.id)||!validDate(item.fecha)||typeof item.titulo!=='string'||!item.titulo.trim()||item.titulo.length>150)))throw Error('El itinerario contiene actividades no válidas.');
 if(data.diario!==undefined){
  const str=(v,n)=>typeof v==='string'&&v.length<=n,link=v=>{if(!str(v,2000))return false;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}};
  if(!Array.isArray(data.diario)||data.diario.length>366||data.diario.some(e=>!e||!uuid(e.id)||!validDate(e.fecha)||!str(e.titulo,120)||!str(e.lugar,120)||!str(e.experiencias,5000)||!str(e.momentos,3000)||!str(e.ideas,3000)||!Array.isArray(e.enlaces)||e.enlaces.length>20||e.enlaces.some(v=>!link(v))||!str(e.creado,40)||!str(e.actualizado,40)))throw Error('El diario contiene datos o enlaces no válidos.');
 }
 if(data.participantes!==undefined&&!(typeof data.participantes==='string'||Array.isArray(data.participantes)&&data.participantes.length<=100&&data.participantes.every(p=>typeof p==='string'&&p.length<=100)))throw Error('Participantes no válidos.');
 for(const field of ['excludedExpenseAccounts','includedExpenseCopies'])if(data[field]!==undefined&&(!Array.isArray(data[field])||data[field].length>1000||data[field].some(id=>!uuid(id))))throw Error('La selección de cuentas de gastos no es válida.');
 if(data.participantUsers!==undefined&&(!Array.isArray(data.participantUsers)||data.participantUsers.length>100||data.participantUsers.some(p=>!p||!uuid(p.id)||typeof p.email!=='string'||typeof p.name!=='string'||p.name.length>100)))throw Error('Usuarios participantes no válidos.');
 if(data.oneDriveFolderUrl!==undefined){if(typeof data.oneDriveFolderUrl!=='string')throw Error('El enlace de la carpeta no es válido.');oneDriveFolderUrl(data.oneDriveFolderUrl)}
 if(data.myMapsUrl)myMapsLinks(data.myMapsUrl);if(data.mapProvider!==undefined&&!['gpx','mymaps'].includes(data.mapProvider))throw Error('Tipo de mapa no válido.');if(data.mapProvider==='mymaps'&&!data.myMapsUrl)throw Error('Falta el enlace de Google My Maps.');
 return data;
}
export function makeTravelBackup(rows,ownerId){return {format:TRAVEL_BACKUP,exportedAt:new Date().toISOString(),records:rows.filter(r=>r.owner_id===ownerId).map(r=>({sourceId:r.id,data:validateTravelData(r.data)}))}}
export function validateTravelBackup(value){if(value?.format!==TRAVEL_BACKUP||!Array.isArray(value.records)||value.records.length>1000||value.records.some(r=>!r||!uuid(r.sourceId))||new Set(value.records.map(r=>r.sourceId)).size!==value.records.length)throw Error('La copia de Viajes no tiene un formato válido.');for(const r of value.records)validateTravelData(r.data);return value}
// Nunca se recuperan propietarios ni permisos desde un archivo: las copias son privadas.
export function travelRestoreRows(backup,current,ownerId,newId){validateTravelBackup(backup);const owned=current.filter(r=>r.owner_id===ownerId),existing=new Set(owned.flatMap(r=>[r.id,r.data.backupSourceId].filter(Boolean)));return backup.records.filter(r=>!existing.has(r.sourceId)).map(r=>({id:newId(),owner_id:ownerId,data:{...preparePrivateImport(r.data),backupSourceId:r.sourceId}}))}
