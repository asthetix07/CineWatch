import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {ImageResponse} from "next/og";

export const alt = "Cinewatch — Find a movie for your mood";
export const size = {width:1200,height:630};
export const contentType = "image/png";

export default async function Image() {
  const icon = await readFile(join(process.cwd(),"app/icon.png"),"base64");
  return new ImageResponse(
    <div style={{width:"100%",height:"100%",display:"flex",flexDirection:"column",padding:80,
      color:"#F6EBCE",background:"linear-gradient(130deg, #4A1414, #140b09 70%, #263229)"}}>
      <div style={{display:"flex",alignItems:"center",fontSize:45}}>
        <img width={76} height={76} src={"data:image/png;base64,"+icon} style={{marginRight:20}}/>
        Cinewatch
      </div>
      <div style={{display:"flex",fontSize:108,letterSpacing:-5,marginTop:54}}>Find a movie</div>
      <div style={{display:"flex",fontSize:108,letterSpacing:-5,color:"#F8FCAC"}}>for your mood.</div>
    </div>, size);
}
