import {mountHalta} from './halta.mjs?v=20261230-1';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
// Las coincidencias dudosas requieren una selección explícita. Las exactas no se duplican.
const importName=p=>String(p.nombre||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const genericImportName=s=>!s||/^(punto|waypoint|ubicacion|sin nombre)( \d+)?$/.test(s);
export function distanceMeters(a,b){
 const rad=Math.PI/180,dy=(b.lat-a.lat)*rad,dx=(b.lon-a.lon)*rad;
 const q=Math.sin(dy/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dx/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,q))));
}
function editDistanceAtMost(a,b,max){
 if(Math.abs(a.length-b.length)>max)return false;
 let prefix=0;while(prefix<a.length&&prefix<b.length&&a[prefix]===b[prefix])prefix++;
 let endA=a.length,endB=b.length;
 while(endA>prefix&&endB>prefix&&a[endA-1]===b[endB-1]){endA--;endB--}
 a=a.slice(prefix,endA);b=b.slice(prefix,endB);
 if(!a.length||!b.length)return Math.max(a.length,b.length)<=max;
 let prev=Array.from({length:b.length+1},(_,i)=>i),row=new Array(b.length+1);
 for(let i=1;i<=a.length;i++){
  const first=Math.max(1,i-max),last=Math.min(b.length,i+max);
  row[0]=i; if(first>1)row[first-1]=max+1; if(last<b.length)row[last+1]=max+1;
  let min=first===1?i:max+1;
  for(let k=first;k<=last;k++){row[k]=Math.min(row[k-1]+1,prev[k]+1,prev[k-1]+(a[i-1]===b[k-1]?0:1));min=Math.min(min,row[k])}
  if(min>max)return false;
  [prev,row]=[row,prev];
 }
 return prev[b.length]<=max;
}
function similarImportNames(a,b){
 if(genericImportName(a)||genericImportName(b))return false;
 if(a===b)return true;
 const short=a.length<=b.length?a:b,long=a.length<=b.length?b:a;
 if(short.length<5)return false;
 if(long.includes(short)&&short.length/long.length>=.65)return true;
 return editDistanceAtMost(short,long,short.length>=12?2:1);
}
export function reviewImport(points,known){
 const candidates=known.map(p=>({p,n:importName(p)}));
 const items=[];let duplicates=0;
 for(const p of points){
  const n=importName(p),matches=[];let exact=false,matchCount=0;
  for(const entry of candidates){
   const other=entry.p,distance=distanceMeters(p,other);
   if(n===entry.n&&distance<=15){exact=true;break}
   const close=distance<=50,similar=similarImportNames(n,entry.n);
   if(close||similar){
    matchCount++;
    if(matches.length<3||distance<matches[matches.length-1].distance){
     matches.push({place:other,distance,reason:close&&similar?'nombre y proximidad':close?'proximidad':'nombre similar'});
     matches.sort((a,b)=>a.distance-b.distance);
     if(matches.length>3)matches.pop();
    }
   }
  }
  if(exact){duplicates++;continue}
  matches.sort((a,b)=>a.distance-b.distance);
  items.push({p,matches,matchCount});
  candidates.push({p,n});
 }
 return {items,duplicates};
}
const pacaImported=p=>typeof p.descripcion==='string'&&/\bFuente:\s*La P\.A\.C\.A\.\s*·\s*código\s+\d+\b/i.test(p.descripcion);
function placeBatch(p){
 if(p.lote_id)return {id:p.lote_id,name:p.lote_nombre||'Importación',file:p.lote_archivo||''};
 if(pacaImported(p))return {id:'paca-legacy',name:'P.A.C.A. · Áreas AC',file:''};
 return null;
}
function batchColor(id){
 if(!id)return '#485563';
 let hash=0;for(const c of id)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 return 'hsl('+(hash%360)+' 75% 37%)';
}
export function mountPlaces({api,account,rows,getTrip,owns,saveTravel,kmzPoints,parsePointKml,getMap,attachLibraryMap,detachLibraryMap,waypointIcons,onTripChanged}){
 let places=[],pending=[],editing=null,tripSelection=[],importPoints=[],importFile='',importBatchId=null;
 const planner=$('place-planner');
 const waypointCategories=new Map(Array.from($('waypointIcon').options,option=>[
  option.value,option.textContent.replace(/^[^\p{L}]+/u,'').trim()
 ]));
 let planningTripId=null,plannerView=null,selectRoutePlace=null,addingPlaces=false,importStatus=null;
 const error=e=>$('places-status').textContent=typeof e==='string'?e:e.message;
 const normalizedName=p=>String(p.nombre||'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('es');
 const nearby=(a,b)=>Math.hypot((a.lat-b.lat)*111195,(a.lon-b.lon)*111195*Math.cos((a.lat+b.lat)*Math.PI/360))<=15;
 const samePlace=(a,b)=>Boolean((a.placeId&&a.placeId===b.id)||(b.placeId&&b.placeId===a.id)||(a.id&&a.id===b.id)||(normalizedName(a)===normalizedName(b)&&nearby(a,b)));
 const key=p=>String(p.nombre||'').trim().toLocaleLowerCase('es')+'|'+Number(p.lat).toFixed(5)+'|'+Number(p.lon).toFixed(5);
 function withPacaCategory(place){
  const hasDefaultCategory=!place.categoria||['otro','punto'].includes(normalizedName({nombre:place.categoria}));
  const defaultIcon=!place.icono||place.icono==='punto';
  const imported=typeof place.descripcion==='string'&&/\bFuente:\s*La P\.A\.C\.A\.\s*·\s*código\s+\d+\b/i.test(place.descripcion);
  const unedited=place.created_at&&place.updated_at&&Date.parse(place.created_at)===Date.parse(place.updated_at);
  return hasDefaultCategory&&defaultIcon&&imported&&unedited
   ?{...place,categoria:waypointCategories.get('autocaravana'),icono:'autocaravana'}
   :place;
 }
 async function fetchPlaces(){
  const loaded=[];
  for(let offset=0;;offset+=500){const batch=await api('au_ido_lugares?select=*&order=nombre,id&limit=500&offset='+offset);loaded.push(...batch);if(batch.length<500)break}
  places=loaded.map(withPacaCategory);
 }
 async function reload(){
  await fetchPlaces();
  render();
 }
 const placesDialog=$('places-dialog');
 const placesSidebar=$('places-sidebar'),sidebarHome=placesSidebar.parentElement,placesMenuButton=$('places-toggle-menu'),placesFullscreen=$('places-fullscreen');
 function resizePlacesMap(){requestAnimationFrame(()=>placesMap?.invalidateSize())}
 function setPlacesExpanded(expanded){
  placesDialog.classList.toggle('places-expanded',expanded);
  placesFullscreen.setAttribute('aria-pressed',String(expanded));
  placesFullscreen.textContent=expanded?'Salir de pantalla completa':'Pantalla completa';
  resizePlacesMap();
 }
 placesFullscreen.onclick=()=>setPlacesExpanded(!placesDialog.classList.contains('places-expanded'));
 placesMenuButton.onclick=()=>{
  placesSidebar.hidden=!placesSidebar.hidden;
  placesMenuButton.setAttribute('aria-expanded',String(!placesSidebar.hidden));
  placesMenuButton.textContent=placesSidebar.hidden?'Mostrar panel':'Ocultar panel';
  resizePlacesMap();
 };
 placesDialog.addEventListener('cancel',e=>{
  if(!placesDialog.classList.contains('places-expanded'))return;
  e.preventDefault();
  setPlacesExpanded(false);
 });
 let placesMap=null,placesLayer=null,contextRoutes=null;
 const placesMarkers=new Map(),displayedPlaces=new Map();
 const mapSelection=new Set();
 const addSelected=$("place-add-selected");
 function updateMapSelection(){
  addSelected.hidden=!!selectRoutePlace;
  addSelected.disabled=!mapSelection.size;
  addSelected.textContent=(planningTripId?'Añadir seleccionados a este viaje':'Añadir seleccionados a un viaje')+(mapSelection.size?' ('+mapSelection.size+')':'');
 }
 updateMapSelection();
 function placeVisitLabel(place){
  if(!place.visitado)return 'Pendiente';
  return 'Visitado'+(place.fecha_visita?' · '+esc(place.fecha_visita):'');
 }
 function placeMarker(place,layer,content){
  const icon=waypointIcons[place.icono]||waypointIcons[placeIcon(place.categoria)];
  const mark=place.visitado?'✓':'○',batch=placeBatch(place);
  return L.marker([place.lat,place.lon],{title:place.nombre,alt:place.nombre,zIndexOffset:1000,icon:L.divIcon({
   className:'',iconSize:[44,26],iconAnchor:[22,13],
   html:'<span style="display:inline-block;background:white;color:#1c242c;border:'+(batch?'3px':'1px')+' solid '+batchColor(batch?.id)+';border-radius:12px;padding:3px 5px;white-space:nowrap">'+icon+' '+mark+'</span>'
  })}).bindPopup(content).addTo(layer);
 }
 function render(event){
  if(!placesDialog.open&&!planningTripId)return;
  const tripField=$('places-filter-trip'),tripId=tripField.value;
  const trips=rows().filter(owns).sort((a,b)=>a.data.nombre.localeCompare(b.data.nombre,'es'));
  const trip=planningTripId?getTrip():trips.find(row=>String(row.id)===tripId);
  tripField.replaceChildren(new Option('Todos los viajes',''),...trips.map(row=>new Option(row.data.nombre,row.id)));
  tripField.hidden=!!planningTripId;
  tripField.value=trip&&!planningTripId?tripId:'';
  const tripPoints=trip?.data.waypoints||[];
  const source=plannerPlaces();
  const available=!trip||planningTripId?source:tripPoints.map(point=>{
   const linked=source.find(place=>samePlace(point,place));
   return {...linked,...point,id:linked?.id||null,categoria:linked?.categoria||waypointCategories.get(point.icono)||'Otro',visitado:linked?.visitado,fecha_visita:linked?.fecha_visita,sourceTrip:trip.data.nombre};
  });
  const search=$('places-search').value.trim().toLocaleLowerCase('es'),visited=$('places-filter-visited').value;
  const categoryField=$('places-filter-category'),category=categoryField.value;
  const categories=[...new Set(available.map(p=>p.categoria).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  categoryField.innerHTML='<option value="">Todas las categorías</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  categoryField.value=categories.includes(category)?category:'';
  const batchField=$('places-filter-batch'),selectedBatch=batchField.value;
  const batches=new Map(available.map(placeBatch).filter(Boolean).map(b=>[b.id,b]));
  batchField.replaceChildren(new Option('Todos los orígenes',''),new Option('Sin lote','manual'),...[...batches.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')).map(b=>new Option(b.name+(b.file?' · '+b.file:''),b.id)));
  batchField.value=selectedBatch==='manual'||batches.has(selectedBatch)?selectedBatch:'';
  const list=available.filter(p=>(!batchField.value||(placeBatch(p)?.id||'manual')===batchField.value)&&(!search||[p.nombre,p.categoria,p.descripcion,placeBatch(p)?.name].join(' ').toLocaleLowerCase('es').includes(search))&&(!categoryField.value||p.categoria===categoryField.value)&&(!visited||(visited==='si')===!!p.visitado));
  $('places-count').textContent=list.length+' de '+available.length+' lugares';
  placesLayer?.clearLayers();
  contextRoutes?.clearLayers();
  if(trip&&!planningTripId&&contextRoutes)for(const route of trip.data.rutas||[]){
   if(route.coords?.length>1)L.polyline(route.coords,{color:'#146b8c'}).bindTooltip(esc(route.nombre||'Tramo')).addTo(contextRoutes);
  }
  placesMarkers.clear();
  displayedPlaces.clear();
  for(const p of list){
   displayedPlaces.set(key(p),p);
   if(!placesLayer||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))continue;
   const id=esc(key(p)),name=esc(p.nombre);
   const related=p.sourceTrip||(p.id?rows().filter(t=>(t.data.waypoints||[]).some(w=>w.placeId===p.id)).map(t=>t.data.nombre).join(', '):'');
   const batch=placeBatch(p);
   const detail='<strong>'+name+'</strong><p>'+esc(p.categoria||'Otro')+' · '+placeVisitLabel(p)+'</p>'+
    (batch?'<p><span style="color:'+batchColor(batch.id)+'">●</span> Lote: '+esc(batch.name)+(batch.file?' · '+esc(batch.file):'')+'</p>':'')+(related?'<p>Viajes relacionados: '+esc(related)+'</p>':'')+(p.descripcion?'<p>'+esc(p.descripcion)+'</p>':'');
   const alreadyAdded=Boolean(planningTripId&&tripPoints.some(point=>samePlace(point,p)));
   const actions='<button type="button" class="light" data-place-edit="'+id+'">'+(p.id?'Editar':'Guardar en la colección')+'</button> '+
    (alreadyAdded&&!selectRoutePlace?'<small>Ya está en el viaje</small>':'<button type="button" class="light" data-place-add="'+id+'">'+(selectRoutePlace?'Usar en este tramo':planningTripId?'Añadir a este viaje':'Añadir a un viaje')+'</button>');
   const remove=p.id?'<button type="button" class="light" data-place-delete="'+id+'">Eliminar</button>':'';
   const popup=document.createElement('div');
   const placeKey=key(p);
   popup.innerHTML=detail+'<label><input type="checkbox"> Seleccionar para un viaje</label>'+
    '<div class="toolbar">'+actions+' '+remove+'</div>';
   const checkbox=popup.querySelector('input');
   checkbox.parentElement.hidden=!!selectRoutePlace;
   checkbox.disabled=alreadyAdded;
   checkbox.checked=mapSelection.has(placeKey);
   checkbox.addEventListener('change',()=>{
    if(checkbox.checked)mapSelection.add(placeKey);
    else mapSelection.delete(placeKey);
    updateMapSelection();
   });
   popup.dataset.placePopup=placeKey;
   if(planningTripId)popup.addEventListener('click',handlePlaceAction);
   placesMarkers.set(placeKey,placeMarker(p,placesLayer,popup));
  }
  if(placesMap&&(!planningTripId||(selectRoutePlace&&event?.target?.id==='places-search'&&search))){
   const bounds=L.latLngBounds(Array.from(placesMarkers.values(),marker=>marker.getLatLng()));
   contextRoutes?.eachLayer(layer=>bounds.extend(layer.getBounds()));
   if(bounds.isValid())placesMap.fitBounds(bounds,{padding:[24,24],maxZoom:15});
  }
 }

 function placeIcon(category){
  for(const [icon,label] of waypointCategories)if(label===category)return icon;
  const name=String(category||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/area.*(pago|€)/.test(name))return 'area_ac_pago';
  if(/autocaravana|pernocta|^area ac/.test(name))return 'autocaravana';
  if(/parking.*dia/.test(name))return 'parking_solo_dia';
  if(/parque natural/.test(name))return 'parque_natural';
  if(/camping/.test(name))return 'camping';
  if(/restaurante/.test(name))return 'restaurante';
  if(/mirador|naturaleza/.test(name))return 'naturaleza';
  if(/monumento|cultura/.test(name))return 'monumento';
  if(/ciudad/.test(name))return 'ciudad';
  if(/tienda/.test(name))return 'tienda';
  if(/puerto/.test(name))return 'puerto';
  return 'punto';
 }
 function plannerPlaces(){
  const byKey=new Map(places.map(place=>[key(place),place]));
  const libraryById=new Set(places.map(place=>place.id));
  const byName=new Map();
  for(const place of places){const name=normalizedName(place);if(!byName.has(name))byName.set(name,[]);byName.get(name).push(place)}
  for(const trip of rows().filter(owns)){
   for(const point of trip.data.waypoints||[]){
    if(!Number.isFinite(point.lat)||!Number.isFinite(point.lon))continue;
    const pointKey=key(point);
    const name=normalizedName(point),matches=byName.get(name)||[];
    if(byKey.has(pointKey)||libraryById.has(point.placeId)||matches.some(place=>nearby(place,point)))continue;
    const legacy={...point,id:null,categoria:point.categoria||waypointCategories.get(point.icono)||'Otro',sourceTrip:trip.data.nombre};
    byKey.set(pointKey,legacy);
    matches.push(legacy);
    byName.set(name,matches);
   }
  }
  return [...byKey.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
 }
 async function addPlacesToTrip(trip,selected){
  if(!owns(trip))throw Error('Selecciona un viaje propio.');
  const points=trip.data.waypoints||[];
  await fetchPlaces();
  const fresh=[];
  for(const place of selected){
   if(points.some(point=>samePlace(point,place))||fresh.some(point=>samePlace(point,place)))continue;
   const saved=await ensurePlace(place,false);
   fresh.push({lat:saved.lat,lon:saved.lon,nombre:saved.nombre,descripcion:saved.descripcion,icono:waypointIcons[place.icono]?place.icono:placeIcon(saved.categoria),placeId:saved.id});
  }
  if(!fresh.length)throw Error('Los lugares seleccionados ya están en el viaje.');
  await saveTravel(trip,{...trip.data,waypoints:[...points,...fresh]});
  onTripChanged();
  return fresh.length;
 }
 async function openPlanner(onRoutePlace=null){
  const trip=getTrip(),map=getMap();
  if(!owns(trip)||!map)return;
  if(planningTripId)closePlanner();
  selectRoutePlace=onRoutePlace;
  planningTripId=trip.id;
  plannerView={center:map.getCenter(),zoom:map.getZoom()};
  resetFilters();
  planner.hidden=false;
  planner.append(placesSidebar);
  placesSidebar.hidden=false;
  $('places-open-trip').setAttribute('aria-expanded','true');
  placesMap=map;
  placesLayer=L.layerGroup().addTo(map);
  error('Cargando Mis lugares…');
  try{await reload();if(planningTripId===trip.id)error(selectRoutePlace?'Busca un lugar o pulsa su marcador.':'')}
  catch(e){if(planningTripId===trip.id)error(e)}
 }
 $('places-open-trip').onclick=()=>planningTripId?closePlanner():openPlanner();
 function resetFilters(){
  for(const id of ['places-search','places-filter-trip','places-filter-category','places-filter-visited','places-filter-batch'])$(id).value='';
  mapSelection.clear();
  updateMapSelection();
 }
 function closePlanner(){
  if(!planningTripId)return;
  cancelPlacePick();
  placesLayer?.remove();
  placesLayer=null;
  placesMap?.closePopup();
  if(plannerView)placesMap?.setView(plannerView.center,plannerView.zoom,{animate:false});
  placesMap=null;
  plannerView=null;
  planningTripId=null;
  selectRoutePlace=null;
  planner.hidden=true;
  sidebarHome.prepend(placesSidebar);
  $('places-open-trip').setAttribute('aria-expanded','false');
  resetFilters();
 }
 $('planner-close').onclick=closePlanner;
 function editor(p){
  editing=p?.id||null;const f=$('place-form');f.reset();
  for(const name of ['nombre','descripcion','lat','lon','fecha_visita'])f.elements[name].value=p?.[name]??'';
  const category=f.elements.categoria;
  category.replaceChildren(...Array.from($('waypointIcon').options,option=>new Option(option.textContent,waypointCategories.get(option.value))));
  const current=p?.categoria||waypointCategories.get('punto');
  if(!Array.from(category.options).some(option=>option.value===current))category.add(new Option(current,current));
  category.value=current;
  f.elements.visitado.checked=!!p?.visitado;
  $('place-error').textContent='';
  $('place-edit-title').textContent=editing?'Editar lugar':'Nuevo lugar';$('place-editor').showModal();
 }
 async function savePlace(p){
  await fetchPlaces();
  if(places.some(place=>place.id!==editing&&samePlace(place,p)))throw Error('Este lugar ya existe en Mis lugares.');
  if(editing)await api('au_ido_lugares?id=eq.'+encodeURIComponent(editing),{method:'PATCH',body:JSON.stringify({...p,updated_at:new Date().toISOString()})});
  else await createPlace(p);
 }
 function placeRecord(p){
  return {nombre:p.nombre||'Punto',categoria:p.categoria||waypointCategories.get(p.icono)||'Otro',descripcion:p.descripcion||'',lat:p.lat,lon:p.lon,visitado:!!p.visitado,fecha_visita:p.visitado?p.fecha_visita||null:null};
 }
 async function createPlace(p){
  const [saved]=await api('au_ido_lugares',{method:'POST',body:JSON.stringify(placeRecord(p))});
  if(!saved?.id)throw Error('No se pudo confirmar el guardado del lugar.');
  places.push(saved);
  return saved;
 }
 async function preserveTripPlaces(points){
  await fetchPlaces();
  const known=places.slice(),fresh=[];
  for(const point of points){
   if(known.some(place=>samePlace(point,place)))continue;
   if(!Number.isFinite(point.lat)||!Number.isFinite(point.lon)||Math.abs(point.lat)>90||Math.abs(point.lon)>180)throw Error('Hay un punto con coordenadas no válidas. Revísalo antes de quitarlo del viaje.');
   const record=placeRecord(point);
   fresh.push(record);
   known.push(record);
  }
  for(let offset=0;offset<fresh.length;offset+=100){
   const batch=fresh.slice(offset,offset+100);
   const saved=await api('au_ido_lugares',{method:'POST',body:JSON.stringify(batch)});
   if(saved?.length!==batch.length)throw Error('No se pudo confirmar el guardado de todos los lugares.');
   places.push(...saved);
  }
 }
 async function ensurePlace(p,refresh=true){
  if(refresh)await fetchPlaces();
  return places.find(place=>place.id===p.id||samePlace(place,p))||await createPlace(p);
 }
 $('places-open').onclick=async()=>{
  if(placesDialog.open)return;
  closePlanner();
  resetFilters();
  placesSidebar.hidden=false;
  placesMenuButton.setAttribute('aria-expanded','true');
  placesMenuButton.textContent='Ocultar panel';
  error('');
  placesDialog.showModal();
  placesMap=attachLibraryMap($('places-map-host'));
  if(placesMap){
   placesMap.setView([40,-3],5);
   contextRoutes=L.layerGroup().addTo(placesMap);
   placesLayer=L.layerGroup().addTo(placesMap);
  }else error('No se ha podido cargar el mapa.');
  render();
  try{await reload()}catch(e){error(e)}
 };
 placesDialog.addEventListener('close',()=>{
  if(placesDialog.open)return;
  setPlacesExpanded(false);
  cancelPlacePick();
  placesMap?.closePopup();
  placesLayer?.remove();
  contextRoutes?.remove();
  contextRoutes=null;
  detachLibraryMap();
  placesMap=null;
  placesLayer=null;
  placesMarkers.clear();
  mapSelection.clear();
  updateMapSelection();
 });
 $('places-close').onclick=()=>$('places-dialog').close();
 for(const id of ['places-search','places-filter-trip','places-filter-category','places-filter-visited','places-filter-batch'])$(id).addEventListener('input',render);
 let pickHandler=null,pickMap=null;
 function cancelPlacePick(){
  if(!pickHandler)return;
  pickMap.off('click',pickHandler);
  pickHandler=null;
  pickMap=null;
  $('place-pick-map-cancel').hidden=true;
 }
 function pickPlaceOnMap(){
  const map=placesMap||getMap();
  if(!map){error('El mapa no está disponible.');return}
  cancelPlacePick();
  pickMap=map;
  $('place-pick-map-cancel').hidden=false;
  error('Pulsa en el mapa para situar el nuevo lugar.');
  pickHandler=({latlng})=>{
   const {lat,lng}=latlng.wrap();
   cancelPlacePick();
   error('');
   editor({lat,lon:lng});
  };
  map.on('click',pickHandler);
 }
 $('place-pick-map-cancel').onclick=()=>{cancelPlacePick();error('')};
 $('place-new').onclick=()=>{
  const selector=$('waypointMethod');
  selector.dataset.destination='library';
  $('waypointMethodError').textContent='';
  selector.showModal();
 };
 $('place-cancel').onclick=()=>$('place-editor').close();
 $('place-form').onsubmit=async e=>{e.preventDefault();try{
  const f=e.currentTarget,lat=Number(f.elements.lat.value),lon=Number(f.elements.lon.value),visitado=f.elements.visitado.checked;
  if(!f.elements.nombre.value.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Comprueba el nombre y las coordenadas.');
  await savePlace({nombre:f.elements.nombre.value.trim(),categoria:f.elements.categoria.value.trim()||'Otro',descripcion:f.elements.descripcion.value.trim(),lat,lon,visitado,fecha_visita:visitado&&f.elements.fecha_visita.value||null});
  $('place-editor').close();await reload();error('Lugar guardado.');
 }catch(x){$('place-error').textContent=x.message}};
 async function handlePlaceAction(e){
  const button=e.target.closest('[data-place-edit],[data-place-add],[data-place-delete]');
  if(!button)return;
  const selection=button.dataset.placeEdit||button.dataset.placeAdd||button.dataset.placeDelete;
  const place=displayedPlaces.get(selection)||plannerPlaces().find(p=>key(p)===selection);
  if(!place)return;
  try{
   if(button.dataset.placeEdit){editor(place);return}
   if(button.dataset.placeDelete){
    if(!place.id||!confirm('¿Eliminar este lugar de tu colección? Los puntos de los viajes no se eliminarán.'))return;
    await api('au_ido_lugares?id=eq.'+encodeURIComponent(place.id),{method:'DELETE'});
    mapSelection.delete(selection);
    updateMapSelection();
    await reload();error('Lugar eliminado.');return;
   }
   if(selectRoutePlace){
    if(addingPlaces)return;
    addingPlaces=true;
    try{await selectRoutePlace(place)}finally{addingPlaces=false}
    return;
   }
   if(planningTripId){await addToCurrentTrip([place]);return}
   const trips=rows().filter(owns);
   if(!trips.length)throw Error('Necesitas un viaje propio para añadir este lugar.');
   $('place-trip').innerHTML=trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.nombre)+'</option>').join('');
   tripSelection=[place];
   $('place-trip-error').textContent='';
   $('place-trip-dialog').showModal();
  }catch(x){error(x)}
 }
 placesDialog.addEventListener('click',handlePlaceAction);
 async function addToCurrentTrip(selected){
  if(addingPlaces)return;
  addingPlaces=true;
  const trip=getTrip();
  try{
   if(trip?.id!==planningTripId)throw Error('El viaje seleccionado ha cambiado.');
   const count=await addPlacesToTrip(trip,selected);
   for(const place of selected)mapSelection.delete(key(place));
   updateMapSelection();
   render();
   error(count+' lugar(es) añadido(s) al viaje.');
  }finally{addingPlaces=false}
 }
 $('place-trip-cancel').onclick=()=>$('place-trip-dialog').close();
 $('place-add-selected').onclick=async()=>{try{
  const candidates=new Map([...plannerPlaces().map(place=>[key(place),place]),...displayedPlaces]);
  const ids=[...mapSelection].filter(id=>candidates.has(id));
  if(!ids.length)throw Error('Selecciona al menos un lugar.');
  if(planningTripId){await addToCurrentTrip(ids.map(id=>candidates.get(id)));return}
  const trips=rows().filter(owns);if(!trips.length)throw Error('Necesitas un viaje propio para añadir lugares.');
  $('place-trip').innerHTML=trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.nombre)+'</option>').join('');
  tripSelection=ids.map(id=>candidates.get(id));$('place-trip-error').textContent='';$('place-trip-dialog').showModal();
 }catch(x){error(x)}};
 $('place-trip-add').onclick=async()=>{try{
  const trip=rows().find(x=>x.id===$('place-trip').value);if(!owns(trip))throw Error('Selecciona un viaje propio.');
  const count=await addPlacesToTrip(trip,tripSelection);
  for(const place of tripSelection)mapSelection.delete(key(place));
  updateMapSelection();
  $('place-trip-dialog').close();error(count+' lugar(es) añadido(s) al viaje. Puedes incorporarlos a un tramo desde el mapa.');await reload();
 }catch(x){$('place-trip-error').textContent=x.message}};
 $('place-import').onclick=()=>$('place-file').click();
 $('place-file').onchange=async e=>{try{
  const file=e.target.files[0];if(!file)return;if(file.size>10*1024*1024)throw Error('El archivo supera 10 MB.');
  let ext=file.name.toLowerCase().split('.').pop(),points=[];
  if(ext==='kmz')points=await kmzPoints(file);
  else if(ext==='kml')points=parsePointKml(await file.text());
  else if(ext==='gpx'){
   const xml=new DOMParser().parseFromString(await file.text(),'application/xml');if(xml.querySelector('parsererror')||xml.documentElement.localName!=='gpx')throw Error('El archivo GPX no es válido.');
   points=Array.from(xml.getElementsByTagNameNS('*','wpt')).map(n=>({lat:Number(n.getAttribute('lat')),lon:Number(n.getAttribute('lon')),nombre:(n.getElementsByTagNameNS('*','name')[0]?.textContent?.trim()||'Punto').slice(0,120),descripcion:(n.getElementsByTagNameNS('*','desc')[0]?.textContent||'').trim().slice(0,5000),icono:n.getElementsByTagNameNS('*','sym')[0]?.textContent?.trim(),valid:n.hasAttribute('lat')&&n.hasAttribute('lon')})).filter(p=>p.valid&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180);
  }else throw Error('Selecciona un archivo GPX, KML o KMZ.');
  await previewImport(points,{status:$('places-status'),fileName:file.name});
 }catch(x){error(x)}finally{e.target.value=''}};
 function matchIdentity(m){
  const p=m.place;return JSON.stringify([p.id||null,importName(p),p.lat,p.lon]);
 }
 function showImportReview(known){
  const result=reviewImport(importPoints,known);
  pending=result.items;
  let doubtful=0;
  $('place-import-list').innerHTML=pending.map(({p,matches,matchCount},i)=>{
   if(matches.length)doubtful++;
   const details=matches.slice(0,3).map(m=>esc(m.place.nombre)+' · '+(m.distance<1000?Math.round(m.distance)+' m':(m.distance/1000).toFixed(1)+' km')+' · '+esc(m.reason)).join('<br>');
   return '<div style="padding:8px 0;border-bottom:1px solid #ddd"><label><input type="checkbox" data-import-place="'+i+'" '+(matches.length?'':'checked')+'> '+esc(p.nombre)+' · '+p.lat.toFixed(5)+', '+p.lon.toFixed(5)+'</label>'+
    (matches.length?'<div style="margin-left:24px;color:#8b4513"><strong>Revisar antes de importar</strong><br>'+details+(matchCount>3?'<br>Y '+(matchCount-3)+' más':'')+'</div>':'')+'</div>';
  }).join('');
  $('place-import-status').textContent=(pending.length-doubtful)+' nuevos · '+doubtful+' posibles duplicados · '+result.duplicates+' duplicados exactos omitidos. Marca solo las coincidencias que sean lugares distintos.';
  $('place-import-save').disabled=!pending.length;
 }
 async function previewImport(points,{status,fileName='Importación'}){
  if(!points.length)throw Error('No se han encontrado puntos válidos.');
  if(points.length>3000)throw Error('El archivo contiene más de 3000 puntos.');
  await fetchPlaces();
  importStatus=status;
  importPoints=points;
  importFile=String(fileName).slice(0,255);
  importBatchId=crypto.randomUUID();
  $('place-import-batch').value=importFile.replace(/\.[^.]+$/,'').slice(0,120);
  showImportReview(plannerPlaces());
  $('place-import-dialog').showModal();
 }
 $('place-import-cancel').onclick=()=>$('place-import-dialog').close();
 $('place-import-save').onclick=async()=>{
  const selected=Array.from($('place-import-list').querySelectorAll('input:checked')).map(x=>pending[Number(x.dataset.importPlace)]).filter(Boolean);
  if(!selected.length){$('place-import-status').textContent='Selecciona al menos un punto.';return}
  const batchName=$('place-import-batch').value.trim();
  if(!batchName){$('place-import-status').textContent='Introduce el nombre del lote.';return}
  $('place-import-save').disabled=true;
  $('place-import-cancel').disabled=true;
  try{
   await fetchPlaces();
   const known=plannerPlaces(),checked=reviewImport(selected.map(item=>item.p),known),byPoint=new Map(selected.map(item=>[item.p,{count:item.matchCount,ids:new Set(item.matches.map(matchIdentity))}]));
   // Si ha aparecido una coincidencia desde la vista previa, vuelve a pedir confirmación.
   if(checked.items.some(item=>item.matchCount>byPoint.get(item.p).count||item.matches.some(m=>!byPoint.get(item.p).ids.has(matchIdentity(m))))){
    showImportReview(known);
    $('place-import-status').textContent='Han aparecido nuevas coincidencias. Revisa de nuevo la selección. '+$('place-import-status').textContent;
    return;
   }
   const fresh=checked.items.map(({p})=>({...placeRecord(p),lote_id:importBatchId,lote_nombre:batchName,lote_archivo:importFile}));
   if(fresh.length){
    const saved=await api('au_ido_lugares',{method:'POST',body:JSON.stringify(fresh)});
    if(saved?.length!==fresh.length)throw Error('No se pudo confirmar la importación completa. Vuelve a revisar Mis lugares.');
    places.push(...saved);
   }
   $('place-import-dialog').close();
   render();
   if(importStatus)importStatus.textContent=fresh.length+' lugares guardados en el lote «'+batchName+'». '+checked.duplicates+' duplicado(s) detectado(s) al guardar.';
  }catch(x){$('place-import-status').textContent=x.message}
  finally{$('place-import-save').disabled=!pending.length;$('place-import-cancel').disabled=false}
 };
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-point-to-library]');if(!b)return;try{
  const trip=getTrip(),p=trip?.data.waypoints?.[Number(b.dataset.pointToLibrary)];if(!p||!owns(trip))return;await ensurePlace(p);
  render();error('Punto guardado en Mis lugares.');alert('Punto guardado en Mis lugares.');
 }catch(x){alert(x.message)}});
 mountHalta({sidebar:placesSidebar,getMap:()=>placesMap||getMap(),previewImport,notify:error});
 return {closePlanner,openPlanner,closeRoutePicker:()=>{if(selectRoutePlace)closePlanner()},addPlacesToTrip,pickPlaceOnMap,openPlaceEditor:editor,ensurePlace,preserveTripPlaces,samePlace,previewImport,isPickingPlace:()=>!!pickHandler};
}
