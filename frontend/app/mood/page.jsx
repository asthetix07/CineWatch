import Quiz from "./quiz";
export default async function Page({searchParams}) {
  const {edit,two} = await searchParams;
  return <Quiz edit={edit==="1"} two={two==="1"}/>;
}
