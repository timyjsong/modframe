const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('./core.cjs');
const p=(hostId='local',kind='local')=>({id:'local:chat-1',kind,hostId,title:'Chat 1',path:'/local/chat-1'});
test('same chat on distinct hosts is distinct; repeated pin updates in place',()=>{
 let s=C.apply(C.empty(),{type:'put',pin:p()});s=C.apply(s,{type:'put',pin:p('remote')});
 s=C.apply(s,{type:'put',pin:{...p(),title:'Renamed'}});assert.equal(s.pins.length,2);assert.equal(s.pins[0].title,'Renamed');
});
test('unpin is idempotent and reorder preserves other pins',()=>{
 let s=C.apply(C.empty(),{type:'put',pin:p()});s=C.apply(s,{type:'put',pin:p('remote')});
 const key=s.pins[0].key;s=C.apply(s,{type:'move',key,index:1});assert.equal(s.pins[1].key,key);
 s=C.apply(s,{type:'remove',key});s=C.apply(s,{type:'remove',key});assert.equal(s.pins.length,1);assert.equal(s.pins[0].hostId,'remote');
});
test('serialized pins retain routes and identity',()=>{const s=C.apply(C.empty(),{type:'put',pin:p('remote','chatgpt')});assert.deepEqual(C.state(JSON.parse(JSON.stringify(s))),s);});
test('external routes and malformed state are rejected',()=>{
 for(const path of ['https://bad.example','//bad.example','javascript:alert(1)','/\\bad.example','/local/a\n'])assert.throws(()=>C.pin({...p(),path}));
 assert.throws(()=>C.state({schema:2,pins:[]}));assert.throws(()=>C.apply(C.empty(),{type:'execute'}));
});
