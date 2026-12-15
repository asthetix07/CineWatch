GENRES = {28:"Action",12:"Adventure",16:"Animation",35:"Comedy",80:"Crime",99:"Documentary",
          18:"Drama",10751:"Family",14:"Fantasy",36:"History",27:"Horror",10402:"Music",
          9648:"Mystery",10749:"Romance",878:"Science Fiction",10770:"TV Movie",
          53:"Thriller",10752:"War",37:"Western"}
CURRENT = {
    "happy":"laughter", "sad":"comfort", "stressed":"relaxation", "bored":"excitement",
    "lonely":"comfort", "excited":"excitement", "romantic":"romance", "tired":"relaxation",
    "curious":"mind_bending", "nostalgic":"emotional"
}
# Label, positive description, supporting and conflicting genres, preferred intensity.
MOODS = {
    "comfort": ("Comfort me", "warm friendships, kindness, belonging and personal growth", [10751,16,35], [27,80,10752,53], .15),
    "laughter": ("Make me laugh", "funny comedy with absurd situations, humor and playful conflict", [35], [27,10752,53], .35),
    "inspiration": ("Inspire me", "inspiring achievement, perseverance, overcoming obstacles, hope and redemption", [18,36,99,10402], [27,53], .45),
    "excitement": ("Keep me on edge", "fast-paced adventure, action, suspense, chase and survival", [28,12,53], [10749], .95),
    "mind_bending": ("Blow my mind", "complex mysteries, time travel, psychological puzzles and alternative realities", [878,9648,53], [10751], .75),
    "romance": ("Give me butterflies", "romantic relationships, intimacy, attraction, falling in love", [10749], [27,10752], .25),
    "escapism": ("Help me escape", "fantasy quests, magical adventures, exploration of imaginative worlds", [14,12,878,16], [99,10752], .55),
    "relaxation": ("Help me relax", "gentle humor, friendship, peaceful everyday life with little conflict", [35,10751,16,10402], [27,53,10752,80,28], .05),
    "emotional": ("Make me emotional", "moving family drama, human relationships, sacrifice, grief and loss", [18,10749], [28,27], .55),
    "fear": ("Scare me", "horror, haunting, supernatural threats, terrifying suspense and danger", [27,53], [35,10751,16], 1.)
}
WEIGHTS = {
    "reference": dict(mood=35, story=25, genre=15, quality=10, personal=10, novelty=5),
    "solo": dict(mood=50, genre=20, quality=15, personal=10, novelty=5),
}
