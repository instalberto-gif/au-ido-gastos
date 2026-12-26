import {mountAreas} from './areas.mjs?v=20261225-mapa-unificado';
import {mountPlaces} from './lugares.mjs?v=20261225-paradas-mis-lugares';
import {mountDiary} from './diario.mjs?v=20261210-tramos1';
import {mountRestaurants} from './restaurantes.mjs?v=20261201-1';
import {myMapsLinks,myMapsId} from '../lib/my-maps.mjs';
import * as auth from '../store.js';
import {registeredPeople,selectedParticipantIds,legacyParticipantNames,preparePrivateImport} from '../lib/travel-people.mjs';
import {downloadJson} from '../lib/backup.mjs';
import {makeTravelBackup,validateTravelBackup,travelRestoreRows,validateTravelData,oneDriveFolderUrl} from '../lib/travel-backup.mjs?v=20261225-itinerario';
import {validTravelId} from '../lib/travel-links.mjs';
import {duration,plannedPeriods,availability,parseBudget,safeCover,costSummary} from '../lib/travel-hub.mjs';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro=c=>new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'}).format(c/100),displayDate=s=>s?new Date(s+'T12:00:00Z').toLocaleDateString('es-ES',{timeZone:'UTC'}):'Sin fecha';
const tabs=['resumen','mapa','itinerario','restaurantes','gastos','vacaciones','diario','notas'];
let searchInitialLoad=true;let rows=[],account=null,active=null,chosenId='',currentTab='resumen',detailRequest=0,calendarCache=null,extra={expenses:null,calendar:null},draftCover='',draftSource=null,imageBusy=false,imageEpoch=0;
let people=[],chosenPeople=new Set(),draftLegacy=[],peopleReady=false,peopleEpoch=0,peopleTouched=false;
let pendingMap=null;const mapParams=new URLSearchParams(location.search);if(myMapsId(mapParams.get('mymaps'))&&/^\d{4}-\d{2}$/.test(mapParams.get('suggested')||''))pendingMap={id:mapParams.get('mymaps'),prefix:mapParams.get('suggested')};
const userId=()=>account?.id||'',getSelected=()=>rows.find(r=>r.id===chosenId),owns=r=>!!r&&r.owner_id===userId();
const api=(endpoint,opts={})=>auth.api('/rest/v1/'+endpoint,{...opts,headers:{Prefer:'return=representation',...opts.headers}});
function msg(s){$('message').textContent=s;$('message').hidden=!s}
async function allRows(endpoint){let all=[];for(let offset=0;;offset+=500){const batch=await api(endpoint+'&limit=500&offset='+offset);all.push(...batch);if(batch.length<500)return all}}
function participants(data){return(Array.isArray(data.participantes)?data.participantes:String(data.participantes||'').split(',')).map(s=>String(s).trim()).filter(Boolean)}
function cover(data){return safeCover(data.portada)||'./portada.svg'}
function travelSortKey(data){const date=String(data.inicio||'');if(/^\d{4}-\d{2}-\d{2}$/.test(date))return date;const year=String(data.anio||'');return /^\d{4}$/.test(year)?year+'-00-00':''}
function compareTravels(a,b){const byDate=travelSortKey(b.data).localeCompare(travelSortKey(a.data));return byDate||String(b.data.nombre||'').localeCompare(String(a.data.nombre||''),'es',{numeric:true,sensitivity:'base'})||String(a.id).localeCompare(String(b.id))}
function render(){const q=$('search').value.trim().toLocaleLowerCase('es'),visible=rows.filter(r=>[r.data.nombre,r.data.anio,r.data.estado,r.data.inicio,r.data.fin].join(' ').toLocaleLowerCase('es').includes(q)).sort(compareTravels);$('cards').innerHTML=visible.length?visible.map(r=>'<a class="trip-card" href="?viaje='+r.id+'" data-open="'+r.id+'"><img src="'+cover(r.data)+'" alt="Portada de '+esc(r.data.nombre)+'" loading="lazy"><div class="card-body"><span class="badge">'+(owns(r)?'MI VIAJE':'COMPARTIDO CONMIGO')+'</span><h2>'+esc(r.data.nombre)+'</h2><p class="meta">'+(r.data.inicio?displayDate(r.data.inicio)+' – '+displayDate(r.data.fin):esc(r.data.anio||'Fechas por definir'))+'</p><p class="meta">'+esc(r.data.estado||'Sin confirmar')+'</p></div></a>').join(''):'<div class="empty">No hay viajes que mostrar. Crea un viaje o importa tu inventario.</div>';if(chosenId&&getSelected())renderDetail()}
async function load(){msg('');try{if(!auth.loggedIn()){$('login').hidden=false;$('app').hidden=true;return}account=await auth.checkAccess();if(searchInitialLoad&&$('search').value.trim().toLowerCase()===String(account.email||'').trim().toLowerCase()&&account.email)$('search').value='';searchInitialLoad=false;rows=await allRows('au_ido_viajes_privados?select=*&order=id');$('login').hidden=true;$('app').hidden=false;render();const requested=new URLSearchParams(location.search).get('viaje');if(requested)await openDetail(requested,false);else showList(false);if(pendingMap)await offerMapHint()}catch(e){if(!auth.loggedIn()||/autorizad|permiso/i.test(e.message)){$('app').hidden=true;$('login').hidden=false;rows=[]}msg(e.message)}}
function setUrl(id,push=true){const u=new URL(location.href);if(id)u.searchParams.set('viaje',id);else u.searchParams.delete('viaje');u.hash='';if(push)history.pushState(null,'',u);else history.replaceState(null,'',u)}
function showList(push=true){closeMapView();$('mymaps-frame').removeAttribute('src');detailRequest++;chosenId='';$('travel-list').hidden=false;$('trip-detail').hidden=true;setUrl('',push);document.title='AU Ido · Viajes';render()}
async function openDetail(id,push=true){if(!validTravelId(id)){msg('El enlace al viaje no es válido.');return}let r=rows.find(x=>x.id===id);if(!r){const found=await api('au_ido_viajes_privados?id=eq.'+id+'&select=*');r=found[0];if(r)rows.push(r)}if(!r){showList(false);msg('El viaje no existe o tu cuenta no tiene acceso.');return}$('mymaps-frame').removeAttribute('src');chosenId=id;currentTab='resumen';extra={expenses:null,calendar:null};setUrl(id,push);$('travel-list').hidden=true;$('trip-detail').hidden=false;renderDetail();setTab('resumen');$('trip-title').focus();await loadDetailData()}
async function loadDetailData(){const id=chosenId,request=++detailRequest;if(!id)return;const result=await Promise.allSettled([allRows('au_ido_trips?select=id,data,revision&data->>travelId=eq.'+id+'&order=id'),api('au_ido_vacaciones?id=eq.grupo&select=data')]);if(id!==chosenId||request!==detailRequest)return;extra={expenses:result[0].status==='fulfilled'?result[0].value:null,expenseError:result[0].status==='rejected'?result[0].reason.message:null,calendar:result[1].status==='fulfilled'?(result[1].value[0]?.data||{users:[],years:{}}):null,calendarError:result[1].status==='rejected'?result[1].reason.message:null};if(extra.calendar)calendarCache=extra.calendar;renderDetail()}
function setTab(tab){if(!tabs.includes(tab))return;if(tab!=='mapa')closeMapView();currentTab=tab;for(const name of tabs){$('panel-'+name).hidden=name!==tab;$('tab-'+name).setAttribute('aria-selected',String(name===tab));$('tab-'+name).tabIndex=name===tab?0:-1}if(tab==='mapa')openMap();if(tab==='itinerario')renderItinerary();if(tab==='restaurantes')restaurants.renderTrip();if(tab==='diario')diary.render()}
function renderDetail(){const r=getSelected();if(!r)return;const d=r.data,own=owns(r),days=duration(d.inicio,d.fin),people=participants(d);let folderUrl='';try{folderUrl=oneDriveFolderUrl(d.oneDriveFolderUrl)}catch{}let costs=null;try{if(extra.expenses)costs=costSummary(extra.expenses,r.id,d)}catch(e){extra.expenseError=e.message}
$('trip-title').textContent=d.nombre;document.title=d.nombre+' · AU Ido';$('trip-cover').src=cover(d);$('trip-cover').alt='Portada de '+d.nombre;$('trip-visibility').textContent=(own?'MI VIAJE':'COMPARTIDO CONMIGO')+' · '+(d.estado||'Sin confirmar');$('trip-dates').textContent=d.inicio?displayDate(d.inicio)+' – '+displayDate(d.fin):'Fechas por definir';$('edit-trip').hidden=!own;$('share-trip').hidden=!own;$('mapControls').hidden=!own;
const spent=costs?euro(costs.total):extra.expenseError?'No disponible':'Consultando…',budget=Number.isSafeInteger(d.presupuestoCentimos)?euro(d.presupuestoCentimos):'Sin definir';
$('trip-metrics').innerHTML=[['Duración',days?days+' días':'Sin definir'],['Participantes',people.length||'Por definir'],['Gasto registrado',spent],['Presupuesto',budget]].map(([label,value])=>'<div class="metric"><small>'+label+'</small><strong>'+esc(value)+'</strong></div>').join('');
const source=d.vacationSource,sourcePeriod=source&&extra.calendar?plannedPeriods(extra.calendar).find(p=>p.id===source.periodId&&p.userId===source.userId&&p.year===String(source.year)):null;
const dateNotice=source?'<p class="form-help">'+(!extra.calendar?'Comprobando el periodo de vacaciones asociado.':!sourcePeriod?'El periodo de vacaciones de origen ya no está incluido o no se encuentra. Revisa el calendario.':sourcePeriod.start!==d.inicio||sourcePeriod.end!==d.fin?'Las fechas del viaje difieren del periodo de vacaciones de origen. Puedes mantenerlas o revisarlas; el calendario no se cambia automáticamente.':'Fechas tomadas del periodo de vacaciones de '+esc(sourcePeriod.userName)+'.')+'</p>':'';
$('panel-resumen').innerHTML='<div class="two-cols"><section class="panel"><h2>El viaje de un vistazo</h2><p><strong>Fechas:</strong> '+esc(d.inicio?displayDate(d.inicio)+' – '+displayDate(d.fin):'Por definir')+'</p><p><strong>Estado:</strong> '+esc(d.estado||'Sin confirmar')+'</p><h3 style="margin-top:20px">Participantes</h3>'+(people.length?people.map(p=>'<span class="person-chip">'+esc(p)+'</span>').join(''):'<p class="muted">El propietario puede añadir los participantes al editar el viaje.</p>')+dateNotice+(folderUrl?'<p style="margin-top:16px"><a class="button light" href="'+esc(folderUrl)+'" target="_blank" rel="noopener noreferrer">Abrir carpeta de OneDrive ↗</a></p><p class="small">El acceso a la carpeta depende de sus permisos en OneDrive.</p>':'')+'</section><section class="panel"><h2>Presupuesto y coste</h2><p class="money">'+spent+'</p><p class="small">Suma de los gastos de las cuentas incluidas. Los abonos entre parejas no se suman al coste.</p>'+(costs&&costs.remaining!==null?'<p style="margin-top:16px" class="'+(costs.remaining<0?'warning':'success')+'">'+(costs.remaining<0?'Presupuesto superado en ':'Quedan del presupuesto ')+euro(Math.abs(costs.remaining))+'</p>':'<p class="small" style="margin-top:16px">Puedes definir un presupuesto al editar el viaje.</p>')+(costs&&costs.accounts.some(a=>a.duplicate)?'<p class="form-help">Hay posibles copias de cuentas. Revisa qué cuentas se incluyen en la pestaña Gastos.</p>':'')+'</section></div>';
$('panel-gastos').innerHTML='<section class="panel"><h2>Gastos de este viaje</h2><p class="small">Los miembros autorizados del grupo pueden consultar y editar estas cuentas. Compartir el viaje no cambia esos permisos.</p><div class="toolbar"><a class="button red" href="../gastos/?viaje='+r.id+'">Abrir cuentas y registrar gastos</a></div>'+(costs?'<p class="money">Total registrado: '+euro(costs.total)+'</p>'+costs.accounts.map(a=>'<div class="account-row"><label><input type="checkbox" data-account="'+a.id+'" '+(a.included?'checked':'')+' '+(!own?'disabled':'')+'><span>'+esc(a.data.name)+(a.duplicate?'<small class="warning" style="display:block">Posible copia · revisa su inclusión</small>':'')+'<small style="display:block">'+a.data.expenses.length+' gastos · '+(a.included?'Incluida en el total':'Fuera del total')+'</small></span></label><span class="money">'+euro(a.cents)+'</span></div>').join('')+(costs.accounts.length?'':'<p class="empty">Todavía no hay cuentas vinculadas. Usa el botón superior para crear una cuenta de gastos para este viaje.</p>'):extra.expenseError?'<p class="error">'+esc(extra.expenseError)+'</p>':'<p>Consultando las cuentas del viaje…</p>')+'</section>';
const available=extra.calendar?availability(extra.calendar,d.inicio,d.fin):[];
$('panel-vacaciones').innerHTML='<section class="panel"><h2>Vacaciones y coincidencias</h2><p>Periodo del viaje: '+esc(d.inicio?displayDate(d.inicio)+' – '+displayDate(d.fin):'Por definir')+'</p><p class="small">Días naturales dentro del viaje y de los periodos incluidos de cada persona. Incluye propuestas y solicitudes; no implica vacaciones aprobadas ni participación en el viaje.</p>'+dateNotice+(extra.calendarError?'<p class="error">'+esc(extra.calendarError)+'</p>':!extra.calendar?'<p>Consultando Vacaciones…</p>':available.length?'<div class="table-wrap"><table><thead><tr><th>Persona</th><th>Coincidencia</th><th>Aprobados</th><th>Provisionales</th></tr></thead><tbody>'+available.map(u=>'<tr><td>'+esc(u.name)+'</td><td>'+u.days+' / '+days+' días</td><td>'+u.approved+'</td><td>'+u.provisional+'</td></tr>').join('')+'</tbody></table></div>':'<p class="empty">No hay periodos incluidos que coincidan con estas fechas.</p>')+'<div class="toolbar"><a class="button red" href="../vacaciones/?viaje='+r.id+'">Revisar o añadir mis vacaciones</a><a class="button light" href="../vacaciones/">Ver calendario anual</a></div></section>';
$('panel-notas').innerHTML='<section class="panel"><h2>Notas del viaje</h2><p class="note-text">'+esc(d.notas||'Todavía no hay notas. El propietario puede añadir el plan, recordatorios y enlaces al editar el viaje.')+'</p></section>';
if(currentTab==='mapa')openMap();if(currentTab==='itinerario')renderItinerary()}
async function saveTravel(old,data){if(!owns(old))throw Error('Solo el propietario puede editar este viaje.');validateTravelData(data);const saved=await api('au_ido_viajes_privados?id=eq.'+old.id+'&updated_at=eq.'+encodeURIComponent(old.updated_at),{method:'PATCH',body:JSON.stringify({data,updated_at:new Date().toISOString()})});if(!saved?.length)throw Error('El viaje ha cambiado en otro dispositivo. Actualiza la ficha antes de repetir el cambio.');rows=rows.map(r=>r.id===old.id?saved[0]:r);render();return saved[0]}
async function loadCalendar(){const found=await api('au_ido_vacaciones?id=eq.grupo&select=data');calendarCache=found[0]?.data||{users:[],years:{}};return calendarCache}
function updateBudgetPreview(){
 const form=$('editForm'),days=duration(form.elements.inicio.value,form.elements.fin.value),daily=form.elements.costeDiario.value.trim(),budget=form.elements.presupuesto;
 $('trip-duration').value=days?String(days):'';$('budget-calc-status').textContent=days?'Se cuentan el día de inicio y el de regreso.':'Selecciona fechas válidas para calcular los días.';
 budget.readOnly=!!daily;
 if(!daily)return;
 try{const cents=parseBudget(daily),total=cents*days;if(!days){budget.value='';return}if(!Number.isSafeInteger(total)||total>999999999)throw Error('El presupuesto calculado supera el límite permitido.');budget.value=(total/100).toFixed(2).replace('.',',')}catch(e){budget.value='';$('budget-calc-status').textContent=e.message}
}
for(const name of ['inicio','fin','costeDiario'])$('editForm').elements[name].addEventListener('input',updateBudgetPreview);
async function editTravel(id){imageEpoch++;imageBusy=false;const old=id?rows.find(r=>r.id===id):null;if(old&&!owns(old))return;const form=$('editForm');form.reset();$('save-trip').disabled=false;form.elements.id.value=old?.id||'';for(const k of ['nombre','inicio','fin','estado','notas'])form.elements[k].value=old?.data[k]|| (k==='estado'?'Sin confirmar':'');chosenPeople=new Set(selectedParticipantIds(old?.data||{}));draftLegacy=legacyParticipantNames(old?.data||{});peopleReady=false;peopleTouched=false;people=[];$('people-search').value='';renderPeople();form.elements.mapProvider.value=old?.data.mapProvider==='mymaps'?'mymaps':'gpx';form.elements.myMapsUrl.value=old?.data.myMapsUrl||'';form.elements.oneDriveFolderUrl.value=old?.data.oneDriveFolderUrl||'';$('mymaps-hint').textContent='Pega el enlace de edición, consulta o inserción. Los permisos se gestionan en Google My Maps.';form.elements.presupuesto.value=Number.isSafeInteger(old?.data.presupuestoCentimos)?String(old.data.presupuestoCentimos/100).replace('.',','):'';form.elements.costeDiario.value=Number.isSafeInteger(old?.data.costeDiarioCentimos)?String(old.data.costeDiarioCentimos/100).replace('.',','):'';updateBudgetPreview();draftCover=safeCover(old?.data.portada);draftSource=old?.data.vacationSource||null;$('coverPreview').src=draftCover||'./portada.svg';$('coverFile').value='';$('cover-status').textContent='La imagen se reduce para guardarla con el viaje.';$('edit-error').textContent='';$('editTitle').textContent=old?'Editar viaje':'Crear viaje';$('vacation-period').innerHTML='<option value="">Introducir fechas manualmente</option>';$('suggestion-info').textContent='Consultando periodos previstos…';$('edit').showModal();loadPeopleForEditor();try{const calendar=await loadCalendar();if(!$('edit').open)return;const periods=plannedPeriods(calendar);$('vacation-period').innerHTML='<option value="">Introducir fechas manualmente</option>'+periods.map(p=>'<option value="'+esc(p.key)+'">'+esc(p.userName+' · '+p.name+' · '+displayDate(p.start)+' – '+displayDate(p.end)+' · '+p.status)+'</option>').join('');if(draftSource){const match=periods.find(p=>p.id===draftSource.periodId&&p.userId===draftSource.userId&&p.year===String(draftSource.year));if(match)$('vacation-period').value=match.key}$('suggestion-info').textContent=periods.length?'Elige un periodo para rellenar las fechas; después puedes ajustarlas.':'No hay periodos incluidos en Vacaciones. Puedes introducir las fechas manualmente.'}catch(e){$('suggestion-info').textContent='No se han podido consultar las vacaciones. Puedes introducir fechas manualmente. '+e.message}}
function renderPeople(){const q=$('people-search').value.trim().toLocaleLowerCase('es');$('people-list').innerHTML=people.filter(p=>[p.name,p.email].join(' ').toLocaleLowerCase('es').includes(q)).map(p=>'<label class="person-choice"><input type="checkbox" data-person="'+esc(p.id)+'" '+(chosenPeople.has(p.id)?'checked':'')+(!peopleReady?' disabled':'')+'><span><strong>'+esc(p.name)+'</strong><small>'+esc(p.email)+(p.id===userId()?' · Tú':'')+'</small></span></label>').join('')||'<p class="small">'+(peopleReady?'No hay usuarios que coincidan con la búsqueda.':'El listado aún no está disponible.')+'</p>';$('legacy-people').textContent=draftLegacy.length?'Nombres anteriores sin cuenta asociada: '+draftLegacy.join(', ')+'. Se conservan, pero no conceden acceso.':'';$('clear-legacy').hidden=!draftLegacy.length;$('clear-legacy').disabled=!peopleReady}
async function loadPeopleForEditor(){const request=++peopleEpoch;peopleReady=false;$('people-status').textContent='Consultando usuarios registrados…';$('people-retry').disabled=true;renderPeople();try{const found=await registeredPeople(auth.api);if(request!==peopleEpoch||!$('edit').open)return;people=found;const valid=new Set(people.map(p=>p.id));chosenPeople=new Set([...chosenPeople].filter(id=>valid.has(id)));peopleReady=true;$('people-status').textContent=people.length+' usuarios registrados, confirmados y autorizados.';renderPeople()}catch(e){if(request===peopleEpoch)$('people-status').textContent=e.message}finally{if(request===peopleEpoch)$('people-retry').disabled=false}}
$('people-search').oninput=renderPeople;$('people-retry').onclick=loadPeopleForEditor;$('clear-legacy').onclick=()=>{draftLegacy=[];peopleTouched=true;renderPeople()};
document.addEventListener('change',e=>{const id=e.target.dataset.person;if(!id||!peopleReady)return;peopleTouched=true;if(e.target.checked)chosenPeople.add(id);else chosenPeople.delete(id)});
$('vacation-period').onchange=()=>{const selected=plannedPeriods(calendarCache).find(p=>p.key===$('vacation-period').value);draftSource=selected?{periodId:selected.id,userId:selected.userId,year:selected.year}:null;if(selected){const f=$('editForm');f.elements.inicio.value=selected.start;f.elements.fin.value=selected.end;if(!f.elements.nombre.value)f.elements.nombre.value=selected.name;updateBudgetPreview();$('suggestion-info').textContent='Fechas propuestas por '+selected.userName+' ('+selected.status+'). Ajustarlas aquí no cambia el calendario.'}};
$('editForm').onsubmit=async e=>{e.preventDefault();if(imageBusy)return;if(!peopleReady&&peopleTouched){$('edit-error').textContent='Actualiza el listado de usuarios antes de guardar los participantes.';return}$('save-trip').disabled=true;$('edit-error').textContent='';try{const f=new FormData(e.target),id=f.get('id'),old=rows.find(r=>r.id===id);if(id&&!old)throw Error('El viaje ya no está disponible. Actualiza la lista.');const data={...(old?.data||{}),nombre:f.get('nombre').trim(),inicio:f.get('inicio'),fin:f.get('fin'),anio:Number(f.get('inicio').slice(0,4)),estado:f.get('estado'),participantes:old?.data.participantes||[],legacyParticipants:draftLegacy,presupuestoCentimos:parseBudget(f.get('presupuesto')),costeDiarioCentimos:parseBudget(f.get('costeDiario')),notas:f.get('notas'),portada:draftCover,vacationSource:draftSource,mapProvider:f.get('mapProvider')||'gpx',myMapsUrl:myMapsLinks(f.get('myMapsUrl'))?.viewer||'',oneDriveFolderUrl:oneDriveFolderUrl(f.get('oneDriveFolderUrl'))};if(data.mapProvider==='mymaps'&&!data.myMapsUrl)throw Error('Pega el enlace del mapa que quieres mostrar.');if(!duration(data.inicio,data.fin))throw Error('Revisa las fechas de inicio y fin.');if(data.costeDiarioCentimos!==null){const total=data.costeDiarioCentimos*duration(data.inicio,data.fin);if(!Number.isSafeInteger(total)||total>999999999)throw Error('El presupuesto calculado supera el límite permitido.');data.presupuestoCentimos=total}validateTravelData(data);let saved;if(peopleReady){const result=await auth.api('/rest/v1/rpc/au_ido_save_travel_participants',{method:'POST',body:JSON.stringify({p_id:old?.id||crypto.randomUUID(),p_data:data,p_participant_ids:[...chosenPeople],p_expected_updated_at:old?.updated_at||null})});if(!result?.length)throw Error('No se ha podido guardar el viaje con sus participantes.');saved=result[0];rows=old?rows.map(r=>r.id===saved.id?saved:r):[...rows,saved]}else if(old)saved=await saveTravel(old,data);else{const result=await api('au_ido_viajes_privados',{method:'POST',body:JSON.stringify({id:crypto.randomUUID(),owner_id:userId(),data})});if(!result?.length)throw Error('No se ha podido crear el viaje.');saved=result[0];rows.push(saved)}$('edit').close();render();await openDetail(saved.id);msg(peopleReady?'Viaje y participantes guardados. Las personas seleccionadas tienen acceso de consulta.':'Viaje guardado. No se han cambiado los permisos de participantes; el listado todavía no está disponible.')}catch(x){$('edit-error').textContent=x.message}finally{$('save-trip').disabled=false}};
async function offerMapHint(){const hint=pendingMap;pendingMap=null;const url=new URL(location.href);url.searchParams.delete('mymaps');url.searchParams.delete('suggested');history.replaceState(null,'',url);const matches=rows.filter(r=>owns(r)&&String(r.data.nombre).startsWith(hint.prefix)&&!/^\d/.test(String(r.data.nombre).slice(hint.prefix.length)));if(matches.length!==1){$('search').value=hint.prefix;render();msg('Abre el viaje '+hint.prefix+' y pega este enlace en Editar viaje → Google My Maps: https://www.google.com/maps/d/viewer?mid='+hint.id);return}await openDetail(matches[0].id);await editTravel(matches[0].id);$('editForm').elements.mapProvider.value='mymaps';$('editForm').elements.myMapsUrl.value='https://www.google.com/maps/d/viewer?mid='+hint.id;$('mymaps-hint').textContent='Mapa preparado para este viaje. Revisa el título y pulsa Guardar viaje para asociarlo.';}
async function readCover(file){if(file.size>10*1024*1024)throw Error('La foto supera 10 MB.');if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Utiliza una imagen JPEG, PNG o WebP.');const object=URL.createObjectURL(file);try{const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('No se ha podido abrir la imagen.'));image.src=object});let width=Math.min(1400,img.naturalWidth);for(let attempt=0;attempt<7;attempt++){const canvas=document.createElement('canvas');canvas.width=width;canvas.height=Math.round(img.naturalHeight*width/img.naturalWidth);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const result=canvas.toDataURL('image/jpeg',Math.max(.45,.82-attempt*.06));if(result.length<=140000)return result;width=Math.round(width*.8)}throw Error('No se ha podido reducir la foto. Elige una imagen más pequeña.')}finally{URL.revokeObjectURL(object)}}
$('coverFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;const request=++imageEpoch;imageBusy=true;$('save-trip').disabled=true;$('cover-status').textContent='Preparando imagen…';try{const photo=await readCover(f);if(request!==imageEpoch||!$('edit').open)return;draftCover=photo;$('coverPreview').src=draftCover;$('cover-status').textContent='Foto preparada. Se guardará al pulsar Guardar viaje.'}catch(x){if(request===imageEpoch)$('cover-status').textContent=x.message}finally{if(request===imageEpoch){imageBusy=false;$('save-trip').disabled=false}}};
$('removeCover').onclick=()=>{imageEpoch++;imageBusy=false;$('save-trip').disabled=false;draftCover='';$('coverPreview').src='./portada.svg';$('coverFile').value='';$('cover-status').textContent='Se utilizará la ilustración predeterminada.'};
$('back-list').onclick=e=>{e.preventDefault();showList()};$('add').onclick=()=>editTravel();$('edit-trip').onclick=()=>editTravel(chosenId);$('refresh').onclick=load;$('refresh-trip').onclick=loadDetailData;$('search').oninput=e=>{const field=e.currentTarget;let autofilled=false;try{autofilled=field.matches(':-webkit-autofill')}catch{}if(account?.email&&autofilled&&field.value.trim().toLowerCase()===account.email.trim().toLowerCase())field.value='';render()};
document.addEventListener('click',async e=>{const link=e.target.closest('[data-open]');if(link){e.preventDefault();try{await openDetail(link.dataset.open)}catch(x){msg(x.message)}return}const b=e.target.closest('button');if(!b)return;if(b.dataset.close)$(b.dataset.close).close();if(b.dataset.tab)setTab(b.dataset.tab);if(b.dataset.remove&&active&&owns(active)){if((active.data.participantUsers||[]).some(p=>p.email===b.dataset.remove)){$('share-error').textContent='Esta persona es participante. Desmárcala en Editar viaje para retirar su acceso por participación.';return}try{await api('au_ido_viajes_accesos?trip_id=eq.'+active.id+'&email=eq.'+encodeURIComponent(b.dataset.remove),{method:'DELETE'});await shareList()}catch(x){$('share-error').textContent=x.message}}});
document.querySelector('.tabs').addEventListener('keydown',e=>{const i=tabs.indexOf(currentTab);let next;if(e.key==='ArrowRight')next=tabs[(i+1)%tabs.length];if(e.key==='ArrowLeft')next=tabs[(i+tabs.length-1)%tabs.length];if(next){e.preventDefault();setTab(next);$('tab-'+next).focus()}});
document.addEventListener('change',async e=>{const id=e.target.dataset.account;if(!id)return;const r=getSelected();if(!owns(r))return;e.target.disabled=true;try{const checked=e.target.checked,excluded=new Set(r.data.excludedExpenseAccounts||[]),included=new Set(r.data.includedExpenseCopies||[]);if(checked){excluded.delete(id);included.add(id)}else{excluded.add(id);included.delete(id)}await saveTravel(r,{...r.data,excludedExpenseAccounts:[...excluded],includedExpenseCopies:[...included]})}catch(x){msg(x.message);renderDetail()}});
$('share-trip').onclick=async()=>{active=getSelected();if(!owns(active))return;$('shareName').textContent=active.data.nombre;$('share-error').textContent='';$('sharing').showModal();await shareList()};
async function shareList(){try{const a=await api('au_ido_viajes_accesos?trip_id=eq.'+active.id+'&select=email');$('accessList').innerHTML=a.length?a.map(x=>'<div class="accessrow"><span>'+esc(x.email)+((active.data.participantUsers||[]).some(p=>p.email===x.email)?' · Participante':' · Consulta')+'</span>'+((active.data.participantUsers||[]).some(p=>p.email===x.email)?'<small>Gestionar en Editar viaje</small>':'<button class="light" data-remove="'+esc(x.email)+'">Retirar acceso</button>')+'</div>').join(''):'<p>Este viaje todavía es privado.</p>'}catch(x){$('share-error').textContent=x.message}}
$('shareForm').onsubmit=async e=>{e.preventDefault();if(!owns(active))return;const email=new FormData(e.target).get('email').trim().toLowerCase();try{await api('au_ido_viajes_accesos',{method:'POST',body:JSON.stringify({trip_id:active.id,owner_id:userId(),email})});e.target.reset();await shareList()}catch(x){$('share-error').textContent=x.message}};
window.addEventListener('popstate',()=>{const id=new URLSearchParams(location.search).get('viaje');if(id)openDetail(id,false).catch(e=>msg(e.message));else showList(false)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&chosenId&&!$('edit').open&&!$('sharing').open)loadDetailData()});
auth.watchSession(()=>location.reload());

$('importBtn').onclick=()=>$('file').click();$('file').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>20*1024*1024)throw Error('El archivo supera 20 MB.');let records=JSON.parse(await file.text());if(!Array.isArray(records)||records.length>1000)throw Error('El archivo no contiene un inventario válido (máximo 1.000 viajes).');records.forEach(validateTravelData);if(!confirm('Se importarán '+records.length+' viajes como privados. ¿Continuar?'))return;let existing=new Set(rows.filter(r=>r.owner_id===userId()).map(r=>r.data.origen).filter(Boolean));let data=records.filter(x=>x.origen&&!existing.has(x.origen)).map(x=>({id:crypto.randomUUID(),owner_id:userId(),data:preparePrivateImport(x)}));if(data.length)await api('au_ido_viajes_privados',{method:'POST',body:JSON.stringify(data)});await load();msg(data.length+' viajes importados como privados.')}catch(x){msg(x.message)}finally{e.target.value=''}};



let selectedMapTrip=null,travelMap=null,mapLayer=null,mapTripId='',hiddenRoutes=new Set(),selectedPointIndex=null,selectedRouteIndex=null,routeEdit=null,routeEditBusy=false;

// Distancias aproximadas en metros al trazado, también para tramos GPX con pocos vértices.
function pointAlongRoute(p,coords){
 if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||!Array.isArray(coords)||coords.length<2)return {distance:Infinity,order:Infinity};
 const scale=111195,cos=Math.cos(p.lat*Math.PI/180);let best={distance:Infinity,order:Infinity};
 for(let i=0;i<coords.length-1;i++){const a=coords[i],b=coords[i+1];if(!a||!b)continue;const ax=(a[1]-p.lon)*scale*cos,ay=(a[0]-p.lat)*scale,bx=(b[1]-p.lon)*scale*cos,by=(b[0]-p.lat)*scale,dx=bx-ax,dy=by-ay,den=dx*dx+dy*dy,t=den?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/den)):0,d=Math.hypot(ax+t*dx,ay+t*dy);if(d<best.distance)best={distance:d,order:i+t}}
 return best;
}
function pointsForRoute(route,points){const ids=new Set(Array.isArray(route?.waypointIds)?route.waypointIds:[]);return points.map((p,i)=>({i,match:pointAlongRoute(p,route?.coords)})).filter(x=>(points[x.i].routePointId&&ids.has(points[x.i].routePointId))||x.match.distance<=200).sort((a,b)=>a.match.order-b.match.order).map(x=>x.i)}
function routeStopFromPoint(point,index){return {lat:point.lat,lon:point.lon,label:point.nombre||'Punto',pointIndex:index}}
function initialRouteStops(route,points){
 const coords=route.coords,endpoint=(p,label)=>({lat:p[0],lon:p[1],label,pointIndex:null});
 if(Array.isArray(route.routeStops)&&route.routeStops.length>=2&&route.routeStops.every(x=>x&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)))return route.routeStops.map((item,i)=>{const index=item.pointId?points.findIndex(p=>p.routePointId===item.pointId):-1;return index>=0?routeStopFromPoint(points[index],index):{lat:item.lat,lon:item.lon,label:item.label||('Punto '+(i+1)),pointIndex:null}});
 const ids=new Set(Array.isArray(route.waypointIds)?route.waypointIds:[]),between=points.map((p,i)=>({p,i,pos:pointAlongRoute(p,coords)})).filter(x=>x.p.routePointId&&ids.has(x.p.routePointId)&&x.pos.order>0&&x.pos.order<coords.length-1).sort((a,b)=>a.pos.order-b.pos.order).map(x=>routeStopFromPoint(x.p,x.i));
 return [endpoint(coords[0],'Origen del trazado'),...between,endpoint(coords[coords.length-1],'Destino del trazado')];
}
function routeStopChanged(){if(!routeEdit||routeEdit.mode!=='edit')return;placesPanel.closeRoutePicker();if(routeEdit.manualTrace){
 routeEdit.coords=routeEdit.stops.map(stop=>[stop.lat,stop.lon]);
 routeEdit.recalculated=true;
 editRouteStatus(mapCreateMode==='route-edit-trace'?'Marca las curvas y cruces en orden hacia el destino. Pulsa Guardar trazado cuando termines.':'Trazado manual listo para guardar.');
 }else{
 routeEdit.recalculated=false;
 editRouteStatus('Puntos modificados. Pulsa Actualizar ruta por carretera para revisar los cambios.');
 }renderRouteStops();drawMap(false)}
function renderRouteStops(){
 const edit=routeEdit,box=$('routeEditStopControls');box.hidden=!edit||edit.mode!=='edit';if(box.hidden)return;
 const points=getSelected()?.data.waypoints||[];
 $('routeEditStops').innerHTML=edit.stops.map((stop,i)=>{const role=i===0?'Origen':i===edit.stops.length-1?'Destino':'Parada '+i,name=esc(stop.label||role),isMiddle=i>0&&i<edit.stops.length-1;return '<li><strong>'+role+'</strong> · '+name+' '+(isMiddle?'<button type="button" class="light" data-stop-target="'+i+'">Cambiar</button> <button type="button" class="light" data-stop-up="'+i+'" '+(i===1?'disabled':'')+' aria-label="Subir '+name+'">↑</button> <button type="button" class="light" data-stop-down="'+i+'" '+(i===edit.stops.length-2?'disabled':'')+' aria-label="Bajar '+name+'">↓</button> <button type="button" class="light" data-stop-remove="'+i+'" aria-label="Quitar '+name+'">✕</button>':'<button type="button" class="light" data-stop-target="'+i+'">Cambiar</button>')+'</li>'}).join('');
 const selected=new Set(edit.stops.map(p=>p.pointIndex).filter(i=>Number.isInteger(i)));
 const suggestions=points.map((p,i)=>({p,i,near:pointAlongRoute(p,edit.referenceCoords).distance})).filter(x=>!selected.has(x.i)&&x.near<=200);
 $('routeEditSuggestions').innerHTML=suggestions.length?'<details><summary>Puntos cercanos sugeridos ('+suggestions.length+')</summary><p class="small">No se incluyen salvo que los añadas.</p>'+suggestions.map(x=>'<p>'+esc(x.p.nombre||'Punto')+' <button type="button" class="light" data-stop-suggest="'+x.i+'">Añadir</button></p>').join('')+'</details>':'';
 $('routeEditTargetLabel').textContent=edit.target===0?'Elige el nuevo origen':edit.target===edit.stops.length-1?'Elige el nuevo destino':Number.isInteger(edit.target)?'Elige el nuevo punto para la parada '+edit.target:'Añadir parada';
}
function insertRouteStop(index){
 const edit=routeEdit,point=getSelected()?.data.waypoints?.[index];if(!edit||edit.mode!=='edit'||!point||routeEditBusy)return;
 const item=routeStopFromPoint(point,index);
 if(Number.isInteger(edit.target)&&edit.target>=0&&edit.target<edit.stops.length)edit.stops[edit.target]=item;else {if(edit.stops.length>=50){editRouteStatus('Máximo 50 puntos por ruta.');return}edit.stops.splice(edit.stops.length-1,0,item)}
 edit.target=null;mapCreateMode='';routeStopChanged();
}
function resizeExpandedMap(){requestAnimationFrame(()=>{if(travelMap)travelMap.invalidateSize()})}
function setExpandedMap(expanded){const panel=$('mapPanel'),button=$('mapFullscreen'),toggle=$('mapSidebarToggle');panel.classList.toggle('map-expanded',expanded);document.body.classList.toggle('map-expanded-mode',expanded);button.setAttribute('aria-pressed',String(expanded));button.textContent=expanded?'✕ Salir de pantalla completa':'⛶ Pantalla completa';toggle.hidden=!expanded;if(!expanded){panel.classList.remove('sidebar-collapsed');toggle.setAttribute('aria-expanded','true');toggle.textContent='◀ Ocultar panel'}resizeExpandedMap()}
$('mapSidebarToggle').onclick=()=>{const panel=$('mapPanel');if(!panel.classList.contains('map-expanded'))return;const collapsed=panel.classList.toggle('sidebar-collapsed'),button=$('mapSidebarToggle');button.setAttribute('aria-expanded',String(!collapsed));button.textContent=collapsed?'▶ Mostrar panel':'◀ Ocultar panel';resizeExpandedMap()};
function closeMapView(){placesPanel.closePlanner();const panel=$('mapPanel');if(!panel?.classList.contains('map-expanded'))return;setExpandedMap(false);if(document.fullscreenElement===panel&&document.exitFullscreen)document.exitFullscreen().catch(()=>{})}
$('mapFullscreen').onclick=()=>{const panel=$('mapPanel');if(panel.classList.contains('map-expanded')){closeMapView();return}setExpandedMap(true);if(panel.requestFullscreen&&!window.matchMedia('(pointer: coarse), (max-width: 760px)').matches){try{const result=panel.requestFullscreen();if(result?.catch)result.catch(()=>{})}catch{}}};
document.addEventListener('fullscreenchange',()=>{const panel=$('mapPanel');if(panel.classList.contains('map-expanded')&&!document.fullscreenElement)closeMapView()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('mapPanel').classList.contains('map-expanded')&&!$('waypointEditor').open&&!$('waypointMethod').open)closeMapView()});
const waypointIcons={punto:'📍',autocaravana:'🚐 🅿️',camping:'🏕️',edificio:'🏛️',monumento:'🗿',restaurante:'🍴',ciudad:'🏙️',puerto:'⚓',tienda:'🛍️',naturaleza:'🌳',area_ac_pago:'🚐 €',parking_solo_dia:'🅿️☀️',parque_natural:'🏞️'};
const waypointIconName=p=>Object.prototype.hasOwnProperty.call(waypointIcons,p?.icono)?p.icono:'punto';
const routeTypes={vehiculo:'🚐 Vehículo',pie:'🚶 A pie',senderismo:'🥾 Senderismo'};
const routeType=value=>Object.hasOwn(routeTypes,value)?value:'';
$('routeTypeFilter').onchange=()=>{
 if(!routeEdit)selectedRouteIndex=null;
 drawMap(false);
};
const routeColor=i=>'hsl('+Math.round((i*137.508)%360)+' 72% 40%)';
function routeDistanceKm(coords){
 if(!Array.isArray(coords)||coords.length<2)return null;
 let total=0;
 for(let i=1;i<coords.length;i++){
  const a=coords[i-1],b=coords[i];
  if(!Array.isArray(a)||!Array.isArray(b)||a.length<2||b.length<2||![a[0],a[1],b[0],b[1]].every(Number.isFinite)||Math.abs(a[0])>90||Math.abs(b[0])>90||Math.abs(a[1])>180||Math.abs(b[1])>180)return null;
  const rad=Math.PI/180,dLat=(b[0]-a[0])*rad,dLon=(b[1]-a[1])*rad;
  const hav=Math.sin(dLat/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(dLon/2)**2;
  total+=6371.0088*2*Math.asin(Math.sqrt(Math.min(1,hav)));
 }
 return total;
}
function routeMetrics(coords){
 const km=routeDistanceKm(coords);if(km===null)return 'Distancia no disponible';
 const mins=Math.round(km/80*60),hours=Math.floor(mins/60),minutes=mins%60;
 return '≈ '+km.toLocaleString('es-ES',{minimumFractionDigits:1,maximumFractionDigits:1})+' km · '+(hours?hours+' h ':'')+minutes+' min';
}
function streetMapTiles(){return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'})}
function openMap(){selectedMapTrip=getSelected();if(!selectedMapTrip)return;if(mapTripId!==selectedMapTrip.id){placesPanel.closePlanner();mapTripId=selectedMapTrip.id;$('routeTypeFilter').value='all';hiddenRoutes.clear();selectedPointIndex=null;selectedRouteIndex=null;routeEdit=null;$('routeEditPanel').hidden=true;$('routeMapStatus').hidden=true;cancelDraft();}let linked=null;try{linked=myMapsLinks(selectedMapTrip.data.myMapsUrl)}catch{}const google=selectedMapTrip.data.mapProvider==='mymaps'&&linked;$('mymaps-wrap').hidden=!google;$('gpx-wrap').hidden=!!google;$('pointSection').hidden=!!google;$('exportMapGpx').hidden=!!google;$('routeSection').hidden=!!google;$('mapControls').hidden=!!google||!owns(selectedMapTrip);if(google){placesPanel.closePlanner();cancelDraft();if($('mymaps-frame').getAttribute('src')!==linked.embed)$('mymaps-frame').src=linked.embed;$('mymaps-external').href=linked.viewer;$('mapInfo').textContent='Google My Maps · '+selectedMapTrip.data.nombre;return}$('mymaps-frame').removeAttribute('src');if(!window.L){$('mapInfo').textContent='No se ha podido cargar el mapa. Comprueba la conexión a internet.';return}ensureTravelMap();drawMap();setTimeout(()=>travelMap.invalidateSize(),100)}
const travelMapHost=$('travelMap').parentElement;
let libraryMapActive=false;
function ensureTravelMap(){
 if(!window.L)return null;
 if(!travelMap){travelMap=L.map('travelMap').setView([40,-3],5);travelMap.on('click',onMapCreateClick);const streetMap=streetMapTiles().addTo(travelMap);
 const pathsMap=L.tileLayer('https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image%2Fjpeg&TileMatrix={z}&TileCol={x}&TileRow={y}',{
  maxNativeZoom:17,maxZoom:19,noWrap:true,attribution:'Mapa Topográfico Nacional &copy; IGN España'
 });
 L.control.layers({'Mapa general':streetMap,'Caminos IGN (España)':pathsMap},{},{collapsed:false}).addTo(travelMap);
 mapLayer=L.featureGroup().addTo(travelMap);
 addLocationControl(travelMap)}
 return travelMap;
}
function addLocationControl(map){
 const locationLayer=L.layerGroup().addTo(map);
 const control=L.control({position:'topright'});
 control.onAdd=()=>{
  const panel=L.DomUtil.create('div','leaflet-bar');
  const button=document.createElement('button');
  button.type='button';
  button.className='light';
  button.textContent='Mi ubicación';
  const status=document.createElement('span');
  status.className='small';
  status.setAttribute('role','status');
  status.style.display='block';
  status.style.maxWidth='15em';
  panel.append(button,status);
  L.DomEvent.disableClickPropagation(panel);
  L.DomEvent.disableScrollPropagation(panel);
  button.onclick=()=>{
   if(!navigator.geolocation){
    status.textContent='Este navegador no permite obtener la ubicación.';
    return;
   }
   button.disabled=true;
   status.textContent='Buscando tu ubicación…';
   navigator.geolocation.getCurrentPosition(({coords})=>{
    button.disabled=false;
    const {latitude:lat,longitude:lon,accuracy}=coords;
    const position=[lat,lon];
    locationLayer.clearLayers();
    L.circle(position,{radius:accuracy,color:'#1769d2',weight:1,fillOpacity:0.14,interactive:false}).addTo(locationLayer);
    const popup=document.createElement('div');
    const precision=document.createElement('p');
    precision.textContent='Precisión aproximada de '+Math.round(accuracy)+' m';
    const save=document.createElement('button');
    save.type='button';
    save.className='light';
    save.textContent='Guardar mi ubicación';
    save.onclick=()=>{
     map.closePopup();
     placesPanel.openPlaceEditor({lat,lon});
    };
    popup.append(precision,save);
    const marker=L.circleMarker(position,{radius:7,color:'#fff',weight:3,fillColor:'#1769d2',fillOpacity:1})
     .bindTooltip('Mi ubicación').bindPopup(popup).addTo(locationLayer);
    status.textContent='';
    map.invalidateSize();
    map.setView(position,Math.max(map.getZoom(),15));
    marker.openPopup();
   },error=>{
    button.disabled=false;
    status.textContent=error.code===1?'Permite el acceso a la ubicación en los ajustes del navegador.':
     error.code===3?'No se ha podido obtener la ubicación a tiempo. Prueba de nuevo.':
     'No se ha podido determinar tu ubicación.';
   },{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  };
  return panel;
 };
 control.addTo(map);
}
function attachLibraryMap(host){
 const map=ensureTravelMap();
 if(!map)return null;
 libraryMapActive=true;
 map.closePopup();
 mapLayer.clearLayers();
 host.append($('travelMap'));
 map.invalidateSize();
 return map;
}
function detachLibraryMap(){
 if(!libraryMapActive)return;
 travelMapHost.prepend($('travelMap'));
 libraryMapActive=false;
 if(currentTab==='mapa'&&getSelected())openMap();
}
const waypointNameOrder=new Intl.Collator('es',{sensitivity:'base',numeric:true});
function sortedWaypointEntries(points){
 return points.map((p,i)=>({p,i})).sort((a,b)=>waypointNameOrder.compare(a.p.nombre||'Punto',b.p.nombre||'Punto'));
}
function waypointGoogleLink({lat,lon}){
 if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180)return '';
 const query=encodeURIComponent(lat+','+lon);
 return '<a class="button light" href="https://www.google.com/maps/search/?api=1&amp;query='+query+'" target="_blank" rel="noopener noreferrer">Ver en Google Maps ↗</a>';
}
function tripDates({inicio,fin}){
 if(!inicio||!fin)return [];
 const end=Date.parse(fin+'T00:00:00Z'),dates=[];
 for(let time=Date.parse(inicio+'T00:00:00Z');time<=end;time+=86400000)dates.push(new Date(time).toISOString().slice(0,10));
 return dates;
}
function dateOptions(dates,selected,emptyLabel='Sin día asignado'){
 const missing=selected&&!dates.includes(selected);
 return '<option value="">'+emptyLabel+'</option>'+
  (missing?'<option value="'+esc(selected)+'" selected disabled>'+esc(displayDate(selected))+' · fuera del viaje</option>':'')+
  dates.map(date=>'<option value="'+date+'" '+(date===selected?'selected':'')+'>'+displayDate(date)+'</option>').join('');
}
function renderItinerary(){
 const trip=getSelected();
 if(!trip)return;
 const data=trip.data,dates=tripDates(data),canEdit=owns(trip),groups=new Map([...dates,''].map(date=>[date,{routes:[],activities:[]}]));
 const actions=canEdit&&dates.length?'<form id="itinerary-new"><label>Actividad<input name="titulo" required maxlength="150"></label><label>Día<select name="fecha" required>'+dateOptions(dates,'','Selecciona un día')+'</select></label><button class="red">Añadir actividad</button></form>':'';
 (data.rutas||[]).forEach((item,index)=>(groups.get(item.fecha)||groups.get('')).routes.push({item,index}));
 for(const item of data.actividades||[])(groups.get(item.fecha)||groups.get('')).activities.push(item);
 const sections=Array.from(groups,([date,{routes,activities}])=>{
  if(!date&&!routes.length&&!activities.length)return '';
  const routeList=routes.map(({item,index})=>'<li>'+esc(item.nombre||'Tramo '+(index+1))+' <small>'+esc(routeTypes[routeType(item.tipo)]||'Sin clasificar')+'</small>'+
   (canEdit&&dates.length?'<label>Día del tramo<select data-itinerary-route="'+index+'">'+dateOptions(dates,item.fecha)+'</select></label>':'')+'</li>').join('');
  const activityList=activities.map(item=>canEdit&&dates.length?
   '<li><form data-itinerary-activity="'+esc(item.id)+'"><label>Actividad<input name="titulo" maxlength="150" required value="'+esc(item.titulo)+'"></label><label>Día<select name="fecha" required>'+dateOptions(dates,item.fecha,'Selecciona un día')+'</select></label><button class="light">Guardar</button> <button type="button" class="light" data-itinerary-remove="'+esc(item.id)+'">Eliminar</button></form></li>':'<li>'+esc(item.titulo)+'</li>').join('');
  return '<section class="panel"><h3>'+(date?displayDate(date):'Sin día asignado')+'</h3>'+
   (routeList?'<h4>Tramos</h4><ul>'+routeList+'</ul>':'')+
   (activityList?'<h4>Actividades</h4><ul>'+activityList+'</ul>':'')+
   (!routeList&&!activityList?'<p class="small">Sin tramos ni actividades.</p>':'')+'</section>';
 }).join('');
 $('panel-itinerario').innerHTML='<div class="panel"><h2>Itinerario por días</h2>'+(dates.length?'':'<p>Indica las fechas de inicio y fin en Editar viaje para asignar días.</p>')+actions+'<p id="itinerary-status" role="status"></p></div>'+sections;
}
let itineraryBusy=false;
async function saveItinerary(trip,data){
 if(!owns(trip)||itineraryBusy)return;
 itineraryBusy=true;
 $('panel-itinerario').inert=true;
 try{await saveTravel(trip,data);if(getSelected()?.id===trip.id&&currentTab==='itinerario')$('itinerary-status').textContent='Itinerario guardado.'}
 catch(error){if(getSelected()?.id===trip.id&&currentTab==='itinerario'){renderItinerary();$('itinerary-status').textContent=error.message}}
 finally{itineraryBusy=false;$('panel-itinerario').inert=false}
}
$('panel-itinerario').addEventListener('change',e=>{
 const field=e.target.closest('[data-itinerary-route]'),trip=getSelected();
 if(!field||!owns(trip)||itineraryBusy)return;
 const index=Number(field.dataset.itineraryRoute),rutas=trip.data.rutas;
 if(!rutas?.[index]||(field.value&&!tripDates(trip.data).includes(field.value)))return;
 void saveItinerary(trip,{...trip.data,rutas:rutas.map((route,i)=>i===index?{...route,fecha:field.value||undefined}:route)});
});
$('panel-itinerario').addEventListener('submit',e=>{
 e.preventDefault();
 const form=e.target,trip=getSelected();
 if(!owns(trip)||itineraryBusy)return;
 const titulo=form.elements.titulo.value.trim(),fecha=form.elements.fecha.value;
 if(!titulo||!tripDates(trip.data).includes(fecha)){$('itinerary-status').textContent='Indica la actividad y selecciona un día del viaje.';return}
 const items=trip.data.actividades||[],id=form.dataset.itineraryActivity;
 const actividades=id?items.map(item=>item.id===id?{...item,titulo,fecha}:item):[...items,{id:crypto.randomUUID(),titulo,fecha}];
 void saveItinerary(trip,{...trip.data,actividades});
});
$('panel-itinerario').addEventListener('click',e=>{
 const button=e.target.closest('[data-itinerary-remove]'),trip=getSelected();
 if(!button||!owns(trip)||itineraryBusy||!confirm('¿Eliminar esta actividad del itinerario?'))return;
 void saveItinerary(trip,{...trip.data,actividades:(trip.data.actividades||[]).filter(item=>item.id!==button.dataset.itineraryRemove)});
});
function drawMap(fit=true){
 if(libraryMapActive||!travelMap||!selectedMapTrip)return;
 const traceButton=$('routeEditTrace'),tracing=mapCreateMode==='route-edit-trace'&&routeEdit?.mode==='edit';
 traceButton.hidden=routeEdit?.mode!=='edit';
 traceButton.setAttribute('aria-pressed',String(tracing));
 traceButton.textContent=tracing?'Terminar trazado manual':'Trazar sobre el mapa';
 const filter=$('routeTypeFilter').value;
 const matchesType=(route,i)=>routeEdit?.index===i||filter==='all'||routeType(route.tipo)===filter;
 mapLayer.clearLayers();const routes=selectedMapTrip.data.rutas||[],points=selectedMapTrip.data.waypoints||[],activeRoute=routes[selectedRouteIndex]&&matchesType(routes[selectedRouteIndex],selectedRouteIndex)?routes[selectedRouteIndex]:null,visiblePointIndices=['route-edit-pick-existing','route-edit-add-existing'].includes(mapCreateMode)?points.map((_,i)=>i):activeRoute?Array.from(new Set([...pointsForRoute(activeRoute,points),...(routeEdit?.mode==='edit'&&routeEdit.index===selectedRouteIndex?routeEdit.stops.map(p=>p.pointIndex).filter(Number.isInteger):[])])):points.map((_,i)=>i),visiblePoints=new Set(visiblePointIndices);
 routes.forEach((route,i)=>{const displayed=routeEdit?.mode==='edit'&&routeEdit.index===i?routeEdit:route;const {coords,straightFallback,manualTrace}=displayed;if(matchesType(route,i)&&!hiddenRoutes.has(i)&&coords?.length>1)L.polyline(coords,{color:routeColor(i),weight:4,dashArray:straightFallback?'6 6':undefined}).bindTooltip(esc((route.nombre||'Tramo '+(i+1))+(manualTrace?' · Trazado manual':straightFallback?' · Línea recta':''))).addTo(mapLayer)});
 if(routeEdit?.mode==='edit'){for(const [i,stop] of routeEdit.stops.entries())L.circleMarker([stop.lat,stop.lon],{radius:7,color:'#242426',fillColor:'#fff',fillOpacity:1}).bindTooltip(i===0?'Origen':i===routeEdit.stops.length-1?'Destino':'Parada '+i).addTo(mapLayer)}
 for(const [pointIndex,p] of points.entries())if(visiblePoints.has(pointIndex)&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)){
  const kind=waypointIconName(p),icon=L.divIcon({className:'waypoint-icon',html:kind==='autocaravana'?'<span aria-hidden="true">🚐<b class="parking-badge">P</b></span>':'<span aria-hidden="true">'+waypointIcons[kind]+'</span>',iconSize:[kind==='area_ac_pago'||kind==='parking_solo_dia'?48:34,34],iconAnchor:[kind==='area_ac_pago'||kind==='parking_solo_dia'?24:17,30]});
  let popupTimer=null;const tripId=selectedMapTrip.id;
  L.marker([p.lat,p.lon],{icon,title:p.nombre,bubblingMouseEvents:false}).on('click',e=>{
   if(mapCreateMode==='route'){L.DomEvent.stopPropagation(e);addDraftStop([p.lat,p.lon],p.nombre);return}
   if(['route-edit-pick-existing','route-edit-add-existing'].includes(mapCreateMode)&&routeEdit?.mode==='edit'){L.DomEvent.stopPropagation(e);insertRouteStop(pointIndex);return}
   if(mapCreateMode==='route-edit-point'||mapCreateMode==='route-edit-trace'){L.DomEvent.stopPropagation(e);onMapCreateClick({latlng:{lat:p.lat,lng:p.lon}});return}
   if(mapCreateMode==='point'||mapCreateMode==='move'){L.DomEvent.stopPropagation(e);onMapCreateClick({latlng:{lat:p.lat,lng:p.lon}});return}
   clearTimeout(popupTimer);const marker=e.target;
   popupTimer=setTimeout(()=>{if(marker._map&&selectedMapTrip?.id===tripId&&!mapCreateMode&&!routeEdit&&!$('waypointEditor').open)L.popup({autoPan:false}).setLatLng([p.lat,p.lon]).setContent(esc(p.nombre)+(p.descripcion?'<br>'+esc(p.descripcion):'')+'<div class="waypoint-actions">'+waypointGoogleLink(p)+'</div>').openOn(travelMap)},400)
  }).on('dblclick',e=>{
   L.DomEvent.stopPropagation(e);if(mapCreateMode||routeEdit||!owns(getSelected())||$('waypointEditor').open)return;
   clearTimeout(popupTimer);travelMap.closePopup();openWaypointEditor(null,pointIndex)
  }).addTo(mapLayer)
 }
 if(routeEdit?.mode==='edit')renderRouteStops();
 $('unlink-trip-places').hidden=!owns(selectedMapTrip)||!points.length;
 $('mapInfo').textContent=routes.length+' tramos · '+points.length+' puntos.';

 const dateSet=new Set(tripDates(selectedMapTrip.data)),routeGroups=new Map();
 routes.forEach((route,i)=>{
  if(!matchesType(route,i))return;
  const date=dateSet.has(route.fecha)?route.fecha:'';
  const selected=i===selectedRouteIndex,name=esc(route.nombre||'Tramo '+(i+1));
  const row='<div class="route-row"><div class="route-main"><label class="route-visibility"><input type="checkbox" data-route-visible="'+i+'" '+(hiddenRoutes.has(i)?'':'checked')+' aria-label="Mostrar '+name+' en el mapa"><span class="route-swatch" style="background:'+routeColor(i)+'"></span></label><button type="button" class="route-select" data-route-select="'+i+'" aria-expanded="'+selected+'">'+name+'<small class="route-metrics">'+(routeTypes[routeType(route.tipo)]||'Sin clasificar')+' · '+routeMetrics(route.coords)+'</small></button></div>'+(selected&&owns(selectedMapTrip)?'<div class="route-actions"><button type="button" class="light" data-route-split="'+i+'">Dividir</button><button type="button" class="light" data-route-edit="'+i+'">Modificar ruta</button><button type="button" class="light" data-route-delete="'+i+'">Eliminar</button></div>':'')+'</div>';
  routeGroups.set(date,(routeGroups.get(date)||'')+row);
 });
 $('routeList').innerHTML=[...routeGroups].sort(([a],[b])=>a?(b?a.localeCompare(b):-1):1).map(([date,content])=>'<section><h4>'+(date?displayDate(date):'Sin día asignado')+'</h4>'+content+'</section>').join('')||
  '<p class="route-empty">'+(routes.length?'No hay tramos de este tipo.':'Todavía no hay tramos añadidos.')+'</p>';

 $('pointList').innerHTML=visiblePointIndices.length?'<ol class="waypoint-list">'+sortedWaypointEntries(points).filter(({i})=>visiblePoints.has(i)).map(({p,i})=>{
  const selected=i===selectedPointIndex,canEdit=owns(selectedMapTrip),name=esc(p.nombre||'Punto '+(i+1));
  return '<li class="waypoint-row"><button type="button" class="waypoint-select" data-point="'+i+'" aria-pressed="'+selected+'">'+waypointIcons[waypointIconName(p)]+' '+name+'</button><div class="waypoint-actions">'+waypointGoogleLink(p)+'</div>'+(selected&&canEdit?'<div class="waypoint-actions"><button type="button" class="light" data-point-up="'+i+'" '+(i===0?'disabled':'')+' aria-label="Subir '+name+'">↑ Subir</button><button type="button" class="light" data-point-down="'+i+'" '+(i===points.length-1?'disabled':'')+' aria-label="Bajar '+name+'">↓ Bajar</button><button type="button" class="light" data-point-edit="'+i+'">Editar</button><button type="button" class="light" data-point-to-library="'+i+'">Guardar en Mis lugares</button><button type="button" class="light" data-point-move="'+i+'">Mover en mapa</button><button type="button" class="light" data-point-delete="'+i+'">Eliminar</button></div>':'')+'</li>';
 }).join('')+'</ol>':(activeRoute?'<p class="small">No hay puntos cercanos ni añadidos a este tramo.</p>':'<p class="small">Todavía no hay puntos guardados.</p>');
 if(activeRoute){const others=sortedWaypointEntries(points).filter(x=>!visiblePoints.has(x.i));$('pointList').insertAdjacentHTML('beforeend','<p class="small">Se muestran puntos asociados y sugeridos a menos de 200 m del trazado.</p>'+(owns(selectedMapTrip)&&others.length?'<details><summary>Ver otros puntos del viaje ('+others.length+')</summary><p class="small">Añadir un punto prepara el recálculo de la ruta para pasar por él. Revisa el trazado antes de guardarlo.</p>'+others.map(({p,i})=>'<p>'+esc(p.nombre||'Punto')+' <button class="light" type="button" data-route-add-point="'+i+'">Añadir al tramo</button></p>').join('')+'</details>':''));}
 drawDraft();
 if(fit){if(mapLayer.getLayers().length)travelMap.fitBounds(mapLayer.getBounds(),{padding:[22,22],maxZoom:14});else travelMap.setView([40,-3],5)}
}
document.addEventListener('click',e=>{const button=e.target.closest('[data-route-select]');if(!button||!selectedMapTrip)return;if(routeEdit){editRouteStatus('Termina o cancela la edición antes de seleccionar otro tramo.');return}const i=Number(button.dataset.routeSelect),routes=selectedMapTrip.data.rutas||[];if(!Number.isInteger(i)||i<0||i>=routes.length)return;selectedRouteIndex=selectedRouteIndex===i?null:i;drawMap(false)});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-route-add-point]');if(!button||routeEditBusy)return;
 const trip=getSelected(),index=Number(button.dataset.routeAddPoint),routeIndex=selectedRouteIndex;if(!owns(trip)||!trip.data.waypoints?.[index]||routeIndex===null)return;
 if(!routeEdit){document.querySelector('[data-route-edit="'+routeIndex+'"]')?.click()}
 if(routeEdit?.mode==='edit'&&routeEdit.index===routeIndex){routeEdit.target=null;insertRouteStop(index);$('routeEditPanel').scrollIntoView({behavior:'smooth',block:'nearest'})}
});
document.addEventListener('change',e=>{const value=e.target.dataset.routeVisible;if(value===undefined||!selectedMapTrip)return;const i=Number(value);if(!Number.isInteger(i))return;if(e.target.checked)hiddenRoutes.delete(i);else hiddenRoutes.add(i);drawMap(false)});
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-route-delete]');if(!button)return;
 const trip=getSelected(),i=Number(button.dataset.routeDelete),routes=trip?.data.rutas;
 if(!trip||!owns(trip)||trip.id!==selectedMapTrip?.id||!Array.isArray(routes)||!Number.isInteger(i)||i<0||i>=routes.length)return;
 if(routeEdit){$('routeEditStatus').textContent='Termina o cancela la edición antes de eliminar un tramo.';return}
 const route=routes[i],name=route.nombre||'Tramo '+(i+1);
 if(!confirm('¿Eliminar el tramo «'+name+'» de este viaje? Los puntos de interés se conservan.'))return;
 button.disabled=true;
 try{await saveTravel(trip,{...trip.data,rutas:routes.filter((_,n)=>n!==i)});hiddenRoutes.clear();if(chosenId===trip.id){selectedRouteIndex=null;selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Tramo eliminado.'}}
 catch(error){$('mapInfo').textContent=error.message;button.disabled=false}
});
document.addEventListener('click',e=>{const b=e.target.closest('[data-point]');if(!b||!travelMap||!selectedMapTrip)return;const i=Number(b.dataset.point),p=selectedMapTrip.data.waypoints?.[i];if(!p)return;selectedPointIndex=selectedPointIndex===i?null:i;drawMap(false);if(selectedPointIndex!==null)travelMap.setView([p.lat,p.lon],14)});
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-point-up],[data-point-down]');if(!button)return;if(routeEdit){editRouteStatus('Termina o cancela la edición antes de ordenar los puntos del viaje.');return}
 const trip=getSelected(),up=button.dataset.pointUp!==undefined,i=Number(up?button.dataset.pointUp:button.dataset.pointDown),points=trip?.data.waypoints,k=up?i-1:i+1;
 if(!owns(trip)||trip.id!==selectedMapTrip?.id||!Array.isArray(points)||!Number.isInteger(i)||i<0||i>=points.length||k<0||k>=points.length||selectedPointIndex!==i)return;
 const ordered=points.slice();[ordered[i],ordered[k]]=[ordered[k],ordered[i]];button.disabled=true;
 try{await saveTravel(trip,{...trip.data,waypoints:ordered});if(chosenId===trip.id){selectedPointIndex=k;selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Orden actualizado.'}}
 catch(error){$('mapInfo').textContent=error.message;button.disabled=false}
});


let mapCreateMode='',draftPoints=[],draftLabels=[],draftEndpoint=null,calculatedRoute=null,requestSerial=0,movingPointIndex=-1,waypointDraft=null;
function cancelDraft(){mapCreateMode='';draftPoints=[];draftLabels=[];draftEndpoint=null;calculatedRoute=null;movingPointIndex=-1;requestSerial++;if($('routeCreator'))$('routeCreator').hidden=true;if($('orsKey'))$('orsKey').value=''}
function drawDraft(){if(!mapLayer)return;for(const [i,p] of draftPoints.entries())L.circleMarker(p,{radius:6,color:'#242426',fillColor:'#fff',fillOpacity:1}).bindTooltip(i===0?'Origen A':i===draftPoints.length-1?'Destino B':'Parada '+i).addTo(mapLayer);const coords=calculatedRoute||draftPoints;if(coords.length>1)L.polyline(coords,{color:'#242426',weight:3,dashArray:calculatedRoute?'':'6 6'}).addTo(mapLayer)}
function draftStatus(s){$('draftStatus').textContent=s}
function onMapCreateClick(e){
 if(libraryMapActive||placesPanel.isPickingPlace())return;
 if(!selectedMapTrip||selectedMapTrip.id!==chosenId||!owns(selectedMapTrip))return;
 if(routeEdit?.mode==='split'){splitRouteAt(e.latlng);return}
 if(mapCreateMode==='route-edit-trace'&&routeEdit?.mode==='edit'){
  if(routeEditBusy)return;
  const stops=routeEdit.stops;
  if(stops.length>=50){editRouteStatus('Máximo 50 puntos por tramo. Divide el tramo si necesitas añadir más.');return}
  stops.splice(stops.length-1,0,{lat:e.latlng.lat,lon:e.latlng.lng,label:'Punto de trazado'});
  routeStopChanged();
  return;
 }
 if((mapCreateMode==='route-edit-point'||mapCreateMode==='route-edit-pick-existing')&&routeEdit?.mode==='edit'){mapCreateMode='';openWaypointEditor({lat:e.latlng.lat,lon:e.latlng.lng},null);waypointDraft.routeTarget=routeEdit.target;waypointDraft.routeTripId=routeEdit.tripId;return}
 if(mapCreateMode==='point'){mapCreateMode='';openWaypointEditor({lat:e.latlng.lat,lon:e.latlng.lng},null);return}
 if(mapCreateMode==='move'){const trip=getSelected(),index=movingPointIndex,points=trip.data.waypoints||[];mapCreateMode='';movingPointIndex=-1;if(!points[index])return;saveTravel(trip,{...trip.data,waypoints:points.map((p,i)=>i===index?{...p,lat:e.latlng.lat,lon:e.latlng.lng}:p)}).then(()=>{if(chosenId===trip.id){selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Ubicación actualizada.'}}).catch(x=>$('mapInfo').textContent=x.message);return}
 if(mapCreateMode==='route')addDraftStop([e.latlng.lat,e.latlng.lng],'Punto seleccionado en el mapa')
}

const orsStorageKey='au_ido_ors_key',vehicleWeightStorageKey='au_ido_vehicle_mma_t';
function restoreVehicleWeight(){try{const stored=localStorage.getItem(vehicleWeightStorageKey),n=Number(stored);if(stored&&Number.isFinite(n)&&n>0&&n<=50){$('vehicleWeight').value=stored;$('routeEditWeight').value=stored}}catch{}}
function rememberVehicleWeight(source,commit){
 const value=$(source).value.trim(),other=source==='vehicleWeight'?'routeEditWeight':'vehicleWeight',n=Number(value);
 if(value&&Number.isFinite(n)&&n>0&&n<=50){$(other).value=value;try{localStorage.setItem(vehicleWeightStorageKey,value)}catch{const message='No se puede recordar la MMA en este navegador.';if(source==='routeEditWeight')editRouteStatus(message);else draftStatus(message)}}
 else if(commit){$(other).value='';try{localStorage.removeItem(vehicleWeightStorageKey)}catch{}}
}
for(const id of ['vehicleWeight','routeEditWeight']){ $(id).addEventListener('input',()=>rememberVehicleWeight(id,false));$(id).addEventListener('change',()=>rememberVehicleWeight(id,true)) }
restoreVehicleWeight();
const orsRememberPrefKey='au_ido_ors_remember';
function restoreOrsKey(){
 try{const remember=localStorage.getItem(orsRememberPrefKey)!=='false',key=remember?(localStorage.getItem(orsStorageKey)||''):'';$('rememberOrsKey').checked=remember;$('routeEditRemember').checked=remember;$('orsKey').value=key;$('routeEditKey').value=key}
 catch{$('rememberOrsKey').checked=false;$('routeEditRemember').checked=false}
}
function updateRememberedOrsKey(source,checkbox){
 const checked=$(checkbox).checked,otherCheckbox=checkbox==='rememberOrsKey'?'routeEditRemember':'rememberOrsKey',otherInput=source==='orsKey'?'routeEditKey':'orsKey',key=$(source).value.trim();
 $(otherCheckbox).checked=checked;$(otherInput).value=key;
 try{localStorage.setItem(orsRememberPrefKey,String(checked));if(checked&&key)localStorage.setItem(orsStorageKey,key);else localStorage.removeItem(orsStorageKey);return true}
 catch{if(source==='routeEditKey')editRouteStatus('No se puede recordar la clave en este navegador.');else draftStatus('No se puede recordar la clave en este navegador.');return false}
}
for(const [input,checkbox] of [['orsKey','rememberOrsKey'],['routeEditKey','routeEditRemember']]){
 $(checkbox).onchange=()=>updateRememberedOrsKey(input,checkbox);
 $(input).addEventListener('input',()=>{if($(checkbox).checked)updateRememberedOrsKey(input,checkbox)});
 $(input).addEventListener('change',()=>{if($(checkbox).checked)updateRememberedOrsKey(input,checkbox)});
}

$('ors-config-open').onclick=async()=>{const dialog=$('ors-config');$('ors-config-status').textContent='';$('ors-account-key').value='';dialog.showModal();try{const exists=await auth.api('/rest/v1/rpc/au_ido_ors_existe',{method:'POST',body:'{}'});$('ors-config-status').textContent=exists?'Tu cuenta tiene una clave guardada.':'Todavía no tienes una clave guardada en tu cuenta.'}catch(e){$('ors-config-status').textContent='No se ha podido consultar la configuración: '+e.message}};
$('ors-config-close').onclick=()=>$('ors-config').close();
$('ors-config-save').onclick=async()=>{const field=$('ors-account-key'),key=field.value.trim();if(!key){$('ors-config-status').textContent='Introduce tu clave.';return}try{await auth.api('/rest/v1/rpc/au_ido_ors_guardar',{method:'POST',body:JSON.stringify({clave:key})});field.value='';try{localStorage.removeItem(orsStorageKey)}catch{}$('orsKey').value='';$('routeEditKey').value='';$('ors-config-status').textContent='Clave guardada en tu cuenta.'}catch(e){$('ors-config-status').textContent=e.message}};
$('ors-config-delete').onclick=async()=>{if(!confirm('¿Eliminar la clave guardada en tu cuenta?'))return;try{await auth.api('/rest/v1/rpc/au_ido_ors_borrar',{method:'POST',body:'{}'});$('ors-config-status').textContent='Clave eliminada de tu cuenta.'}catch(e){$('ors-config-status').textContent=e.message}};
async function requestRoadRoute(key,body){
 if(key)return fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson',{method:'POST',headers:{Authorization:key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await auth.api('/functions/v1/ors-route',{method:'POST',body:JSON.stringify(body)});
 return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
}

function editRouteStatus(message){$('routeEditStatus').textContent=message;const panel=$('routeMapStatus');panel.textContent=message;panel.hidden=!routeEdit||routeEdit.mode!=='edit'}
async function recalculateEditedSection(edit,index,indices,newPoint){
 if(routeEdit!==edit||edit.mode!=='edit')return;
 if(routeEditBusy){editRouteStatus('Espera a que termine el cálculo actual.');drawMap(false);return}
 if(!edit.manualTrace)edit.recalculated=false;
 $('routeEditSave').disabled=false;
 const key=$('routeEditKey').value.trim(),number=id=>Number($(id).value),length=number('routeEditLength'),width=number('routeEditWidth'),height=number('routeEditHeight'),weight=number('routeEditWeight');
 if($('routeEditRemember').checked)updateRememberedOrsKey('routeEditKey','routeEditRemember');
 if(!(length>0&&length<=30&&width>0&&width<=5&&height>0&&height<=6&&weight>0&&weight<=50)){editRouteStatus('Comprueba las dimensiones e introduce la MMA de la ficha técnica.');drawMap(false);return}
 const stops=edit.stops.map(p=>[p.lat,p.lon]);if(stops.length>50){editRouteStatus('Máximo 50 puntos por ruta.');return}
 if(stops.length<2)return;
 const avoid=[];if($('routeEditAvoidTolls').checked)avoid.push('tollways');if($('routeEditAvoidFerries').checked)avoid.push('ferries');
 const body={coordinates:stops.map(p=>[p[1],p[0]]),options:{vehicle_type:'hgv',profile_params:{restrictions:{length,width,height,weight}},...(avoid.length?{avoid_features:avoid}:{})}};
 mapCreateMode='';routeEditBusy=true;$('routeEditSave').disabled=true;editRouteStatus('Recalculando el tramo completo por carretera…');
 try{
  const response=await (key?fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson',{method:'POST',headers:{Authorization:key,'Content-Type':'application/json'},body:JSON.stringify(body)}):requestRoadRoute('',body));
  if(!response.ok){let message='No se ha podido recalcular la ruta (HTTP '+response.status+').';try{const data=await response.json();if(data?.error?.message)message+=' '+data.error.message}catch{}throw Error(message)}
  const data=await response.json(),line=data.features?.[0]?.geometry;
  if(line?.type!=='LineString'||!Array.isArray(line.coordinates)||line.coordinates.length<2)throw Error('El servicio no ha devuelto una carretera válida. Prueba más cerca de una vía.');
  let raw=line.coordinates.map(p=>[Number(p[1]),Number(p[0])]);
  if(raw.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>90||Math.abs(p[1])>180))throw Error('El servicio ha devuelto coordenadas no válidas.');
  const step=Math.max(1,Math.ceil(raw.length/4000)),part=raw.filter((p,i)=>i%step===0||i===raw.length-1);
  if(routeEdit!==edit)return;
  edit.coords=part;edit.manualTrace=false;edit.straightFallback=false;edit.recalculated=true;
  editRouteStatus('Tramo completo recalculado por carretera. Revisa el recorrido y pulsa Guardar trazado. Las restricciones pueden estar incompletas.');
 }catch(error){
  if(routeEdit!==edit)return;
  const detail=error?.message||'No se ha podido conectar con el planificador.';
  if(edit.manualTrace){
   edit.recalculated=true;
   editRouteStatus('Puedes guardar tu trazado manual. '+detail);
   return;
  }
  if(JSON.stringify(edit.stops)===edit.originalStops){
   editRouteStatus('Se conserva el trazado anterior. '+detail);
   return;
  }
  edit.coords=stops;edit.straightFallback=true;edit.recalculated=true;
  editRouteStatus('Las paradas modificadas se han unido con líneas rectas. Revisa el mapa antes de guardar. '+detail);
 }
 finally{routeEditBusy=false;$('routeEditSave').disabled=false;$('routeEditCalculate').disabled=false;if(routeEdit===edit)drawMap(false)}
}

function pickRoutePlace(edit){
 const target=edit.target;
 const action=target===0?'el origen':target===edit.stops.length-1?'el destino':Number.isInteger(target)?'la parada '+target:'una parada intermedia';
 drawMap(false);
 editRouteStatus('Elige '+action+' en el mapa o búscalo en Mis lugares.');
 void placesPanel.openPlanner(async place=>{
  const trip=getSelected();
  if(routeEdit!==edit||edit.target!==target||routeEditBusy||trip?.id!==edit.tripId)throw Error('La edición del tramo ha cambiado.');
  if(!Number.isInteger(edit.target)&&edit.stops.length>=50)throw Error('Máximo 50 puntos por ruta.');
  let index=(trip.data.waypoints||[]).findIndex(point=>placesPanel.samePlace(point,place));
  if(index<0){
   await placesPanel.addPlacesToTrip(trip,[place]);
   if(routeEdit!==edit||edit.target!==target||routeEditBusy||getSelected()?.id!==trip.id)return;
   index=(getSelected().data.waypoints||[]).findIndex(point=>placesPanel.samePlace(point,place));
  }
  if(index<0)throw Error('No se ha podido localizar el punto en el viaje.');
  insertRouteStop(index);
 });
}
$('routeEditAddExisting').onclick=()=>{
 if(routeEdit?.mode!=='edit'||routeEditBusy)return;
 routeEdit.target=null;
 mapCreateMode='route-edit-add-existing';
 pickRoutePlace(routeEdit);
};
$('routeEditAddMap').onclick=()=>{if(routeEdit?.mode!=='edit'||routeEditBusy)return;placesPanel.closeRoutePicker();mapCreateMode='route-edit-point';editRouteStatus('Pulsa en el mapa para crear el waypoint. Marca «Añadir a este viaje» para usarlo como parada.')};
$('routeEditStops').addEventListener('click',e=>{
 const button=e.target.closest('[data-stop-up],[data-stop-down],[data-stop-remove],[data-stop-target]'),edit=routeEdit;if(!button||!edit||edit.mode!=='edit'||routeEditBusy)return;
 const key=['stopUp','stopDown','stopRemove','stopTarget'].find(k=>button.dataset[k]!==undefined),i=Number(button.dataset[key]),last=edit.stops.length-1;if(!Number.isInteger(i)||i<0||i>last)return;
 if(key==='stopTarget'){edit.target=i;mapCreateMode='route-edit-pick-existing';pickRoutePlace(edit);return}
 if(i===0||i===last)return;
 mapCreateMode='';if(key==='stopRemove')edit.stops.splice(i,1);
 else {const k=i+(key==='stopUp'?-1:1);if(k<=0||k>=last)return;[edit.stops[i],edit.stops[k]]=[edit.stops[k],edit.stops[i]]}
 edit.target=null;routeStopChanged();
});
$('routeEditSuggestions').addEventListener('click',e=>{const b=e.target.closest('[data-stop-suggest]');if(!b||!routeEdit||routeEditBusy)return;insertRouteStop(Number(b.dataset.stopSuggest))});

for(const id of ['routeEditLength','routeEditWidth','routeEditHeight','routeEditWeight','routeEditAvoidTolls','routeEditAvoidFerries'])$(id).addEventListener('input',()=>{if(routeEdit?.mode==='edit'&&routeEdit.recalculated&&!routeEdit.manualTrace){routeEdit.recalculated=false;$('routeEditSave').disabled=false;editRouteStatus('Has cambiado los ajustes. Pulsa Actualizar ruta por carretera antes de guardar.')}});
$('routeEditTrace').onclick=()=>{
 if(routeEdit?.mode!=='edit'||routeEditBusy)return;
 const tracing=mapCreateMode==='route-edit-trace';
 if(!tracing&&!routeEdit.manualTrace&&!confirm('¿Trazar este tramo a mano? El recorrido se dibujará pasando por las paradas actuales y los puntos que marques.'))return;
 routeEdit.target=null;
 routeEdit.manualTrace=true;
 routeEdit.straightFallback=false;
 mapCreateMode=tracing?'':'route-edit-trace';
 routeStopChanged();
};
$('routeEditCalculate').onclick=()=>{if(routeEdit?.mode==='edit'&&!routeEditBusy){$('routeEditCalculate').disabled=true;recalculateEditedSection(routeEdit,null,[],null).finally(()=>{$('routeEditCalculate').disabled=false;$('routeEditSave').disabled=false})}};
$('routeEditCancel').onclick=()=>{placesPanel.closeRoutePicker();mapCreateMode='';routeEdit=null;$('routeEditPanel').hidden=true;$('routeMapStatus').hidden=true;drawMap(false)};
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-route-edit],[data-route-split]');if(!b||routeEditBusy)return;
 const trip=getSelected(),isEdit=b.dataset.routeEdit!==undefined,index=Number(isEdit?b.dataset.routeEdit:b.dataset.routeSplit),route=trip?.data.rutas?.[index];
 if(!owns(trip)||trip.id!==selectedMapTrip?.id||!route||!Array.isArray(route.coords)||route.coords.length<2)return;
 if(routeEdit&&!confirm('¿Descartar la edición del tramo que tienes abierta?'))return;
 if(isEdit)placesPanel.closePlanner();
 cancelDraft();routeEdit={mode:isEdit?'edit':'split',tripId:trip.id,index,source:JSON.stringify(route),coords:route.coords.map(p=>[...p]),straightFallback:route.straightFallback,manualTrace:route.manualTrace,referenceCoords:route.coords.map(p=>[...p]),stops:isEdit?initialRouteStops(route,trip.data.waypoints||[]):[],target:null};hiddenRoutes.delete(index);$('routeEditPanel').hidden=false;$('routeEditSave').hidden=!isEdit;$('routeEditSave').disabled=false;$('routeEditCalculate').hidden=!isEdit;$('routeMapStatus').hidden=!isEdit;$('routeEditRoadSettings').hidden=!isEdit;$('routeEditStopControls').hidden=!isEdit;if(isEdit){$('routeEditDay').innerHTML=dateOptions(tripDates(trip.data),route.fecha);$('routeEditType').value=routeType(route.tipo);$('routeEditName').value=route.nombre||'Tramo '+(index+1);routeEdit.originalStops=JSON.stringify(routeEdit.stops);restoreOrsKey();for(const [target,source] of [['routeEditLength','vehicleLength'],['routeEditWidth','vehicleWidth'],['routeEditHeight','vehicleHeight'],['routeEditWeight','vehicleWeight']])$(target).value=$(source).value;for(const [target,source] of [['routeEditAvoidTolls','avoidTolls'],['routeEditAvoidFerries','avoidFerries']])$(target).checked=$(source).checked}
 editRouteStatus(isEdit?'Añade o cambia los puntos en orden. Introduce la clave y la MMA y actualiza la ruta por carretera.':'Pulsa sobre el trazado del tramo para elegir el punto de división.');drawMap(false);
 if(isEdit&&$('mapPanel').classList.contains('map-expanded'))$('mapSidebar').scrollTop=0;
});
$('routeEditSave').onclick=async()=>{
 const edit=routeEdit;
 let trip=getSelected();
 if(routeEditBusy||!edit||edit.mode!=='edit'||!owns(trip)||trip.id!==edit.tripId)return;
 const name=$('routeEditName').value.trim(),tipo=routeType($('routeEditType').value);
 if(!name){editRouteStatus('Escribe un nombre para el tramo.');$('routeEditName').focus();return}
 const original=trip.data.rutas?.[edit.index],fecha=$('routeEditDay').value||undefined;
 if(JSON.stringify(original)!==edit.source){editRouteStatus('El tramo ha cambiado. Cancela y vuelve a abrirlo para editarlo.');return}
 if(fecha&&fecha!==original.fecha&&!tripDates(trip.data).includes(fecha)){editRouteStatus('Selecciona un día comprendido en las fechas del viaje.');return}
 if(!edit.recalculated&&JSON.stringify(edit.stops)!==edit.originalStops){
  if(!confirm('¿Quieres recalcular por carretera y guardar este tramo? Si no se encuentra carretera, podrás revisar el trazado antes de guardarlo.'))return;
  $('routeEditCalculate').disabled=true;
  try{await recalculateEditedSection(edit,null,[],null)}
  finally{$('routeEditCalculate').disabled=false}
  if(routeEdit!==edit||!edit.recalculated||edit.straightFallback||edit.manualTrace)return;
  trip=getSelected();
  if(!owns(trip)||trip.id!==edit.tripId||JSON.stringify(trip.data.rutas?.[edit.index])!==edit.source){
   editRouteStatus('El tramo ha cambiado. Cancela y vuelve a abrirlo para editarlo.');
   return;
  }
 }
 routeEditBusy=true;
 $('routeEditSave').disabled=true;
 editRouteStatus('Guardando el tramo…');
 try{
  let data=trip.data;
  if(edit.recalculated){
   const chosen=new Set(edit.stops.map(p=>p.pointIndex).filter(Number.isInteger));
   const points=(data.waypoints||[]).map((p,i)=>chosen.has(i)&&!p.routePointId?{...p,routePointId:crypto.randomUUID()}:p);
   const routeStops=edit.stops.map(p=>({lat:p.lat,lon:p.lon,label:p.label,pointId:points[p.pointIndex]?.routePointId||null}));
   const waypointIds=[...chosen].map(i=>points[i]?.routePointId).filter(Boolean);
   const routes=data.rutas.map((route,i)=>i===edit.index?{...route,nombre:name,tipo,fecha,coords:edit.coords.map(p=>[...p]),straightFallback:edit.straightFallback,manualTrace:edit.manualTrace,waypointIds,routeStops}:route);
   data={...data,waypoints:points,rutas:routes};
  }else if(name!==(original.nombre||'Tramo '+(edit.index+1))||tipo!==routeType(original.tipo)||fecha!==(original.fecha||undefined)){
   data={...data,rutas:data.rutas.map((route,i)=>i===edit.index?{...route,nombre:name,tipo,fecha}:route)};
  }
  if(data!==trip.data)await saveTravel(trip,data);
  placesPanel.closeRoutePicker();
  mapCreateMode='';
  routeEdit=null;
  $('routeEditPanel').hidden=true;
  $('routeMapStatus').hidden=true;
  selectedMapTrip=getSelected();
  drawMap(false);
  $('mapInfo').textContent+=data===trip.data?' No había cambios que guardar.':' Tramo guardado.';
 }catch(error){editRouteStatus('No se ha podido guardar el tramo. '+error.message)}
 finally{routeEditBusy=false;$('routeEditSave').disabled=false}
};
function splitGeometry(coords,click,map){
 const p=map.latLngToLayerPoint(click);let best=null;
 for(let i=0;i<coords.length-1;i++){const a=map.latLngToLayerPoint(coords[i]),b=map.latLngToLayerPoint(coords[i+1]),dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;if(!len)continue;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len)),x=a.x+t*dx,y=a.y+t*dy,d=Math.hypot(p.x-x,p.y-y);if(!best||d<best.d)best={i,t,x,y,d}}
 if(!best||best.d>25)return null;const cut=map.layerPointToLatLng([best.x,best.y]),point=[cut.lat,cut.lng],i=best.i,t=best.t;
 const first=t<1e-9?coords.slice(0,i+1):t>1-1e-9?coords.slice(0,i+2):[...coords.slice(0,i+1),point];
 const second=t<1e-9?coords.slice(i):t>1-1e-9?coords.slice(i+1):[point,...coords.slice(i+1)];
 return first.length<2||second.length<2?null:[first.map(p=>[...p]),second.map(p=>[...p])]
}
async function splitRouteAt(latlng){
 const trip=getSelected(),edit=routeEdit;if(routeEditBusy||!edit||edit.mode!=='split'||!owns(trip)||trip.id!==edit.tripId)return;
 const original=trip.data.rutas?.[edit.index];if(JSON.stringify(original)!==edit.source){$('routeEditStatus').textContent='El tramo ha cambiado. Cancela y vuelve a abrirlo para dividirlo.';return}const parts=original&&splitGeometry(edit.coords,latlng,travelMap);
 if(!parts){$('routeEditStatus').textContent='Pulsa cerca de la línea del tramo, en un punto intermedio.';return}
 if(!confirm('¿Dividir este tramo en dos? Se conservará el recorrido completo.'))return;
 const routes=trip.data.rutas.slice(),name=original.nombre||'Tramo',ids=Array.isArray(original.waypointIds)?original.waypointIds:[],assigned=ids.map(id=>(trip.data.waypoints||[]).find(p=>p.routePointId===id)).filter(Boolean),ids1=assigned.filter(p=>pointAlongRoute(p,parts[0]).distance<=pointAlongRoute(p,parts[1]).distance).map(p=>p.routePointId),ids2=assigned.filter(p=>pointAlongRoute(p,parts[1]).distance<pointAlongRoute(p,parts[0]).distance).map(p=>p.routePointId);const {routeStops:discardStops,...originalParts}=original;routes.splice(edit.index,1,{...originalParts,nombre:name+' · 1',coords:parts[0],waypointIds:ids1},{...originalParts,nombre:name+' · 2',coords:parts[1],waypointIds:ids2});routeEditBusy=true;
 try{await saveTravel(trip,{...trip.data,rutas:routes});routeEdit=null;$('routeEditPanel').hidden=true;$('routeMapStatus').hidden=true;hiddenRoutes.clear();selectedRouteIndex=null;selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Tramo dividido.'}
 catch(error){$('routeEditStatus').textContent=error.message}finally{routeEditBusy=false}
}

$('createWaypoint').onclick=()=>{if(!owns(getSelected()))return;if(routeEdit&&!confirm('¿Descartar la edición del tramo que tienes abierta?'))return;if(routeEdit){routeEdit=null;$('routeEditPanel').hidden=true;$('routeMapStatus').hidden=true;drawMap(false)}$('waypointMethod').dataset.destination='trip';$('waypointMethodError').textContent='';$('waypointMethod').showModal()};
$('waypointMethodCancel').onclick=()=>$('waypointMethod').close();
$('waypointFromMap').onclick=()=>{
 if($('waypointMethod').dataset.destination==='library'){
  if(!window.L){$('waypointMethodError').textContent='No se ha podido cargar el mapa. Puedes introducir las coordenadas.';return}
  $('waypointMethod').close();
  placesPanel.pickPlaceOnMap();
  return;
 }
 if(!owns(getSelected()))return;$('waypointMethod').close();cancelDraft();mapCreateMode='point';$('mapInfo').textContent='Pulsa en el mapa donde quieras crear el punto.'};
function googlePoint(value){
 const pair=/^\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*$/;
 let match=value.match(pair),nombre='';
 if(!match){
  let url;
  try{url=new URL(value)}catch{throw Error('Pega un enlace de Google Maps o las coordenadas en formato latitud, longitud.')}
  const host=url.hostname;
  if(url.protocol!=='https:'||url.username||url.password||!/^(?:(?:www|maps)\.)?google\.(?:com|es)$|^maps\.app\.goo\.gl$|^goo\.gl$/.test(host))throw Error('Introduce un enlace HTTPS de Google Maps.');
  if(/\/maps\/dir(?:\/|$)/.test(url.pathname))throw Error('Abre el lugar en Google Maps y copia su enlace.');
  for(const key of ['query','q','ll']){
   match=(url.searchParams.get(key)||'').match(pair);
   if(match)break;
  }
  match ||= url.pathname.match(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)/);
  if(!match)throw Error('Este enlace no incluye coordenadas del lugar. Mantén pulsado el punto en Google Maps y copia su latitud y longitud.');
  const slug=url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1];
  if(slug)try{nombre=decodeURIComponent(slug.replace(/\+/g,' ')).slice(0,120)}catch{}
 }
 const lat=Number(match[1]),lon=Number(match[2]);
 if(Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Las coordenadas están fuera de rango.');
 return {lat,lon,nombre};
}
$('waypointFromGoogle').onclick=()=>{
 const destination=$('waypointMethod').dataset.destination;
 if(destination!=='library'&&!owns(getSelected()))return;
 $('googlePointDialog').dataset.destination=destination;
 $('waypointMethod').close();
 $('googlePointForm').reset();
 $('googlePointError').textContent='';
 $('googlePointDialog').showModal();
};
$('googlePointCancel').onclick=()=>$('googlePointDialog').close();
$('googlePointForm').onsubmit=e=>{
 e.preventDefault();
 try{
  const point=googlePoint($('googlePointInput').value.trim());
  $('googlePointDialog').close();
  if($('googlePointDialog').dataset.destination==='library'){placesPanel.openPlaceEditor(point);return}
  cancelDraft();
  openWaypointEditor(point,null);
 }catch(error){$('googlePointError').textContent=error.message}
};
$('waypointFromCoords').onclick=()=>{
 if($('waypointMethod').dataset.destination==='library'){
  $('waypointMethod').close();
  placesPanel.openPlaceEditor(null);
  return;
 }
 if(!owns(getSelected()))return;$('waypointMethod').close();cancelDraft();openWaypointEditor(null,null)};
$('createRoute').onclick=()=>{if(!owns(getSelected()))return;if(routeEdit&&!confirm('¿Descartar la edición del tramo que tienes abierta?'))return;cancelDraft();if(routeEdit){routeEdit=null;$('routeEditPanel').hidden=true}mapCreateMode='route';$('routeCreator').hidden=false;restoreOrsKey();$('draftRouteName').value='';$('draftRouteType').value='vehiculo';$('draftRouteMode').value='road';$('roadSettings').hidden=false;$('vehicleWeight').required=true;$('draftCalculate').hidden=false;refreshSavedStops();renderDraftStops();draftStatus('Selecciona el origen A en el mapa o en la lista.');drawMap(false);if($('mapPanel').classList.contains('map-expanded'))$('routeCreator').scrollIntoView({block:'start'});else $('mapInfo').textContent='Selecciona A y B en el mapa; los controles de ruta están debajo.'};
$('draftRouteMode').onchange=()=>{calculatedRoute=null;requestSerial++;const road=$('draftRouteMode').value==='road';$('roadSettings').hidden=!road;$('vehicleWeight').required=road;$('draftCalculate').hidden=!road;draftStatus(road?'Selecciona origen, destino y paradas; después pulsa Crear ruta por carretera.':'El trazado manual une los puntos con líneas rectas.');drawMap(false)};
$('draftUndo').onclick=()=>{if(!draftPoints.length)return;const i=draftPoints.length>2?draftPoints.length-2:draftPoints.length-1;draftPoints.splice(i,1);draftLabels.splice(i,1);calculatedRoute=null;requestSerial++;renderDraftStops();draftStatus(draftPoints.length+' puntos marcados.');drawMap(false)};
$('draftCancel').onclick=()=>{cancelDraft();drawMap(false);$('mapInfo').textContent='Creación cancelada.'};
for(const id of ['vehicleLength','vehicleWidth','vehicleHeight','vehicleWeight','avoidTolls','avoidFerries'])$(id).addEventListener('input',()=>{if(calculatedRoute){calculatedRoute=null;draftStatus('Has cambiado los ajustes. Vuelve a calcular la ruta.');drawMap(false)}requestSerial++});
$('draftCalculate').onclick=async()=>{
 const trip=getSelected(),serial=++requestSerial;if(!owns(trip)||mapCreateMode!=='route')return;
 if(draftPoints.length<2){draftStatus('Marca al menos dos puntos.');return}
 const key=$('orsKey').value.trim();
 if($('rememberOrsKey').checked)updateRememberedOrsKey('orsKey','rememberOrsKey');
 const number=id=>Number($(id).value),length=number('vehicleLength'),width=number('vehicleWidth'),height=number('vehicleHeight'),weight=number('vehicleWeight');
 if(!(length>0&&length<=30&&width>0&&width<=5&&height>0&&height<=6&&weight>0&&weight<=50)){draftStatus('Comprueba las dimensiones e introduce la MMA que aparece en la ficha técnica.');return}
 const points=draftPoints.map(p=>[p[1],p[0]]),avoid=[];if($('avoidTolls').checked)avoid.push('tollways');if($('avoidFerries').checked)avoid.push('ferries');
 const body={coordinates:points,options:{vehicle_type:'hgv',profile_params:{restrictions:{length,width,height,weight}},...(avoid.length?{avoid_features:avoid}:{})}};
 $('draftCalculate').disabled=true;draftStatus('Calculando por carretera…');
 try{
  const response=await (key?fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson',{method:'POST',headers:{Authorization:key,'Content-Type':'application/json'},body:JSON.stringify(body)}):requestRoadRoute('',body));
  if(!response.ok){let message='No se ha podido calcular la ruta (HTTP '+response.status+').';try{const err=await response.json();if(err?.error?.message)message+=' '+err.error.message}catch{}throw Error(message)}
  const data=await response.json();if(serial!==requestSerial||chosenId!==trip.id||mapCreateMode!=='route')return;
  const line=data.features?.[0]?.geometry;if(line?.type!=='LineString'||!Array.isArray(line.coordinates)||line.coordinates.length<2)throw Error('El servicio no ha devuelto un trazado válido. Comprueba que los puntos estén junto a una carretera.');
  let raw=line.coordinates.map(p=>[Number(p[1]),Number(p[0])]);if(raw.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>90||Math.abs(p[1])>180))throw Error('El servicio ha devuelto coordenadas no válidas.');
  const step=Math.max(1,Math.ceil(raw.length/4000));calculatedRoute=raw.filter((p,i)=>i%step===0||i===raw.length-1);drawMap(false);
  const metres=data.features?.[0]?.properties?.summary?.distance;draftStatus('Ruta calculada'+(Number.isFinite(metres)?' · '+(metres/1000).toFixed(1)+' km':'')+'. Revisa el recorrido y pulsa Guardar tramo. Las restricciones pueden estar incompletas.');
 }catch(e){if(serial===requestSerial)draftStatus(e.message)}finally{$('draftCalculate').disabled=false}
};
$('draftSave').onclick=async()=>{
 const trip=getSelected();if(!owns(trip)||mapCreateMode!=='route')return;const name=$('draftRouteName').value.trim();if(!name){draftStatus('Escribe un nombre para el tramo.');return}if(draftPoints.length<2){draftStatus('Marca al menos dos puntos.');return}
 const road=$('draftRouteMode').value==='road';if(road&&!calculatedRoute){draftStatus('Pulsa primero Crear ruta por carretera y después Guarda el tramo.');return}
 const route={nombre:name,tipo:routeType($('draftRouteType').value),coords:(road?calculatedRoute:draftPoints).map(p=>[...p])};
 $('draftSave').disabled=true;try{await saveTravel(trip,{...trip.data,rutas:[...(trip.data.rutas||[]),route]});cancelDraft();if(chosenId===trip.id){selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Tramo guardado.'}}catch(e){draftStatus(e.message)}finally{$('draftSave').disabled=false}
};

function refreshSavedStops(){
 const points=getSelected()?.data.waypoints||[];
 $('savedStopSelect').innerHTML='<option value="">Selecciona un waypoint</option>'+sortedWaypointEntries(points).map(({p,i})=>'<option value="'+i+'">'+waypointIcons[waypointIconName(p)]+' '+esc(p.nombre)+'</option>').join('');
}
function renderDraftStops(){
 draftEndpoint=null;
 const rows=draftLabels.map((label,i)=>{
  const last=i===draftLabels.length-1,endpoint=i===0?'origin':last?'destination':'',role=i===0?'Origen A':last?'Destino B':'Parada '+i;
  const change=endpoint?'<button type="button" class="light" data-draft-endpoint="'+endpoint+'" aria-label="Cambiar '+role+'">Cambiar</button> ':'';
  return '<li><strong>'+role+'</strong> · '+esc(label)+' '+change+
   '<button type="button" class="light" data-draft-up="'+i+'" '+(i===0?'disabled':'')+' aria-label="Subir '+role+'">↑</button> '+
   '<button type="button" class="light" data-draft-down="'+i+'" '+(last?'disabled':'')+' aria-label="Bajar '+role+'">↓</button> '+
   '<button type="button" class="light" data-draft-remove="'+i+'" aria-label="Quitar '+role+'">Quitar</button></li>';
 });
 if(!draftLabels.length)rows.push('<li><strong>Origen A</strong> · <button type="button" class="light" data-draft-endpoint="origin">Seleccionar origen</button></li>');
 if(draftLabels.length<2)rows.push('<li><strong>Destino B</strong> · <button type="button" class="light" data-draft-endpoint="destination" '+(!draftLabels.length?'disabled':'')+'>Seleccionar destino</button></li>');
 $('draftStopList').innerHTML=rows.join('');
}
$('draftStopList').addEventListener('click',e=>{
 const button=e.target.closest('[data-draft-endpoint]');
 if(!button||button.disabled||mapCreateMode!=='route')return;
 draftEndpoint=button.dataset.draftEndpoint;
 draftStatus(draftEndpoint==='origin'?'Selecciona el origen A en el mapa o en la lista.':'Selecciona el destino B en el mapa o en la lista.');
});
function addDraftStop(coords,label){
 if(mapCreateMode!=='route'||!owns(getSelected()))return;
 const replacing=draftEndpoint==='origin'?draftPoints.length>0:draftEndpoint==='destination'&&draftPoints.length>1;
 if(!replacing&&draftPoints.length>=50){draftStatus('Máximo 50 puntos por ruta.');return}
 const i=draftEndpoint==='origin'?0:draftEndpoint==='destination'?Math.max(1,draftPoints.length-1):draftPoints.length<2?draftPoints.length:draftPoints.length-1;
 draftPoints.splice(i,replacing?1:0,coords);draftLabels.splice(i,replacing?1:0,label||'Punto seleccionado');calculatedRoute=null;requestSerial++;renderDraftStops();draftStatus(draftPoints.length===1?'Origen A seleccionado. Selecciona el destino B.':draftPoints.length===2?'Origen y destino seleccionados. Añade paradas o pulsa Crear ruta por carretera.':(draftPoints.length-2)+' paradas intermedias. Pulsa Crear ruta por carretera.');drawMap(false)
}
$('addSavedStop').onclick=()=>{const value=$('savedStopSelect').value;if(value===''){draftStatus('Selecciona primero un waypoint.');return}const point=(getSelected()?.data.waypoints||[])[Number(value)];if(point)addDraftStop([point.lat,point.lon],point.nombre)};
function openWaypointEditor(coords,index){
 const trip=getSelected();if(!owns(trip)||trip.id!==selectedMapTrip?.id)return;
 const point=index===null?null:(trip.data.waypoints||[])[index];if(index!==null&&!point)return;
 waypointDraft={tripId:trip.id,index,coords,source:point?JSON.stringify(point):null};$('waypointAddToTripLabel').hidden=!!point;$('waypointAddToTrip').checked=false;$('waypointTitle').textContent=point?'Editar punto':'Crear punto';$('waypointName').value=point?.nombre||coords?.nombre||'';$('waypointLat').value=String(point?.lat??coords?.lat??'');$('waypointLon').value=String(point?.lon??coords?.lon??'');$('waypointDescription').value=point?.descripcion||'';$('waypointIcon').value=waypointIconName(point);$('waypointError').textContent='';$('waypointMove').hidden=!point;$('waypointDelete').hidden=!point;waypointDraft.initial=waypointFields();$('waypointEditor').showModal();$('waypointName').focus();
}

$('unlink-trip-places').onclick=async e=>{
 const button=e.currentTarget,trip=getSelected();
 const points=trip?.data.waypoints||[];
 if(button.disabled||!owns(trip)||!points.length)return;
 if(routeEdit||mapCreateMode){
  $('mapInfo').textContent='Termina o cancela la edición del mapa antes de quitar los puntos.';
  return;
 }
 if(!confirm('¿Quitar los '+points.length+' puntos de «'+trip.data.nombre+'»? Se conservarán en Mis lugares y mantendrás el trazado de los tramos.'))return;
 button.disabled=true;
 try{
  await placesPanel.preserveTripPlaces(points);
  const routes=(trip.data.rutas||[]).map(route=>{
   if(!route.waypointIds?.length&&!route.routeStops?.some(stop=>stop.pointId))return route;
   const routeStops=initialRouteStops(route,points).map(({lat,lon,label})=>({lat,lon,label}));
   return {...route,waypointIds:[],routeStops};
  });
  const saved=await saveTravel(trip,{...trip.data,waypoints:[],rutas:routes});
  if(chosenId===trip.id){
   placesPanel.closePlanner();
   selectedMapTrip=saved;
   selectedPointIndex=null;
   drawMap();
   $('mapInfo').textContent+=' Los '+points.length+' puntos quedan en Mis lugares.';
  }
 }catch(error){
  if(chosenId===trip.id)$('mapInfo').textContent='No se han desvinculado los puntos. '+error.message;
 }finally{button.disabled=false}
};
function waypointFields(){return JSON.stringify(['waypointName','waypointLat','waypointLon','waypointDescription','waypointIcon'].map(id=>$(id).value))}
function currentWaypointDraft(){
 const draft=waypointDraft,trip=getSelected(),point=draft?.index!==null?trip?.data.waypoints?.[draft?.index]:null;
 if(!draft||!owns(trip)||trip.id!==draft.tripId||trip.id!==selectedMapTrip?.id||!point||JSON.stringify(point)!==draft.source){$('waypointError').textContent='El punto ha cambiado o ya no está disponible. Cierra y vuelve a abrir su ficha.';return null}
 return {draft,trip,point};
}
$('waypointMove').onclick=()=>{
 const current=currentWaypointDraft();if(!current)return;
 if(waypointFields()!==current.draft.initial&&!confirm('Los cambios de esta ficha no se han guardado. ¿Quieres descartarlos y mover el punto?'))return;
 if(routeEdit&&!confirm('¿Descartar la edición del tramo que tienes abierta?'))return;
 const index=current.draft.index;$('waypointEditor').close();cancelDraft();if(routeEdit){routeEdit=null;$('routeEditPanel').hidden=true;$('routeMapStatus').hidden=true;drawMap(false)}mapCreateMode='move';movingPointIndex=index;$('mapInfo').textContent='Pulsa en el mapa la nueva ubicación del punto.';
};
$('waypointDelete').onclick=async()=>{
 const current=currentWaypointDraft();if(!current)return;
 if(!confirm('¿Eliminar el punto «'+current.point.nombre+'» de este viaje?'))return;
 const ids=['waypointSave','waypointMove','waypointDelete','waypointCancel'];ids.forEach(id=>$(id).disabled=true);
 try{const points=current.trip.data.waypoints.filter((_,i)=>i!==current.draft.index);await saveTravel(current.trip,{...current.trip.data,waypoints:points});$('waypointEditor').close();if(chosenId===current.trip.id){selectedPointIndex=null;selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Punto eliminado.'}}
 catch(error){$('waypointError').textContent=error.message}finally{ids.forEach(id=>$(id).disabled=false)}
};

$('waypointCancel').onclick=()=>$('waypointEditor').close();
$('waypointEditor').addEventListener('close',()=>{waypointDraft=null});
$('waypointForm').onsubmit=async e=>{
 e.preventDefault();const draft=waypointDraft,trip=getSelected(),name=$('waypointName').value.trim(),description=$('waypointDescription').value.trim();
 if(!draft||!owns(trip)||draft.tripId!==trip.id){$('waypointError').textContent='El viaje ha cambiado. Vuelve a abrir el punto.';return}
 if(!name||name.length>120||description.length>500){$('waypointError').textContent='Revisa el nombre y la descripción.';return}
 const decimal=id=>{const value=$(id).value.trim().replace(',','.');return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?Number(value):NaN},lat=decimal('waypointLat'),lon=decimal('waypointLon');
 if(!Number.isFinite(lat)||lat < -90||lat > 90||!Number.isFinite(lon)||lon < -180||lon > 180){$('waypointError').textContent='Introduce una latitud entre -90 y 90 y una longitud entre -180 y 180, en grados decimales.';return}
 const icon=Object.prototype.hasOwnProperty.call(waypointIcons,$('waypointIcon').value)?$('waypointIcon').value:'punto',points=trip.data.waypoints||[];
 if(draft.index!==null&&!points[draft.index]){$('waypointError').textContent='El punto ya no está disponible.';return}
 const point={nombre:name,descripcion:description,icono:icon,lat,lon};
 $('waypointSave').disabled=true;$('waypointMove').disabled=true;$('waypointDelete').disabled=true;$('waypointCancel').disabled=true;try{
  const adding=draft.index===null&&$('waypointAddToTrip').checked;
  let updated=points;
  if(draft.index===null){
   const place=await placesPanel.ensurePlace(point);
   if(adding){
    const existing=points.findIndex(p=>placesPanel.samePlace(p,place));
    if(existing>=0){
     if(draft.routeTripId&&routeEdit?.tripId===trip.id){routeEdit.target=draft.routeTarget;insertRouteStop(existing)}
     $('waypointEditor').close();$('mapInfo').textContent='El lugar ya está en este viaje.';return;
    }
    updated=[...points,{...point,placeId:place.id,...(draft.routeTripId?{routePointId:crypto.randomUUID()}: {})}];
   }
  }else updated=points.map((p,i)=>i===draft.index?{...p,...point}:p);
  if(updated!==points)await saveTravel(trip,{...trip.data,waypoints:updated});
  const routeTarget=draft.routeTarget,routeTripId=draft.routeTripId;$('waypointEditor').close();if(chosenId===trip.id){selectedMapTrip=getSelected();if(adding&&routeTripId===trip.id&&routeEdit?.mode==='edit'&&routeEdit.tripId===trip.id){routeEdit.target=routeTarget;insertRouteStop(updated.length-1)}drawMap(false);$('mapInfo').textContent+=draft.index===null&&!adding?' Lugar guardado en Mis lugares.':' Punto guardado.'}}catch(x){$('waypointError').textContent=x.message}finally{$('waypointSave').disabled=false;$('waypointMove').disabled=false;$('waypointDelete').disabled=false;$('waypointCancel').disabled=false}
};
document.addEventListener('click',async e=>{
 const moveStop=e.target.closest('[data-draft-up],[data-draft-down]');if(moveStop){const up=moveStop.dataset.draftUp!==undefined,i=Number(up?moveStop.dataset.draftUp:moveStop.dataset.draftDown),k=up?i-1:i+1;if(mapCreateMode==='route'&&Number.isInteger(i)&&i>=0&&k>=0&&i<draftPoints.length&&k<draftPoints.length){[draftPoints[i],draftPoints[k]]=[draftPoints[k],draftPoints[i]];[draftLabels[i],draftLabels[k]]=[draftLabels[k],draftLabels[i]];calculatedRoute=null;requestSerial++;renderDraftStops();draftStatus('Orden actualizado. Vuelve a crear la ruta.');drawMap(false)}return}
 const remove=e.target.closest('[data-draft-remove]');if(remove){const i=Number(remove.dataset.draftRemove);if(mapCreateMode==='route'&&Number.isInteger(i)&&i>=0&&i<draftPoints.length){draftPoints.splice(i,1);draftLabels.splice(i,1);calculatedRoute=null;requestSerial++;renderDraftStops();draftStatus(draftPoints.length+' puntos marcados.');drawMap(false)}return}
 const move=e.target.closest('[data-point-move]');if(move){if(routeEdit){editRouteStatus('Termina o cancela la edición antes de mover el waypoint.');return}const trip=getSelected(),i=Number(move.dataset.pointMove);if(owns(trip)&&trip.id===selectedMapTrip?.id&&Number.isInteger(i)&&(trip.data.waypoints||[])[i]){cancelDraft();mapCreateMode='move';movingPointIndex=i;$('mapInfo').textContent='Pulsa en el mapa la nueva ubicación del punto.'}return}
 const button=e.target.closest('[data-point-edit],[data-point-delete]');if(!button)return;if(routeEdit){editRouteStatus('Termina o cancela la edición antes de modificar el waypoint.');return}const trip=getSelected();if(!owns(trip)||trip.id!==selectedMapTrip?.id)return;
 const editing=button.dataset.pointEdit!==undefined,index=Number(editing?button.dataset.pointEdit:button.dataset.pointDelete),points=trip.data.waypoints||[];
 if(!Number.isInteger(index)||index<0||index>=points.length)return;
 if(editing){openWaypointEditor(null,index);return}
 if(!confirm('¿Eliminar el punto «'+points[index].nombre+'» de este viaje?'))return;
 button.disabled=true;try{await saveTravel(trip,{...trip.data,waypoints:points.filter((_,i)=>i!==index)});if(chosenId===trip.id){selectedPointIndex=null;selectedMapTrip=getSelected();drawMap(false);$('mapInfo').textContent+=' Punto actualizado.'}}catch(x){$('mapInfo').textContent=x.message;button.disabled=false}
});
$('exportMapGpx').onclick=()=>{
 const trip=getSelected();if(!trip)return;const routes=trip.data.rutas||[],points=trip.data.waypoints||[];if(!routes.length&&!points.length){$('mapInfo').textContent='No hay rutas ni puntos que descargar.';return}
 const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 let gpx='<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="AU Ido Viajes" xmlns="http://www.topografix.com/GPX/1/1">\n';
 for(const p of points)gpx+='<wpt lat="'+p.lat+'" lon="'+p.lon+'"><name>'+xml(p.nombre)+'</name>'+(p.descripcion?'<desc>'+xml(p.descripcion)+'</desc>':'')+'<sym>'+xml(waypointIconName(p))+'</sym></wpt>\n';
 for(const route of routes)gpx+='<trk><name>'+xml(route.nombre)+'</name><trkseg>'+route.coords.map(p=>'<trkpt lat="'+p[0]+'" lon="'+p[1]+'"></trkpt>').join('')+'</trkseg></trk>\n';
 gpx+='</gpx>';const url=URL.createObjectURL(new Blob([gpx],{type:'application/gpx+xml'})),a=document.createElement('a');a.href=url;a.download='AU-Ido-rutas.gpx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};


function parsePointKml(text){
 const xml=new DOMParser().parseFromString(text,'application/xml');
 if(xml.querySelector('parsererror')||xml.documentElement.localName!=='kml')throw Error('El archivo KML no es válido.');
 const placemarks=Array.from(xml.getElementsByTagNameNS('*','Placemark')),points=[];
 for(const mark of placemarks){
  const direct=name=>Array.from(mark.children).find(e=>e.localName===name)?.textContent?.trim()||'';
  const name=(direct('name')||'Punto').slice(0,120),description=direct('description').slice(0,500);
  for(const point of mark.getElementsByTagNameNS('*','Point')){
   const coordinate=point.getElementsByTagNameNS('*','coordinates')[0]?.textContent?.trim().split(/\s+/)[0]||'',values=coordinate.split(',');
   if(values.length<2||!values[0].trim()||!values[1].trim())continue;
   const lon=Number(values[0]),lat=Number(values[1]);
   if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)points.push({lat,lon,nombre:name,descripcion:description,icono:'punto'});
  }
 }
 return points;
}
async function kmzPoints(file){
 if(!window.JSZip)throw Error('No se ha podido cargar el lector de archivos KMZ. Recarga la página e inténtalo de nuevo.');
 let zip;try{zip=await JSZip.loadAsync(await file.arrayBuffer())}catch{throw Error('El archivo KMZ no es válido.')}
 const entries=Object.values(zip.files).filter(e=>!e.dir&&/\.kml$/i.test(e.name));
 if(!entries.length)throw Error('El archivo KMZ no contiene ningún documento KML.');
 if(entries.length>20)throw Error('El archivo KMZ contiene demasiados documentos KML.');
 let size=0,points=[];
 for(const entry of entries){
  const length=entry._data?.uncompressedSize;if(!Number.isSafeInteger(length)||length<0)throw Error('No se puede comprobar el tamaño del contenido KMZ.');
  size+=length;if(size>10*1024*1024)throw Error('Los documentos KML del KMZ superan 10 MB.');
  const data=await entry.async('uint8array');if(data.length!==length)throw Error('El contenido del KMZ no es válido.');
  points.push(...parsePointKml(new TextDecoder('utf-8').decode(data)));if(points.length>3000)throw Error('El archivo contiene más de 3000 puntos.');
 }
 return points;
}
$('importGpx').onclick=()=>{
 $('gpxImportType').value='';
 $('gpxImportDialog').showModal();
};
$('gpxImportCancel').onclick=()=>$('gpxImportDialog').close();
$('gpxChooseFile').onclick=()=>{
 $('gpxImportDialog').close();
 $('gpxFile').click();
};
$('gpxFile').onchange=async e=>{
 try{
  const f=e.target.files[0],trip=getSelected();if(!f)return;if(!owns(trip)||trip.id!==selectedMapTrip?.id)throw Error('Solo el propietario puede importar archivos.');
  if(f.size>10*1024*1024)throw Error('El archivo supera 10 MB.');
  const ext=f.name.toLowerCase().split('.').pop(),tipo=routeType($('gpxImportType').value);let points=[],routes=[];
  if(ext==='kmz')points=await kmzPoints(f);
  else if(ext==='kml')points=parsePointKml(await f.text());
  else if(ext==='gpx'){
   const xml=new DOMParser().parseFromString(await f.text(),'application/xml');if(xml.querySelector('parsererror')||xml.documentElement.localName!=='gpx')throw Error('El archivo GPX no es válido.');
   const all=Array.from(xml.getElementsByTagNameNS('*','trkseg')),rte=Array.from(xml.getElementsByTagNameNS('*','rte'));
   function position(n){let lat=Number(n.getAttribute('lat')),lon=Number(n.getAttribute('lon'));return n.hasAttribute('lat')&&n.hasAttribute('lon')&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?[lat,lon]:null}
   let routeNodes=all.map(n=>Array.from(n.getElementsByTagNameNS('*','trkpt'))).concat(rte.map(n=>Array.from(n.getElementsByTagNameNS('*','rtept'))));
   let coords=routeNodes.map(nodes=>nodes.map(position).filter(Boolean)).filter(v=>v.length>1);
   points=Array.from(xml.getElementsByTagNameNS('*','wpt')).map(n=>{let c=position(n),name=n.getElementsByTagNameNS('*','name')[0]?.textContent?.trim()||'Punto';return c?{lat:c[0],lon:c[1],nombre:name.slice(0,120),descripcion:(n.getElementsByTagNameNS('*','desc')[0]?.textContent||'').trim().slice(0,500),icono:waypointIconName({icono:(n.getElementsByTagNameNS('*','sym')[0]?.textContent||'').trim()})}:null}).filter(Boolean);
   let count=coords.reduce((n,v)=>n+v.length,0),step=Math.max(1,Math.ceil(count/4000));routes=coords.map((c,i)=>({nombre:f.name+' · '+(i+1),tipo,coords:c.filter((x,k)=>k%step===0||k===c.length-1)}));
  }else throw Error('Selecciona un archivo GPX, KML o KMZ.');
  if(!routes.length&&!points.length)throw Error(ext==='gpx'?'El archivo no contiene rutas ni puntos válidos.':'El archivo no contiene puntos de interés válidos.');
  if(getSelected()?.id!==trip.id||selectedMapTrip?.id!==trip.id)throw Error('Has cambiado de viaje. Vuelve a seleccionar el archivo.');
  if(routes.length){
   await saveTravel(trip,{...trip.data,rutas:[...(trip.data.rutas||[]),...routes]});
   if(chosenId===trip.id){selectedMapTrip=getSelected();drawMap();$('mapInfo').textContent+=' Tramos importados: '+routes.length+'.'}
  }
  if(points.length)await placesPanel.previewImport(points,{status:$('mapInfo')});
 }catch(x){$('mapInfo').textContent=x.message}finally{e.target.value=''}
};
$('backup').onclick=()=>{try{if(!account)throw Error('Inicia sesión primero.');downloadJson(makeTravelBackup(rows,userId()),'AU-Ido-viajes-'+new Date().toISOString().slice(0,10)+'.json');msg('Copia descargada de tus viajes propios, con rutas y puntos. Los permisos no se incluyen.')}catch(e){msg(e.message)}};
$('restore').onclick=()=>$('restoreFile').click();
$('restoreFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>20*1024*1024)throw Error('La copia supera 20 MB.');let value=JSON.parse(await file.text());if(value.format==='au-ido-backup-v1')value=value.viajes;validateTravelBackup(value);const newRows=travelRestoreRows(value,rows,userId(),()=>crypto.randomUUID());if(!newRows.length){msg('Todos los viajes de esta copia ya están presentes.');return}if(!confirm('Se recuperarán '+newRows.length+' viajes como privados en tu cuenta. No se sobrescriben los actuales ni se recuperan permisos. ¿Continuar?'))return;let restored=0;try{for(const record of newRows){await api('au_ido_viajes_privados',{method:'POST',body:JSON.stringify(record)});restored++}}catch(error){throw Error('Se recuperaron '+restored+' de '+newRows.length+' viajes. '+error.message+' Puedes volver a importar para continuar sin duplicados.')}await load();msg(restored+' viajes recuperados como privados. Revisa sus datos antes de compartirlos.')}catch(error){await load();msg(error.message)}finally{e.target.value=''}};

mountAreas({rows:()=>rows,owns,saveTravel,ensurePlace:p=>placesPanel.ensurePlace(p),samePlace:(a,b)=>placesPanel.samePlace(a,b),onTripChanged:()=>{if(chosenId){selectedMapTrip=getSelected();drawMap(false)}}});
const placesPanel=mountPlaces({api,account:()=>account,rows:()=>rows,getTrip:getSelected,owns,saveTravel,kmzPoints,parsePointKml,getMap:()=>travelMap,attachLibraryMap,detachLibraryMap,waypointIcons,onTripChanged:()=>{if(chosenId){selectedMapTrip=getSelected();drawMap(false)}}});
const diary=mountDiary({getTrip:getSelected,owns,saveTravel,streetMapTiles,routeColor});
const restaurants=mountRestaurants({rows:()=>rows,getTrip:getSelected,owns,saveTravel,getExpenses:()=>extra.expenses,refreshExpenses:loadDetailData,openTrip:async id=>{try{await openDetail(id);setTab('restaurantes')}catch(e){msg(e.message)}}});
load();
