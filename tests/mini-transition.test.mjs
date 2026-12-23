import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({matches:false,addEventListener(){}});
globalThis.Image = class {};
globalThis.window = {devicePixelRatio:1};
const { Chip } = await import('../src/renderer/js/chip.js');
function canvas() {
  return {style:{},getContext:()=>({})};
}
test('mini drag follows the latest sample once per frame and stops when stationary',()=>{
  const chip=new Chip(canvas());
  chip.place(1000,700);
  const moves=[];
  chip.onDrag=event=>moves.push(event.phase);
  chip.dragTo(200,200);
  chip.dragTo(425,310);
  chip.updateDrag(100);
  assert.deepEqual(chip.center(),{x:425,y:310});
  chip.updateDrag(116);
  assert.deepEqual(moves,['start','move']);
});

test('mini hides during a drag and returns with an impulse at the screen edge',async()=>{
  const chip=new Chip(canvas());
  chip.place(1000,700);
  chip.visible=true;
  const events=[];
  chip.onDrag=event=>events.push(event);
  chip.dragTo(900,300);
  chip.updateDrag(performance.now());
  assert.equal(chip.morphValue(chip.morph.start+130),1);
  chip.velocity={x:5,y:0};
  const dropped=chip.drop();
  assert.ok(chip.flight.start <= performance.now(), 'release starts flying without a charge delay');
  chip.updateDrag(chip.flight.start+32);
  await dropped;
  assert.ok(events.some(event=>event.phase==='impact'&&event.impact>0));
  assert.equal(events.at(-1).phase,'land');
  assert.equal(chip.morphValue(chip.morph.start+130),0);
});

test('long throws branch more and the trail expires when the pointer stops',async()=>{
  const {FxLayer}=await import('../src/renderer/js/fx.js');
  const layer=Object.create(FxLayer.prototype);
  layer.spark=(_length,options)=>options;
  layer.zap=()=>{};
  let x=0;
  const item={type:'miniBolt',trail:[],follow:()=>({x,y:100})};
  layer.draw(item,0,0,0);
  const short=item.forks.length;
  x=350;
  layer.draw(item,0,0,16);
  assert.ok(item.forks.length>short);
  assert.ok(item.arcs[1].branches>0);
  layer.draw(item,0,0,140);
  assert.equal(item.length,0);
});

test('corner contact sends one discharge along each wall and never repeats while held',async()=>{
  const {FxLayer}=await import('../src/renderer/js/fx.js');
  const layer=Object.create(FxLayer.prototype);
  const bolts=[];
  layer.add=item=>bolts.push(item);
  const chip=new Chip(canvas());
  chip.place(1000,700);
  chip.onDrag=event=>{
    if(event.phase==='impact')layer.miniImpact(event.to,event.nx,event.ny,event.impact);
  };
  for(const x of [-1,1])for(const y of [-1,1]){
    bolts.length=0;
    chip.dragTo(500,350);
    chip.updateDrag(100);
    chip.lastImpact=-Infinity;
    chip.dragTo(x*2000,y*2000);
    chip.updateDrag(116);
    chip.updateDrag(300);
    const rays=bolts.filter(item=>item.type==='travel');
    assert.equal(rays.length,2);
    assert.ok((rays[0].b.x-rays[0].a.x)*x<0);
    assert.ok((rays[1].b.y-rays[1].a.y)*y<0);
  }
});

test('mini mode reverses the ink collapse on arrival without changing the drag timing',()=>{
  const chip=new Chip(canvas());
  const frames = to => {
    chip.modeMorph(to);
    return Array.from({length:6}, (_,i)=>chip.morphValue(chip.morph.start+(i+.1)*1000/24));
  };
  const exit=frames(1);
  assert.deepEqual(exit,[0,.16,.62,.86,.96,1]);
  assert.deepEqual(frames(0),exit.reverse());
  assert.equal(chip.morphing(chip.morph.start+210),false);
});

test('a short teleport lands on the exact target even after a held lightning cel',async()=>{
  const {FxLayer}=await import('../src/renderer/js/fx.js');
  const layer=Object.create(FxLayer.prototype);
  let item, end;
  layer.ctx={save(){},restore(){}};
  layer.add=it=>{item={...it,born:0};};
  layer.spark=()=>({});
  layer.zap=(shape,a,b)=>{end??=b;};
  const target={x:1560,y:810};
  layer.travel({x:44,y:905},target,{life:110,sharp:true});
  layer.draw(item,0,0,0);
  item.holdTo=4;
  item.blank=true;
  end=null;
  layer.draw(item,90/110,0,90);
  assert.deepEqual(end,target);
});
