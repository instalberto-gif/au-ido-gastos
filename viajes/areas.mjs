const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountAreas(){
 let areas=[];
 function render(){
  const q=$('areas-search').value.trim().toLocaleLowerCase('es'),region=$('areas-region').value;
  const list=areas.filter(a=>(!region||a.comunidad===region)&&(!q||[a.nombre,a.municipio,a.provincia].join(' ').toLocaleLowerCase('es').includes(q)));
  $('areas-count').textContent=list.length+' de '+areas.length+' áreas';
  $('areas-list').innerHTML=list.length?list.map(a=>'<article class="panel"><h3>'+esc(a.nombre)+'</h3><p>'+esc(a.tipo)+' · '+esc(a.municipio)+', '+esc(a.provincia)+'</p><p>Dirección: '+esc(a.direccion||'Sin confirmar')+'</p><p>Plazas: '+esc(a.plazas||'Sin confirmar')+' · Servicios: '+esc(a.servicios||'Sin confirmar')+'</p><p>Precio: '+esc(a.tarifa||'Sin confirmar')+' · Descuentos: '+esc(a.descuentos||'Sin confirmar')+'</p><p>Coordenadas: '+(Number.isFinite(a.lat)&&Number.isFinite(a.lon)?esc(a.lat+', '+a.lon):'No disponibles; pendiente de verificar')+'</p><p>Fuente: <a href="'+esc(a.fuente_url)+'" target="_blank" rel="noopener noreferrer">'+esc(a.fuente)+'</a> · Consulta: '+esc(a.verificado)+'</p></article>').join(''):'<p>No hay áreas para esa búsqueda.</p>';
 }
 $('areas-open').onclick=async()=>{try{$('areas-dialog').showModal();$('areas-status').textContent='Cargando…';const response=await fetch('./datos/areas-iniciales.json?v=20261206-1');if(!response.ok)throw Error('No se puede cargar el catálogo.');const data=await response.json();if(!Array.isArray(data.areas))throw Error('El catálogo no es válido.');areas=data.areas;render();$('areas-status').textContent='Catálogo inicial parcial. Confirma los datos antes de viajar.'}catch(e){$('areas-status').textContent=e.message}};
 $('areas-close').onclick=()=>$('areas-dialog').close();
 for(const id of ['areas-search','areas-region'])$(id).addEventListener('input',render);
}
