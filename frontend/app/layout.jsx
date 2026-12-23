import "./globals.css";
import localFont from "next/font/local";
import Link from "next/link";
import {LibraryProvider} from "./store";
import {Header} from "./ui";
import {siteUrl} from "./seo";

const inter = localFont({src:"./fonts/inter-latin-wght-normal.woff2", variable:"--inter", weight:"400 750"});
const jakarta = localFont({src:"./fonts/plus-jakarta-sans-latin-wght-normal.woff2", variable:"--jakarta", weight:"500 800"});
const serif = localFont({src:"./fonts/instrument-serif-latin-400-italic.woff2", variable:"--serif", style:"italic", weight:"400", preload:false});
const mono = localFont({src:"./fonts/jetbrains-mono-latin-wght-normal.woff2", variable:"--jetbrains-mono", weight:"400 800"});

export const metadata = {
  metadataBase:new URL(siteUrl),
  applicationName:"Cinewatch",
  title:"Cinewatch",
};
export const viewport = {themeColor:"#140b09",viewportFit:"cover",interactiveWidget:"resizes-content"};
export default function Layout({children}) {
  return <html lang="en" className={[inter.variable,jakarta.variable,serif.variable,mono.variable].join(" ")}>
    <body>
      <div className="atmosphere" aria-hidden="true"/>
      <LibraryProvider>
      <a href="#content" className="skip">Skip to content</a>
      <Header/><main id="content">{children}</main>
      <footer><Link href="/about">About Cinewatch</Link><span>Movie data and artwork by <a href="https://www.themoviedb.org/">TMDB</a></span></footer>
    </LibraryProvider></body>
  </html>;
}
