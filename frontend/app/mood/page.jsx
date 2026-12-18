import Quiz from "./quiz";
import {get} from "../api";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/mood", "Movie Mood Quiz for One or Two",
  "Take a three-step movie quiz. Choose how you want to feel, set a time limit and pick languages to find a film for yourself or a movie night for two.");

export default async function Page({searchParams}) {
  const [{edit,two},options] = await Promise.all([searchParams,get("/moods").catch(()=>null)]);
  return <Quiz edit={edit==="1"} two={two==="1"} initialOptions={options}/>;
}
