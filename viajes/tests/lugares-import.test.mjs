import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewImport,distanceMeters} from '../lugares.mjs';

const known=[{id:'a',nombre:'Área de autocaravanas de Mérida',lat:38.916,lon:-6.34},{id:'b',nombre:'Mirador del Río',lat:39,lon:-5},{id:'c',nombre:'Museo Nacional',lat:40,lon:-3}];
test('exactos, nombre parecido, cercanía y coincidencias dentro del lote',()=>{
 const points=[{nombre:'area de autocaravanas de Merida',lat:38.91601,lon:-6.34},{nombre:'Mirador del Rioo',lat:40,lon:-5},{nombre:'Cafetería',lat:40.0002,lon:-3},{nombre:'Lugar nuevo',lat:43,lon:-4},{nombre:'Lugar nuebo',lat:43.0001,lon:-4}];
 const result=reviewImport(points,known);
 assert.equal(result.duplicates,1);
 assert.equal(result.items.length,4);
 assert.equal(result.items[0].matches[0].reason,'nombre similar');
 assert.equal(result.items[1].matches[0].reason,'proximidad');
 assert.equal(result.items[2].matchCount,0);
 assert.equal(result.items[3].matches[0].reason,'nombre y proximidad');
 assert.ok(distanceMeters(known[2],points[2])<50);
});
test('nombres genéricos distantes no bloquean la importación',()=>{
 assert.equal(reviewImport([{nombre:'Punto',lat:40,lon:-3}],[{nombre:'Punto',lat:42,lon:-4}]).items[0].matchCount,0);
});
test('varios candidatos: se cuentan todos y se muestran los tres más cercanos',()=>{
 const p={nombre:'Mirador del Río',lat:40,lon:-3};
 const candidates=Array.from({length:5},(_,i)=>({nombre:'Mirador del Río',lat:40+0.001*(5-i),lon:-3}));
 const result=reviewImport([p],candidates).items[0];
 assert.equal(result.matchCount,5);assert.equal(result.matches.length,3);
 assert.ok(result.matches[0].distance<result.matches[2].distance);
});
