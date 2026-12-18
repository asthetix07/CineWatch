export default function Skeleton({type="shelf",label="Loading movies"}) {
  const line=<span className="pulse line"/>;
  const list=<div className="placeholders">{[0,1,2].map(i=><div className="row" key={i}><span className="pulse mini"/>{line}</div>)}</div>;
  return <div role="status" aria-label={label} className={"skeleton "+type}>
    {type==="suggest" ? list : <>
      {type!=="detail"&&line}
      {type==="lab"?<><div className="pulse settings-space"/><div className="columns">{list}{list}</div></>:
        type==="detail"||type==="picks"?<div className="feature-space pulse"/>:
        type==="quiz"?<div className="pulse settings-space"/>:
        <div className={type==="shelf"?"rail":"grid"}>{Array.from({length:type==="shelf"?6:12},(_,i)=>
          <div key={i}><div className="poster pulse"/>{line}</div>)}</div>}
    </>}
  </div>;
}
