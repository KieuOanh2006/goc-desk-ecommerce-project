// Defaults mirror the Studio renderer when catalog metadata is absent.
const dimensions = { desk:[2.35,0.86,0.82],cabinet:[1.18,0.52,1.92],bed:[1.65,2.05,0.52],chair:[0.62,0.62,0.86],rug:[2.5,1.8,0.025],plant:[0.48,0.48,1.05] };
function freezeDefaults(room, assets, sceneId) {
  const target = sceneId === 'bedroom' ? {x:-0.1,y:0.92,z:0} : sceneId === 'window' ? {x:0,y:0.96,z:-0.1} : {x:0.05,y:0.96,z:-0.34};
  room.roomConfig = { room:{minX:-3.8,maxX:3.8,minZ:-2.35,maxZ:2.35},backWindow:sceneId !== 'bedroom',balcony:sceneId === 'balcony',cameraPresets:{room:{label:'Toàn phòng',theta:0.68,phi:1.08,radius:sceneId === 'bedroom' ? 7.4 : sceneId === 'window' ? 7.7 : 8.1,target},desk:{label:'Góc bàn',theta:0.68,phi:0.96,radius:4.3,target:{x:0.35,y:0.78,z:0.06}},top:{label:'Từ trên xuống',theta:0.48,phi:0.16,radius:7.3,target:{...target,y:0.25}}},...(room.roomConfig || {}) };
  return Object.entries(dimensions).map(([key,[width,depth,height]]) => {
    const existing = assets.findLast(a=>a.isActive && a.rendererType === 'procedural' && a.rendererKey === key);
    return existing || {id:'default-'+key,assetCode:'default-'+key,name:key,furnitureType:key,rendererType:'procedural',rendererKey:key,modelUrl:null,dimensions:{width,depth,height},defaultColor:null,isActive:true};
  });
}
module.exports = { freezeDefaults };
