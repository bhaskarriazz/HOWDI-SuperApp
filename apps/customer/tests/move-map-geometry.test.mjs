import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCoordinateText, project, unproject, fitRoute, screenPoint, visibleTiles, stepLabel } from '../src/v8/zen/move/moveMapGeometry.mjs';
test('coordinate inputs are explicit latitude,longitude; addresses and ambiguous values never geocode',()=>{
  assert.deepEqual(parseCoordinateText('17.2473, 80.1514'),[80.1514,17.2473]);
  for(const s of ['Khammam','17,80,90','https://evil/17,80','90,80','1e2,10','NaN,0','17,181'])assert.equal(parseCoordinateText(s),null);
});
test('Web Mercator round trips coordinates and wraps longitude during panning',()=>{
  for(const p of [[80.15,17.24],[-73.2,40],[0,0],[179.9,-50]]) {const back=unproject(project(p,13),13);assert.ok(Math.abs(back[0]-p[0])<1e-8);assert.ok(Math.abs(back[1]-p[1])<1e-8);}
  assert.ok(unproject([1e9,-1e9],13).every(Number.isFinite));
});
test('route fit keeps actual geometry within map and handles the dateline',()=>{
  for(const points of [[[80.15,17.24],[80.2,17.3]],[[179.95,0],[-179.95,0]]]) {
    const v=fitRoute(points,350,220);assert.ok(v.zoom>=2&&v.zoom<=17);
    for(const p of points){const [x,y]=screenPoint(p,v.center,v.zoom,350,220);assert.ok(x>=0&&x<=350&&y>=0&&y<=220);}
  }
});
test('only visible tile URLs from the fixed OSM host are generated',()=>{
  const tiles=visibleTiles([80.15,17.24],13,350,220);assert.ok(tiles.length<=9);
  for(const t of tiles)assert.match(t.url,/^https:\/\/tile\.openstreetmap\.org\/13\/\d+\/\d+\.png$/);
});
test('directions use returned maneuvers and names as text',()=>{
  assert.equal(stepLabel({type:'turn',modifier:'left',name:'Test Road'}),'Turn left · Test Road');
  assert.equal(stepLabel({type:'arrive'}),'Arrive');
});
