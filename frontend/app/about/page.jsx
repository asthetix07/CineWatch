import Link from "next/link";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/about", "How Cinewatch Recommends Movies",
  "Learn how your mood, favorite stories and saved movies shape your picks, and what happens when you compare with AI.");

export default function About(){
  return <section className="prose">
    <b>About Cinewatch</b><h1>How your picks work</h1>
    <p>Start with how you want to feel. If you want something comforting, a warm comedy might come first. If you want to stay on the edge of your seat, you might see a thriller instead.</p>
    <h2>Make the list yours</h2>
    <p>Set a time limit, choose languages or skip genres in the <Link href="/mood">mood quiz</Link>. Watching together? Choose a mood each and we’ll look for movies that suit you both.</p>
    <p>Save movies you’d like to see and mark your favorites. We look for similar stories, giving your favorites more say. Movies you’ve watched or hidden stay out of your picks.</p>
    <h2>Compare your options</h2>
    <p>In the <Link href="/compare">Recommendation Lab</Link>, <strong>For you</strong> combines your mood with your taste and viewer ratings. <strong>By mood</strong> focuses on how you want to feel. Choose a movie you like to see <strong>Similar stories</strong>.</p>
    <p>Open <strong>What matters most?</strong> to change your mix. For example, move the Hidden gems slider up to give lesser-known movies a better chance.</p>
    <h2>What happens when I compare with AI?</h2>
    <p>If you confirm, an outside service takes a second look at up to 30 movies we’ve already picked. It receives movie details and a description of the kind of film you want. It keeps a record of that information.</p>
    <p>We leave out your current feelings, viewing history, saved lists and the movie you chose for similar stories. You can always return to your original picks.</p>
    <h2>Your lists and privacy</h2>
    <p>Your lists stay in this browser. To find matches, Cinewatch uses your choices, the movies you save or exclude and the kinds of films you like. Your quiz answers stay in this tab.</p>
    <p>In <Link href="/watchlist">My movies</Link>, you can back up your library, clear your data or share a list. Anyone with the link can see up to ten movies you selected. Changes to your library won’t change a link you’ve already shared.</p>
    <h2>Credits</h2>
    <p><a href="https://www.themoviedb.org/"><strong className="tmdb">TMDB</strong></a></p>
    <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    <p>Streaming availability by <a href="https://www.justwatch.com/">JustWatch</a> via TMDB.</p>
  </section>;
}
