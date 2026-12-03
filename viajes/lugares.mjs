
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
export function mountPlaces({api,account,rows,getTrip,owns,saveTravel,kmzPoints,parsePointKml,onTripChanged}){
 let places=[],pending=[],editing=null,tripSelection=[];
 const error=e=>$('places-status').textContent=typeof e==='string'?e:e.message;
 const key=p=>String(p.nombre||'').trim().toLocaleLowerCase('es')+'|'+Number(p.lat).toFixed(5)+'|'+Number(p.lon).toFixed(5);
 async function reload(){
  places=[];for(let offset=0;;offset+=500){let a=await api('au_ido_lugares?select=*&order=nombre&limit=500&offset='+offset);places.push(...a);if(a.length<500)break}
  render();
 }
 function render(){
  const q=$('places-search').value.trim().toLocaleLowerCase('es'),category=$('places-filter-category').value,visited=$('places-filter-visited').value;
  const categories=[...new Set(places.map(p=>p.categoria).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  $('places-filter-category').innerHTML='<option value="">Todas las categorías</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
  $('places-filter-category').value=categories.includes(category)?category:'';
  const list=places.filter(p=>(!q||[p.nombre,p.categoria,p.descripcion].join(' ').toLocaleLowerCase('es').includes(q))&&(!category||p.categoria===category)&&(!visited||(visited==='si')===p.visitado));
  $('places-count').textContent=list.length+' de '+places.length+' lugares';
  $('places-list').innerHTML=list.length?list.map(p=>'<article class="panel"><label><input type="checkbox" data-place-select="'+p.id+'"> Seleccionar</label><h3>'+esc(p.nombre)+'</h3><p>'+esc(p.categoria||'Otro')+' · '+(p.visitado?'Visitado'+(p.fecha_visita?' · '+esc(p.fecha_visita):''):'Pendiente')+'</p><p>'+esc(p.descripcion||'')+'</p><p>Viajes relacionados: '+esc(rows().filter(t=>(t.data.waypoints||[]).some(w=>w.placeId===p.id)).map(t=>t.data.nombre).join(', ')||'Ninguno')+'</p><p><a target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat='+encodeURIComponent(p.lat)+'&amp;mlon='+encodeURIComponent(p.lon)+'#map=15/'+encodeURIComponent(p.lat)+'/'+encodeURIComponent(p.lon)+'">Ver en el mapa ↗</a></p><div class="toolbar"><button type="button" class="light" data-place-edit="'+p.id+'">Editar</button><button type="button" class="light" data-place-add="'+p.id+'">Añadir a un viaje</button><button type="button" class="light" data-place-delete="'+p.id+'">Eliminar</button></div></article>').join(''):'<p>No hay lugares que mostrar.</p>';
 }
 function editor(p){
  editing=p?.id||null;const f=$('place-form');f.reset();
  for(const name of ['nombre','categoria','descripcion','lat','lon','fecha_visita'])f.elements[name].value=p?.[name]??(name==='categoria'?'Otro':'');
  f.elements.visitado.checked=!!p?.visitado;
  $('place-edit-title').textContent=editing?'Editar lugar':'Nuevo lugar';$('place-editor').showModal();
 }
 async function savePlace(p){
  if(editing)await api('au_ido_lugares?id=eq.'+encodeURIComponent(editing),{method:'PATCH',body:JSON.stringify({...p,updated_at:new Date().toISOString()})});
  else await api('au_ido_lugares',{method:'POST',body:JSON.stringify(p)});
 }
 $('places-open').onclick=async()=>{try{error('');$('places-dialog').showModal();await reload()}catch(e){error(e)}};
 $('places-close').onclick=()=>$('places-dialog').close();
 for(const id of ['places-search','places-filter-category','places-filter-visited'])$(id).addEventListener('input',render);
 $('place-new').onclick=()=>editor(null);
 $('place-cancel').onclick=()=>$('place-editor').close();
 $('place-form').onsubmit=async e=>{e.preventDefault();try{
  const f=e.currentTarget,lat=Number(f.elements.lat.value),lon=Number(f.elements.lon.value),visitado=f.elements.visitado.checked;
  if(!f.elements.nombre.value.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Comprueba el nombre y las coordenadas.');
  await savePlace({nombre:f.elements.nombre.value.trim(),categoria:f.elements.categoria.value.trim()||'Otro',descripcion:f.elements.descripcion.value.trim(),lat,lon,visitado,fecha_visita:visitado&&f.elements.fecha_visita.value||null});
  $('place-editor').close();await reload();error('Lugar guardado.');
 }catch(x){$('place-error').textContent=x.message}};
 $('places-list').onclick=async e=>{let b=e.target.closest('button');if(!b)return;let id=b.dataset.placeEdit||b.dataset.placeAdd||b.dataset.placeDelete,p=places.find(x=>x.id===id);if(!p)return;
  try{
   if(b.dataset.placeEdit){editor(p);return}
   if(b.dataset.placeDelete){if(!confirm('¿Eliminar este lugar de tu colección? Los puntos de los viajes no se eliminarán.'))return;await api('au_ido_lugares?id=eq.'+encodeURIComponent(id),{method:'DELETE'});await reload();error('Lugar eliminado.');return}
   const trips=rows().filter(owns);if(!trips.length)throw Error('Necesitas un viaje propio para añadir este lugar.');
   $('place-trip').innerHTML=trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.nombre)+'</option>').join('');tripSelection=[id];$('place-trip-error').textContent='';$('place-trip-dialog').showModal();
  }catch(x){error(x)}
 };
 $('place-trip-cancel').onclick=()=>$('place-trip-dialog').close();
 $('place-add-selected').onclick=()=>{try{
  const ids=Array.from($('places-list').querySelectorAll('[data-place-select]:checked')).map(x=>x.dataset.placeSelect);
  if(!ids.length)throw Error('Selecciona al menos un lugar.');
  const trips=rows().filter(owns);if(!trips.length)throw Error('Necesitas un viaje propio para añadir lugares.');
  $('place-trip').innerHTML=trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.nombre)+'</option>').join('');
  tripSelection=ids;$('place-trip-error').textContent='';$('place-trip-dialog').showModal();
 }catch(x){error(x)}};
 $('place-trip-add').onclick=async()=>{try{
  const trip=rows().find(x=>x.id===$('place-trip').value);if(!owns(trip))throw Error('Selecciona un viaje propio.');
  const points=trip.data.waypoints||[], selected=places.filter(p=>tripSelection.includes(p.id)), fresh=selected.filter(p=>!points.some(x=>x.placeId===p.id||key(x)===key(p)));
  if(!fresh.length)throw Error('Los lugares seleccionados ya están en el viaje.');
  await saveTravel(trip,{...trip.data,waypoints:[...points,...fresh.map(p=>({lat:p.lat,lon:p.lon,nombre:p.nombre,descripcion:p.descripcion,icono:'punto',placeId:p.id}))]});
  $('place-trip-dialog').close();onTripChanged();error(fresh.length+' lugar(es) añadido(s) al viaje. Puedes incorporarlos a un tramo desde el mapa.');await reload();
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
  editing=null;await savePlace({nombre:p.nombre||'Punto',categoria:'Otro',descripcion:p.descripcion||'',lat:p.lat,lon:p.lon,visitado:false,fecha_visita:null});error('Punto guardado en Mis lugares.');alert('Punto guardado en Mis lugares.');
 }catch(x){alert(x.message)}});
}
