import test from "node:test";
import assert from "node:assert/strict";
import {available,priorDays,selectShelf,shuffleShelf} from "../app/home-selection.mjs";

const pool=Array.from({length:150},(_,i)=>({
  tmdb_id:i+1,genres:[{id:i%6+1}],collection_id:Math.floor(i/2)+1,
  original_language:i%2?"hi":"en",moods:[i%2?"comfort":"fear"]
}));
const viewer={day:20000,items:{},history:{},quiz:null,taste:{}};
const ids=movies=>movies.map(m=>m.tmdb_id);

test("refresh changes display order without changing the daily selection or mutating it",()=>{
  const selected=Object.freeze(selectShelf(pool,viewer,[]));
  const first=shuffleShelf(selected,1750000000000);
  const refreshed=shuffleShelf(selected,1750000001000);
  assert.notDeepEqual(refreshed,first);
  assert.deepEqual(ids(refreshed).sort(),ids(selected).sort());
  assert.deepEqual(shuffleShelf(selected,1750000000000),first);
  const remaining=selected.slice(1);
  assert.deepEqual(shuffleShelf(remaining,1750000000000),first.filter(m=>m!==selected[0]));
  assert.deepEqual(shuffleShelf([],1),[]);
  assert.deepEqual(shuffleShelf([pool[0]],1),[pool[0]]);
});

test("two identical pools still produce two disjoint, stable shelves with 18 films each",()=>{
  const state={...viewer,items:{1:{watched:true},2:{hidden:true}}};
  const reserved=[3,4,5];
  const first=selectShelf(pool,state,reserved);
  const second=selectShelf(pool,state,[...reserved,...ids(first)]);
  assert.deepEqual(selectShelf(pool,state,reserved),first);
  assert.equal(first.length,18);
  assert.equal(second.length,18);
  assert.equal(new Set([1,2,...reserved,...ids(first),...ids(second)]).size,41);
  assert.equal(new Set(first.map(m=>m.genres[0].id)).size,6);
  assert.equal(new Set(first.map(m=>m.collection_id)).size,18);
  assert.notDeepEqual(selectShelf(pool,{...state,day:state.day+1},reserved),first);
});

test("taste and quiz choices affect ranking without changing the source pool",()=>{
  const hindi=movies=>movies.filter(m=>m.original_language==="hi").length;
  const neutral=hindi(selectShelf(pool,viewer,[]));
  const liked=selectShelf(pool,{...viewer,taste:{hi:1,comfort:1}},[]);
  const quiz=selectShelf(pool,{...viewer,quiz:{desired_moods:["comfort"],preferences:{languages:["hi"]}}},[]);
  assert(hindi(liked)>neutral);
  assert(hindi(quiz)>neutral);
  assert.equal(pool[0].tmdb_id,1);
});

test("recent cards rest for three days and return when the supply runs short",()=>{
  let history={};
  for(let day=1;day<=30;day++){
    history=priorDays(history,day);
    const seen=new Set(Object.values(history).flat());
    const first=ids(selectShelf(pool,{...viewer,day,history},[]));
    const second=ids(selectShelf(pool,{...viewer,day,history},first));
    const both=[...first,...second];
    assert.equal(both.length,36);
    assert(!both.some(id=>seen.has(id)));
    history[day]=both;
  }
  assert.deepEqual(priorDays({1:[1],2:[2],4:[4],5:[5],6:[6]},5),{2:[2],4:[4]});
  const few=[null,pool[0],pool[0],pool[1],pool[2]];
  assert.deepEqual(ids(available(few,{},[2])),[1,3]);
  assert.deepEqual(ids(selectShelf(few,{...viewer,history:{2:[1],1:[2]}},[])),[3,2,1]);
  assert.deepEqual(selectShelf(null,viewer,[]),[]);
});
