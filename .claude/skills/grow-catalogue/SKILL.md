---
name: grow-catalogue
description: Grow the Music Taste song catalogue in the background. Takes the highest-ELO songs, follows their bridge phrases into other genres, and adds new, fully written songs to the live Supabase database (50 seeds x 10 songs by default). Use when the user asks to grow, seed, populate or expand the catalogue, add more songs through bridges, or runs /grow-catalogue.
---

# Grow the catalogue

Adds songs to the **live** database. A request to run this skill is the go-ahead to add songs. It isn't a go-ahead to change the schema or genre tree, deploy, commit or push.

## Run it

From the project root, in the background (`run_in_background: true`), so the user can carry on:

```bash
caffeinate -i python3 .claude/skills/grow-catalogue/grow.py run --run 2027-01-15-weekly --seeds 50 --per 10
```

- `--run` names the run. **Use the same name to resume** after a stop; finished songs are kept and never written twice.
- `--seeds` and `--per` set the size. For a small test use `--seeds 1`, then rerun the same name with more seeds.
- `--repeat-seeds` allows songs that earlier runs already expanded. Without it, each run moves on to the next highest songs.
- `grow.py seeds --seeds 50` lists the seeds without changing anything. Show this first if the user wants to see them.

Exit codes: 0 all good, 1 something is incomplete (see the output), 2 stopped early, usually a Claude usage limit. For 2, tell the user and resume with the same name later.

## What it does

1. **Seeds:** highest global ELO first. Ties go to the higher community star average, then the most bridge links, then title.
2. **Candidates:** songs that share one of the seed's three bridge phrases and come from a different genre family. No duplicates, and at most two songs per artist.
3. **Apple:** the original studio version, with a preview and artwork. Live, karaoke, remix and re-recorded versions are refused.
4. **Source:** Wikipedia text that is really about the song. No source means no song.
5. **Writing:** overview, tasting notes, 8 scores, 5 to 10 genres and 3 bridges, following `src/lib/dive/writing-guide.md`, which the app's music dives use too.
6. **Checks:** format, style and copying are checked by script. A separate fact-check compares every claim with the source and corrects or drops it.
7. **Bridges:** embedded with the same model as the rest. The link to the seed must be at least as close as the weakest link confirmed by hand.
8. **Loading:** songs load a few at a time, and only when complete. Rejected songs are replaced, over up to five rounds per seed.

Writing uses the user's Claude plan through `claude -p`, with no tools. Only the embeddings use OpenRouter, for a very small cost. It needs `.env.local` with the Supabase URL and secret key and `OPENROUTER_API_KEY`. Never print those values.

## When it finishes

Every run ends by reading each song back from the live database. Then:

1. Read `data/grow/<run>/log.txt` for seeds that fell short and `rejected.jsonl` for why. If any did, rerun the same name once.
2. Read about ten random entries in `data/grow/<run>/review.md` for tone and accuracy. Fix the guide if a fault keeps recurring.
3. Tell the user how many songs were added, the spread of genres and decades, anything short or doubtful, and where the review file is. Say that descriptions of the sound still need a human ear.

`python3 .claude/skills/grow-catalogue/grow.py verify --run <name>` repeats the check on its own.
