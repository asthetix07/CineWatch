export const dayMs = 24 * 60 * 60 * 1000;

// Keep the banner independent of live feeds and their changing order.
const movies = [
  {id:438631, title:"Dune", year:2021, backdrop:"/jYEW5xZkZk2WTrdbMGAPFuBqbDc.jpg"},
  {id:129, title:"Spirited Away", year:2001, backdrop:"/Ab8mkHmkYADjU7wQiOkia9BzGvS.jpg"},
  {id:546554, title:"Knives Out", year:2019, backdrop:"/4HWAQu28e2yaWrtupFPGFkdNU7V.jpg"},
  {id:361743, title:"Top Gun: Maverick", year:2022, backdrop:"/AaV1YIdWKnjAIAOe8UUKBFm327v.jpg"},
  {id:20453, title:"3 Idiots", year:2009, backdrop:"/u7kuUaySqXBVAtqEl9vkTkAzHV9.jpg"},
  {id:603, title:"The Matrix", year:1999, backdrop:"/oMsxZEvz9a708d49b6UdZK1KAo5.jpg"},
  {id:313369, title:"La La Land", year:2016, backdrop:"/qJeU7KM4nT2C1WpOrwPcSDGFUWE.jpg"},
  {id:329, title:"Jurassic Park", year:1993, backdrop:"/79bJL9ydAMYVltuNTt4VhxORqIz.jpg"},
  {id:10681, title:"WALL·E", year:2008, backdrop:"/fK5ssgvtI43z19FoWigdlqgpLRE.jpg"},
  {id:155, title:"The Dark Knight", year:2008, backdrop:"/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg"},
  {id:360814, title:"Dangal", year:2016, backdrop:"/5qjbu7po6eqLNd4kUPAyIpFRwQK.jpg"},
  {id:329865, title:"Arrival", year:2016, backdrop:"/5B14ls1dftgOyTSRdzV9EPCa5pR.jpg"},
  {id:2062, title:"Ratatouille", year:2007, backdrop:"/xgDj56UWyeWQcxQ44f5A3RTWuSs.jpg"},
  {id:76341, title:"Mad Max: Fury Road", year:2015, backdrop:"/8yACFuo4OaIiKr9hHFlmPcGalKx.jpg"},
  {id:597, title:"Titanic", year:1997, backdrop:"/rzdPqYx7Um4FUZeD8wpXqjAUcEm.jpg"},
  {id:27205, title:"Inception", year:2010, backdrop:"/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg"},
  {id:354912, title:"Coco", year:2017, backdrop:"/askg3SMvhqEl4OL52YuvdtY40Yb.jpg"},
  {id:98, title:"Gladiator", year:2000, backdrop:"/3ZVEtQxVPpEp5LNpAULDcxadTU3.jpg"},
  {id:372058, title:"Your Name.", year:2016, backdrop:"/dIWwZW7dJJtqC6CgWzYkNVKIUm8.jpg"},
  {id:286217, title:"The Martian", year:2015, backdrop:"/3dPhs7hUnQLphDFzdkD407VZDYo.jpg"},
  {id:496243, title:"Parasite", year:2019, backdrop:"/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg"},
  {id:105, title:"Back to the Future", year:1985, backdrop:"/5bzPWQ2dFUl2aZKkp7ILJVVkRed.jpg"},
  {id:157336, title:"Interstellar", year:2014, backdrop:"/pbrkL804c8yAv3zBZR4QPEafpAR.jpg"},
  {id:579974, title:"RRR", year:2022, backdrop:"/77GGKq6Ixq6ZiqBM6XcPZgQmiN2.jpg"},
  {id:14160, title:"Up", year:2009, backdrop:"/hGGC9gKo7CFE3fW07RA587e5kol.jpg"},
  {id:335984, title:"Blade Runner 2049", year:2017, backdrop:"/uKbX1ha7KWyTecvpPpRCB3iFfj3.jpg"},
  {id:244786, title:"Whiplash", year:2014, backdrop:"/vNXGrknx4GjWLgmuNTftWZluIUl.jpg"},
  {id:19995, title:"Avatar", year:2009, backdrop:"/vL5LR6WdxWPjLPFRLe133jXWsh5.jpg"},
  {id:13, title:"Forrest Gump", year:1994, backdrop:"/qdIMHd4sEfJSckfVJfKQvisL02a.jpg"},
  {id:11, title:"Star Wars", year:1977, backdrop:"/zqkmTXzjkAgXmEWLRsY4UpTWCeo.jpg"},
];

export function dailyMovie(time) {
  return movies[Math.floor(time / dayMs) % movies.length];
}

export function untilMidnightUTC(time) {
  return dayMs - time % dayMs;
}
