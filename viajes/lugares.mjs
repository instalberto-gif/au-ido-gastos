
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
export function mountPlaces({api,account,rows,getTrip,owns,saveTravel,kmzPoints,parsePointKml,getMap,streetMapTiles,waypointIcons,onTripChanged}){
 let places=[],pending=[],editing=null,tripSelection=[];
 const planner=$('place-planner');
 const waypointCategories=new Map(Array.from($('waypointIcon').options,option=>[
  option.value,option.textContent.replace(/^[^\p{L}]+/u,'').trim()
 ]));
 const selectedPlaces=new Set();
 let planningTripId=null,plannerMap=null,plannerMarkers=null,plannerBusy=false;
 const error=e=>$('places-status').textContent=typeof e==='string'?e:e.message;
 const key=p=>String(p.nombre||'').trim().toLocaleLowerCase('es')+'|'+Number(p.lat).toFixed(5)+'|'+Number(p.lon).toFixed(5);
 async function reload(){
  const loaded=[];
  for(let offset=0;;offset+=500){const batch=await api('au_ido_lugares?select=*&order=nombre,id&limit=500&offset='+offset);loaded.push(...batch);if(batch.length<500)break}
  places=loaded;
  render();
  renderPlanner();
 }
 const placesDialog=$('places-dialog');
 const placesSidebar=$('places-sidebar'),placesMenuButton=$('places-toggle-menu'),placesFullscreen=$('places-fullscreen');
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
 let placesMap=null,placesLayer=null;
 const placesMarkers=new Map();
 const mapSelection=new Set();
 const addSelected=$("place-add-selected");
 function updateMapSelection(){
  addSelected.disabled=!mapSelection.size;
  addSelected.textContent="Añadir seleccionados a un viaje"+(mapSelection.size?" ("+mapSelection.size+")":"");
 }
 updateMapSelection();
 function placeVisitLabel(place){
  if(!place.visitado)return 'Pendiente';
  return 'Visitado'+(place.fecha_visita?' · '+esc(place.fecha_visita):'');
 }
 function placeMarker(place,layer,content){
  const icon=waypointIcons[place.icono]||waypointIcons[placeIcon(place.categoria)];
  const mark=place.visitado?'✓':'○';
  return L.marker([place.lat,place.lon],{title:place.nombre,alt:place.nombre,zIndexOffset:1000,icon:L.divIcon({
   className:'',iconSize:[44,26],iconAnchor:[22,13],
   html:'<span style="display:inline-block;background:white;color:#1c242c;border:1px solid #485563;border-radius:12px;padding:3px 5px;white-space:nowrap">'+icon+' '+mark+'</span>'
  })}).bindPopup(content).addTo(layer);
 }
 function render(){
  if(!placesDialog.open)return;
  const tripField=$('places-filter-trip'),tripId=tripField.value;
  const trips=rows().filter(owns).sort((a,b)=>a.data.nombre.localeCompare(b.data.nombre,'es'));
  const trip=trips.find(row=>String(row.id)===tripId);
  tripField.replaceChildren(new Option('Todos los viajes',''),...trips.map(row=>new Option(row.data.nombre,row.id)));
  tripField.value=trip?tripId:'';
  const tripPoints=trip?.data.waypoints||[];
  const linkedIds=new Set(tripPoints.map(point=>point.placeId).filter(Boolean));
  const pointKeys=new Set(tripPoints.map(key));
  const available=plannerPlaces().filter(place=>!trip||(place.id&&linkedIds.has(place.id))||pointKeys.has(key(place))),search=$('places-search').value.trim().toLocaleLowerCase('es'),visited=$('places-filter-visited').value;
  const categoryField=$('places-filter-category'),category=categoryField.value;
  const categories=[...new Set(available.map(p=>p.categoria).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  categoryField.innerHTML='<option value="">Todas las categorías</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  categoryField.value=categories.includes(category)?category:'';
  const list=available.filter(p=>(!search||[p.nombre,p.categoria,p.descripcion].join(' ').toLocaleLowerCase('es').includes(search))&&(!categoryField.value||p.categoria===categoryField.value)&&(!visited||(visited==='si')===!!p.visitado));
  $('places-count').textContent=list.length+' de '+available.length+' lugares';
  placesLayer?.clearLayers();
  placesMarkers.clear();
  for(const p of list){
   if(!placesLayer||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))continue;
   const id=esc(key(p)),name=esc(p.nombre);
   const related=p.sourceTrip||(p.id?rows().filter(t=>(t.data.waypoints||[]).some(w=>w.placeId===p.id)).map(t=>t.data.nombre).join(', '):'');
   const detail='<strong>'+name+'</strong><p>'+esc(p.categoria||'Otro')+' · '+placeVisitLabel(p)+'</p>'+
    (related?'<p>Viajes relacionados: '+esc(related)+'</p>':'')+(p.descripcion?'<p>'+esc(p.descripcion)+'</p>':'');
   const actions='<button type="button" class="light" data-place-edit="'+id+'">'+(p.id?'Editar':'Guardar en la colección')+'</button> '+
    '<button type="button" class="light" data-place-add="'+id+'">Añadir a un viaje</button>';
   const remove=p.id?'<button type="button" class="light" data-place-delete="'+id+'">Eliminar</button>':'';
   const popup=document.createElement('div');
   const placeKey=key(p);
   popup.innerHTML=detail+'<label><input type="checkbox"> Seleccionar para un viaje</label>'+
    '<div class="toolbar">'+actions+' '+remove+'</div>';
   const checkbox=popup.querySelector('input');
   checkbox.checked=mapSelection.has(placeKey);
   checkbox.addEventListener('change',()=>{
    if(checkbox.checked)mapSelection.add(placeKey);
    else mapSelection.delete(placeKey);
    updateMapSelection();
   });
   placesMarkers.set(placeKey,placeMarker(p,placesLayer,popup));
  }
  if(placesMarkers.size)placesMap.fitBounds(Array.from(placesMarkers.values(),marker=>marker.getLatLng()),{padding:[24,24],maxZoom:15});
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
  const libraryIds=new Set(places.map(place=>place.id));
  for(const trip of rows().filter(owns)){
   for(const point of trip.data.waypoints||[]){
    if(!Number.isFinite(point.lat)||!Number.isFinite(point.lon))continue;
    const pointKey=key(point);
    if(byKey.has(pointKey)||libraryIds.has(point.placeId))continue;
    byKey.set(pointKey,{...point,id:null,categoria:point.categoria||waypointCategories.get(point.icono)||'Otro',sourceTrip:trip.data.nombre});
   }
  }
  return [...byKey.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
 }
 async function addPlacesToTrip(trip,selected){
  if(!owns(trip))throw Error('Selecciona un viaje propio.');
  const points=trip.data.waypoints||[];
  const knownIds=new Set(points.map(point=>point.placeId));
  const knownPoints=new Set(points.map(key));
  const fresh=[];
  for(const place of selected){
   if((place.id&&knownIds.has(place.id))||knownPoints.has(key(place)))continue;
   knownPoints.add(key(place));
   fresh.push({lat:place.lat,lon:place.lon,nombre:place.nombre,descripcion:place.descripcion,icono:waypointIcons[place.icono]?place.icono:placeIcon(place.categoria),...(place.id?{placeId:place.id}:{})});
  }
  if(!fresh.length)throw Error('Los lugares seleccionados ya están en el viaje.');
  await saveTravel(trip,{...trip.data,waypoints:[...points,...fresh]});
  onTripChanged();
  return fresh.length;
 }
 function renderPlanner(){
  if(planner.hidden)return;
  const available=plannerPlaces();
  const trip=getTrip(),points=trip?.data.waypoints||[],addedIds=new Set(points.map(p=>p.placeId)),addedKeys=new Set(points.map(key));
  const categories=[...new Set(available.map(p=>p.categoria).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  const categoryField=$('planner-category'),category=categoryField.value;
  categoryField.innerHTML='<option value="">Todas las categorías</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  categoryField.value=categories.includes(category)?category:'';
  const query=$('planner-search').value.trim().toLocaleLowerCase('es'),status=$('planner-state').value;
  const matches=available.filter(p=>(!query||[p.nombre,p.categoria,p.descripcion].join(' ').toLocaleLowerCase('es').includes(query))&&(!categoryField.value||p.categoria===categoryField.value)&&(!status||(status==='si')===!!p.visitado));
  $('planner-count').textContent=matches.length+' lugares visibles · '+selectedPlaces.size+' seleccionados';
  $('planner-add').disabled=plannerBusy||!selectedPlaces.size;
  plannerMarkers?.clearLayers();
  $('planner-list').innerHTML=matches.map(p=>{
   const added=(p.id&&addedIds.has(p.id))||addedKeys.has(key(p));
   const icon=waypointIcons[p.icono]||waypointIcons[placeIcon(p.categoria)],mark=p.visitado?'✓':'○',name=esc(p.nombre),selectionKey=key(p),id=esc(selectionKey);
   const visit=p.visitado?'Visitado'+(p.fecha_visita?' · '+esc(p.fecha_visita):''):'Pendiente';
   const toggle=added?'<small>Ya está en el viaje</small>':'<button type="button" class="light" data-plan-toggle="'+id+'" aria-pressed="'+selectedPlaces.has(selectionKey)+'">'+(selectedPlaces.has(selectionKey)?'Quitar de la selección':'Seleccionar para el viaje')+'</button>';
   const detail='<strong>'+name+'</strong><p>'+esc(p.categoria||'Otro')+' · '+visit+'</p>'+(p.sourceTrip?'<small>'+esc(p.sourceTrip)+'</small>':'')+(p.descripcion?'<p>'+esc(p.descripcion)+'</p>':'')+toggle+' <button type="button" class="light" data-plan-visit="'+id+'">'+(p.visitado?'Editar visita':'Marcar como visitado')+'</button>';
   if(plannerMarkers&&Number.isFinite(p.lat)&&Number.isFinite(p.lon))placeMarker(p,plannerMarkers,detail);
   return '<details><summary>'+icon+' '+mark+' '+name+(selectedPlaces.has(selectionKey)?' · Seleccionado':'')+'</summary>'+detail+'</details>';
  }).join('')||'<p>No hay lugares que coincidan con los filtros.</p>';
 }
 $('places-open-trip').onclick=async()=>{
  const trip=getTrip();
  if(!owns(trip)||plannerBusy)return;
  if(!planner.hidden){closePlanner();return}
  plannerMap=getMap();
  if(!plannerMap){$('mapInfo').textContent='El mapa del viaje no está disponible.';return}
  planningTripId=trip.id;
  selectedPlaces.clear();
  for(const id of ['planner-search','planner-category','planner-state'])$(id).value='';
  $('planner-list').textContent='';
  $('planner-count').textContent='';
  $('planner-add').disabled=true;
  $('planner-status').textContent='Cargando tus lugares…';
  planner.hidden=false;
  $('places-open-trip').setAttribute('aria-expanded','true');
  const layer=L.layerGroup().addTo(plannerMap);
  plannerMarkers=layer;
  renderPlanner();
  try{
   await reload();
   if(plannerMarkers===layer)$('planner-status').textContent='';
  }catch(e){
   if(plannerMarkers===layer){
    $('planner-status').textContent='No se ha podido cargar Mis lugares. '+e.message;
    renderPlanner();
   }
  }
 };
 for(const id of ['planner-search','planner-category','planner-state'])$(id).addEventListener('input',renderPlanner);
 function closePlanner(){
  planner.hidden=true;
  $('places-open-trip').setAttribute('aria-expanded','false');
  plannerMarkers?.remove();
  plannerMarkers=null;
  plannerMap=null;
  planningTripId=null;
 }
 $('planner-close').onclick=closePlanner;
 document.addEventListener('click',e=>{
  if(planner.hidden)return;
  if(plannerBusy)return;
  const button=e.target.closest('[data-plan-toggle],[data-plan-visit]');
  if(!button)return;
  const selectionKey=button.dataset.planToggle||button.dataset.planVisit;
  const place=plannerPlaces().find(p=>key(p)===selectionKey);
  if(!place)return;
  if(button.dataset.planVisit){
   const date=new Date();
   const today=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
   editor({...place,visitado:true,fecha_visita:place.fecha_visita||today});
   return;
  }
  if(selectedPlaces.has(selectionKey))selectedPlaces.delete(selectionKey);
  else selectedPlaces.add(selectionKey);
  renderPlanner();
 });
 $('planner-add').onclick=async()=>{
  const trip=getTrip();
  if(plannerBusy||trip?.id!==planningTripId||!selectedPlaces.size)return;
  plannerBusy=true;
  $('planner-add').disabled=true;
  try{
   const count=await addPlacesToTrip(trip,plannerPlaces().filter(place=>selectedPlaces.has(key(place))));
   selectedPlaces.clear();
   $('planner-status').textContent=count===1?'1 lugar añadido al viaje.':count+' lugares añadidos al viaje.';
  }catch(e){$('planner-status').textContent=e.message}
  finally{plannerBusy=false;renderPlanner()}
 };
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
  if(editing)await api('au_ido_lugares?id=eq.'+encodeURIComponent(editing),{method:'PATCH',body:JSON.stringify({...p,updated_at:new Date().toISOString()})});
  else await api('au_ido_lugares',{method:'POST',body:JSON.stringify(p)});
 }
 $('places-open').onclick=async()=>{
  if(placesDialog.open)return;
  error('');
  placesDialog.showModal();
  $('places-map').hidden=!window.L;
  if(window.L){
   placesMap=L.map('places-map').setView([40,-3],5);
   streetMapTiles().addTo(placesMap);
   placesLayer=L.layerGroup().addTo(placesMap);
  }
  render();
  try{await reload()}catch(e){error(e)}
 };
 placesDialog.addEventListener('close',()=>{
  if(placesDialog.open)return;
  setPlacesExpanded(false);
  placesMap?.remove();
  placesMap=null;
  placesLayer=null;
  placesMarkers.clear();
  mapSelection.clear();
  updateMapSelection();
 });
 $('places-close').onclick=()=>$('places-dialog').close();
 for(const id of ['places-search','places-filter-trip','places-filter-category','places-filter-visited'])$(id).addEventListener('input',render);
 const pickMapDialog=$('place-pick-map');
 let pickMap=null;
 function pickPlaceOnMap(){
  const travelMap=getMap();
  pickMapDialog.showModal();
  if(pickMap)pickMap.remove();
  pickMap=L.map('place-pick-map-canvas').setView(travelMap?.getCenter()||[40,-3],travelMap?.getZoom()??5);
  streetMapTiles().addTo(pickMap);
  pickMap.once('click',({latlng})=>{
   const {lat,lng}=latlng.wrap();
   pickMapDialog.close();
   editor({lat,lon:lng});
  });
 }
 $('place-pick-map-cancel').onclick=()=>pickMapDialog.close();
 pickMapDialog.addEventListener('close',()=>{
  if(pickMapDialog.open)return;
  pickMap?.remove();
  pickMap=null;
 });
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
 placesDialog.addEventListener('click',async e=>{
  const button=e.target.closest('[data-place-edit],[data-place-add],[data-place-delete]');
  if(!button)return;
  const selection=button.dataset.placeEdit||button.dataset.placeAdd||button.dataset.placeDelete;
  const place=plannerPlaces().find(p=>key(p)===selection);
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
   const trips=rows().filter(owns);
   if(!trips.length)throw Error('Necesitas un viaje propio para añadir este lugar.');
   $('place-trip').innerHTML=trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.nombre)+'</option>').join('');
   tripSelection=[selection];
   $('place-trip-error').textContent='';
   $('place-trip-dialog').showModal();
  }catch(x){error(x)}
 });
 $('place-trip-cancel').onclick=()=>$('place-trip-dialog').close();
 $('place-add-selected').onclick=()=>{try{
  const ids=plannerPlaces().map(key).filter(id=>mapSelection.has(id));
  if(!ids.length)throw Error('Selecciona al menos un lugar.');
  const trips=rows().filter(owns);if(!trips.length)throw Error('Necesitas un viaje propio para añadir lugares.');
  $('place-trip').innerHTML=trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.nombre)+'</option>').join('');
  tripSelection=ids;$('place-trip-error').textContent='';$('place-trip-dialog').showModal();
 }catch(x){error(x)}};
 $('place-trip-add').onclick=async()=>{try{
  const trip=rows().find(x=>x.id===$('place-trip').value);if(!owns(trip))throw Error('Selecciona un viaje propio.');
  const count=await addPlacesToTrip(trip,plannerPlaces().filter(place=>tripSelection.includes(key(place))));
  for(const id of tripSelection)mapSelection.delete(id);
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
   points=Array.from(xml.getElementsByTagNameNS('*','wpt')).map(n=>({lat:Number(n.getAttribute('lat')),lon:Number(n.getAttribute('lon')),nombre:(n.getElementsByTagNameNS('*','name')[0]?.textContent?.trim()||'Punto').slice(0,120),descripcion:(n.getElementsByTagNameNS('*','desc')[0]?.textContent||'').trim().slice(0,5000),valid:n.hasAttribute('lat')&&n.hasAttribute('lon')})).filter(p=>p.valid&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180);
  }else throw Error('Selecciona un archivo GPX, KML o KMZ.');
  if(!points.length)throw Error('No se han encontrado waypoints válidos.');if(points.length>3000)throw Error('El archivo contiene más de 3000 puntos.');
  const seen=new Set(places.map(key));pending=points.map(p=>{const duplicate=seen.has(key(p));seen.add(key(p));return {...p,duplicate}});
  $('place-import-list').innerHTML=pending.map((p,i)=>'<label><input type="checkbox" data-import-place="'+i+'" '+(p.duplicate?'':'checked')+'> '+esc(p.nombre)+' · '+p.lat.toFixed(5)+', '+p.lon.toFixed(5)+(p.duplicate?' · posible duplicado':'')+'</label><br>').join('');
  $('place-import-status').textContent='Selecciona los lugares que quieres importar. Los posibles duplicados aparecen desmarcados.';$('place-import-dialog').showModal();
 }catch(x){error(x)}finally{e.target.value=''}};
 $('place-import-cancel').onclick=()=>$('place-import-dialog').close();
 $('place-import-save').onclick=async()=>{let selected=Array.from($('place-import-list').querySelectorAll('input:checked')).map(x=>pending[Number(x.dataset.importPlace)]).filter(Boolean);if(!selected.length){$('place-import-status').textContent='Selecciona al menos un punto.';return}
  try{const values=selected.map(p=>({nombre:p.nombre,categoria:'Otro',descripcion:p.descripcion||'',lat:p.lat,lon:p.lon,visitado:false,fecha_visita:null}));await api('au_ido_lugares',{method:'POST',body:JSON.stringify(values)});$('place-import-dialog').close();await reload();error(values.length+' lugares importados.')}catch(x){$('place-import-status').textContent=x.message}
 };
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-point-to-library]');if(!b)return;try{
  const trip=getTrip(),p=trip?.data.waypoints?.[Number(b.dataset.pointToLibrary)];if(!p||!owns(trip))return;await reload();if(places.some(x=>key(x)===key(p)))throw Error('Este punto ya está en Mis lugares.');
  editing=null;await savePlace({nombre:p.nombre||'Punto',categoria:waypointCategories.get(p.icono)||'Otro',descripcion:p.descripcion||'',lat:p.lat,lon:p.lon,visitado:false,fecha_visita:null});error('Punto guardado en Mis lugares.');alert('Punto guardado en Mis lugares.');
 }catch(x){alert(x.message)}});
 return {closePlanner,pickPlaceOnMap,openPlaceEditor:editor};
}
