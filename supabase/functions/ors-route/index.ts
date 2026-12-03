import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:cors});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply(405,{error:{message:'Método no permitido'}});
 try{
  const header=req.headers.get('authorization')||'';
  if(!/^Bearer \S+$/i.test(header))return reply(401,{error:{message:'Inicia sesión.'}});
  const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const client=createClient(url,anon,{global:{headers:{Authorization:header}},auth:{persistSession:false}});
  const {data:{user},error:userError}=await client.auth.getUser();
  if(userError||!user)return reply(401,{error:{message:'Sesión no válida.'}});
  const raw=await req.text();if(raw.length>25000)return reply(413,{error:{message:'La ruta es demasiado grande.'}});
  const body=JSON.parse(raw);
  if(!Array.isArray(body.coordinates)||body.coordinates.length<2||body.coordinates.length>50||body.coordinates.some((p:unknown)=>!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>90))return reply(400,{error:{message:'Coordenadas no válidas.'}});
  const admin=createClient(url,service,{auth:{persistSession:false}}),{data:key,error}=await admin.rpc('au_ido_ors_secreto_servidor',{usuario:user.id});
  if(error)throw error;
  if(!key)return reply(422,{error:{message:'Guarda tu clave de OpenRouteService en Configuración de rutas.'}});
  const response=await fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson',{method:'POST',headers:{Authorization:key,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.text();
  return new Response(result,{status:response.ok?200:422,headers:cors});
 }catch{return reply(500,{error:{message:'No se ha podido calcular la ruta.'}})}
});
