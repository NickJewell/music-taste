#!/usr/bin/env python3
"""Grows the song catalogue through cross-genre bridges. See SKILL.md for how to run it.

For each seed song: suggest candidates -> find them on Apple -> fetch Wikipedia -> write -> check ->
fact-check against the source -> embed bridges -> load. Songs load only when complete. Safe to stop and rerun.
"""
import argparse, collections, html, concurrent.futures as cf, datetime, difflib, json, math, os, pathlib, re, subprocess
import sys, tempfile, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
RUNS = ROOT / 'data/grow'
AXES = ['production_warmth', 'arrangement_density', 'harmonic_complexity', 'rhythmic_drive', 'vocal_intimacy', 'emotional_valence', 'lyrical_irony', 'dynamic_contrast']
FAMILIES = ['jazz', 'electronic', 'soul', 'indie', 'folk', 'hip hop', 'rock', 'punk', 'metal', 'reggae', 'blues', 'pop', 'Latin', 'classical', 'global', 'stage and screen']
BANNED = r'masterclass|sonic tapestry|hauntingly|ethereal|genre-defying|timeless|captivating|evocative|\banthem|\bjourney|testament|showcas|soundscape|seamless|\blush\b|\bdelve|\biconic'
EMBED_MODEL, DIM = 'google/gemini-embedding-001', 1536
EMBED_PREFIX = 'A trait that could link two songs from different genres: '
MIN_SIMILARITY = 0.77  # the weakest of the 170 hand-confirmed links scored 0.7747
MAX_PER_ARTIST = 2
ROUNDS = 5
AGENT = {'User-Agent': 'music-catalogue/1.0'}
lock = threading.RLock()


class Stop(Exception):
    """Something every seed would hit, such as a usage limit."""


# ---------- outside services ----------
def env():
    out = {}
    for line in (ROOT / '.env.local').read_text().splitlines():
        m = re.match(r'\s*(\w+)\s*=\s*(.*)', line)
        if m:
            out[m[1]] = m[2].strip().strip('"\'')
    return out


ENV = env()


def http(url, body=None, headers=None, method=None, tries=5, timeout=40, form=None):
    data = urllib.parse.urlencode(form).encode() if form else None if body is None else json.dumps(body).encode()
    for n in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={**AGENT, **(headers or {})}, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors='replace')[:300]
            if e.code not in (403, 408, 429, 500, 502, 503, 504) or n == tries - 1:
                raise RuntimeError(f'{e.code} from {urllib.parse.urlsplit(url).netloc}: {detail}') from None
            wait = e.headers.get('Retry-After') or ''
            time.sleep(min(300, max(5, int(wait))) if wait.isdigit() else min(60, 8 * 2 ** n) if e.code in (403, 429) else 2 ** n)
        except (urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError) as e:
            if n == tries - 1:
                raise RuntimeError(f'{urllib.parse.urlsplit(url).netloc}: {e}') from None
            time.sleep(2 ** n)


def db(path, body=None, prefer=None):
    key = ENV['SUPABASE_SERVICE_ROLE_KEY']
    h = {'apikey': key, 'Content-Type': 'application/json'}
    if key.startswith('eyJ'):
        h['Authorization'] = 'Bearer ' + key
    if prefer:
        h['Prefer'] = prefer
    return http(f"{ENV['NEXT_PUBLIC_SUPABASE_URL']}/rest/v1/{path}", body, h)


def db_all(path):
    out = []
    while True:
        page = db(f'{path}&limit=500&offset={len(out)}')
        out += page
        if len(page) < 500:
            return out


class Pace:
    """Spaces requests out, across all threads."""
    def __init__(self, gap):
        self.gap, self.next, self.lock = gap, 0, threading.Lock()

    def wait(self):
        with self.lock:
            now = time.time()
            at = max(now, self.next)
            self.next = at + self.gap
        time.sleep(at - now)


apple = Pace(1.4)
# Wikimedia allows 10 requests a minute to clients that send no contact details, so ask rarely, for many pages, one request at a time.
wiki, wiki_lock = Pace(6.5), threading.Lock()
writers = threading.Semaphore(12)
CWD = tempfile.mkdtemp(prefix='grow-')


def claude(system, prompt, effort='medium'):
    """One background Claude call on the user's own plan: no tools, no project settings, JSON back."""
    e = {k: v for k, v in os.environ.items() if k not in ('ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN')}
    cmd = ['claude', '-p', '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands',
           '--no-session-persistence', '--output-format', 'json', '--effort', effort, '--system-prompt', system]
    for n in range(3):
        with writers:
            try:
                r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, cwd=CWD, env=e, timeout=600)
            except subprocess.TimeoutExpired:
                continue
        try:
            reply = json.loads(r.stdout)
        except json.JSONDecodeError:
            reply = {'is_error': True, 'result': (r.stdout + r.stderr)[-300:]}
        text = reply.get('result') or ''
        if reply.get('is_error'):
            if re.search(r'usage limit|limit reached|hit your|/login|authenticat|credit', text, re.I):
                raise Stop('Claude: ' + text[:200])
            time.sleep(15 * (n + 1))
            continue
        try:
            return json.JSONDecoder().raw_decode(text[text.index('{'):])[0]
        except ValueError:
            continue
    raise RuntimeError('Claude gave no usable answer')


# ---------- names ----------
def norm(s):
    s = unicodedata.normalize('NFKD', s.lower().replace('&', ' and ').replace('ø', 'o').replace('ß', 'ss'))
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return ' '.join(re.sub(r"[^\w\s]", ' ', re.sub(r"['’`]", '', s)).split())


def bare(title):
    """The title without bracketed or dashed extras such as (Remastered) or - Single Version."""
    t = re.sub(r'\s*[\(\[][^\)\]]*[\)\]]', '', title)
    t = re.sub(r'\s+[-–]\s+.*$', '', t)
    return norm(t) or norm(title)


def lead(artist):
    a = re.split(r'\s+(?:feat\.?|ft\.?|featuring|with)\s+|,|\s+&\s+|\s+and\s+', artist, flags=re.I)[0]
    return re.sub(r'^the ', '', norm(a))


def song_key(artist, title):
    return lead(artist) + '|' + bare(title)


# ---------- finding songs ----------
BAD_VERSION = r'\blive\b|karaoke|tribute|re-?record|in the style of|made famous|cover version|instrumental version|\bdemo\b|remix|\bedit\b.*\bmix\b|sped up|slowed|acoustic version|alternate|rehearsal|outtake|workout|lullaby rendition|8-bit|piano version|taylor.s version|session'

# Refused when they appear in the song's own name, unless we asked for them. An album called "Bonus Track Version" is fine.
OTHER_TAKE = r'instrumental|en vivo|en directo|ao vivo|sing-?a-?long|revisited|alternat\w*|\btake \d+|work in progress|rough mix|early mix|a ?cap+ella|re-?edit|(?:exclusive|expanded) version|\bdub\b|extended|\bclub\b|\bunplugged\b|\bre-?work'
# Mixes that are the ordinary release under another name. A mix named after anyone or anything else is refused.
PLAIN_MIX = r'(?:original|single|album|mono|stereo|radio|special|us|u s|uk|7|inch|version|edit|mix|remaster(?:ed)?|\d{4} remaster(?:ed)?|\s)+'
# Labels that don't change what you hear.
HARMLESS = r'remaster|single version|album version|original|\bmono\b|stereo|\bfeat|\bft\b|featuring|\bwith\b|explicit'


def extras_of(name):
    """The bracketed and dashed parts of a song name."""
    return re.findall(r'[\(\[]([^\)\]]*)[\)\]]', name) + re.findall(r'\s[-–]\s+(.*)$', name)


def wrong_take(name, title):
    """True if Apple's name marks a different recording from the one asked for."""
    asked = norm(title)
    for x in extras_of(name):
        if norm(x) in asked:
            continue
        if any(norm(m[0]) not in asked for m in re.finditer(OTHER_TAKE, x, re.I)):
            return True
        if re.search(r'\bmix\b', x, re.I) and not re.fullmatch(PLAIN_MIX, norm(x)):
            return True
    return False


def labelled(name, title):
    """True if the name carries an extra we can't vouch for, so a plainer match should win."""
    return any(norm(x) not in norm(title) and not re.search(HARMLESS, x, re.I) for x in extras_of(name))


def on_apple(artist, title):
    apple.wait()
    q = urllib.parse.urlencode(dict(term=f'{artist} {title}', media='music', entity='song', limit=25, country='GB'))
    best = None
    for r in http('https://itunes.apple.com/search?' + q)['results']:
        if not r.get('previewUrl') or not r.get('artworkUrl100') or bare(r['trackName']) != bare(title):
            continue
        a, b = lead(artist), re.sub(r'^the ', '', norm(r['artistName']))
        if a not in b and difflib.SequenceMatcher(None, a, lead(r['artistName'])).ratio() < 0.88:
            continue
        # Extras in the name are fine only if we asked for them.
        extras = (r['trackName'] + ' ' + r.get('collectionName', '')).lower()
        if any(m[0] not in title.lower() for m in re.finditer(BAD_VERSION, extras, re.I)):
            continue
        if wrong_take(r['trackName'], title):
            continue
        compilation = bool(re.search(r"greatest|best of|hits|collection|essential|anthology|now that|various|100 |ultimate|gold\b", r.get('collectionName', ''), re.I)) or 'various' in r.get('collectionArtistName', '').lower()
        rank = (labelled(r['trackName'], title), compilation, r.get('releaseDate', '9999')[:10])
        if best is None or rank < best[0]:
            best = (rank, r)
    if not best:
        return None
    r = best[1]
    return dict(id=str(r['trackId']), artist=artist, title=title, album=r.get('collectionName'), apple_artist=r['artistName'], apple_title=r['trackName'],
                artwork_url=r['artworkUrl100'].replace('100x100bb', '600x600bb'), preview_url=r['previewUrl'],
                released=r.get('releaseDate', '')[:10], seconds=r.get('trackTimeMillis', 0) // 1000, apple_genre=r.get('primaryGenreName'))


def plain(wikitext):
    """Readable text from a page's source: the fact box, then the article without markup, references or tables."""
    x = re.sub(r'<!--.*?-->', '', wikitext, flags=re.S)
    x = re.sub(r'<ref[^>/]*/>|<ref[^>]*>.*?</ref>', '', x, flags=re.S | re.I)
    x = re.sub(r"'{2,}", '', x)
    x = re.sub(r'\[\[(?:File|Image|Category):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]', '', x, flags=re.I)
    x = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', x)
    x = re.sub(r'\[https?://\S+ ?([^\]]*)\]', r'\1', x)
    facts = []

    def template(m):
        parts = [s.strip() for s in m[1].split('|')]
        name, args = parts[0].lower(), [s for s in parts[1:] if '=' not in s]
        if name.startswith('infobox'):
            for s in parts[1:]:
                k, _, v = s.partition('=')
                if k.strip().lower() in ('name', 'artist', 'album', 'released', 'recorded', 'genre', 'label', 'writer', 'composer', 'lyricist', 'producer', 'studio', 'venue') and v.strip():
                    facts.append(f"{k.strip()}: {' '.join(v.split())}")
            return ''
        if name in ('hlist', 'flatlist', 'plainlist', 'ubl', 'unbulleted list', 'start date', 'film date'):
            return ', '.join(args).replace('*', ', ')
        if name.startswith(('lang', 'transl', 'nihongo', 'nowrap', 'circa', 'convert', 'cvt', "'")):
            return args[-1] if args and name.startswith(('lang', 'transl')) else ' '.join(args[:2])
        return ''
    for _ in range(8):
        y = re.sub(r'\{\{([^{}]*)\}\}', template, x)
        if y == x:
            break
        x = y
    x = re.sub(r'\{\|.*?\|\}', '', x, flags=re.S)
    x = html.unescape(re.sub(r'<[^>]+>', ' ', x))
    x = re.split(r'\n==+ *(?:References|External links|See also|Further reading|Notes|Footnotes|Track listing|Charts|Certifications|Weekly charts|Personnel|Bibliography)', x)[0]
    x = re.sub(r'[ \t]+', ' ', re.sub(r'\n\s*\n+', '\n', x)).strip()
    return ('Fact box: ' + '; '.join(facts) + '\n' if facts else '') + x


def pages(titles):
    """Fetches many Wikipedia pages in as few requests as possible. Returns {asked title: page}."""
    titles, out = list(dict.fromkeys(t.replace('_', ' ').strip() for t in titles if t and not re.search(r'[#<>\[\]|{}]', t))), {}
    for i in range(0, len(titles), 50):
        ask, more = titles[i:i + 50], {}
        found, moved = {}, {}
        while True:
            q = dict(action='query', prop='revisions|info', rvprop='content', rvslots='main', inprop='url', redirects=1, format='json', formatversion=2, maxlag=5, titles='|'.join(ask), **more)
            with wiki_lock:
                wiki.wait()
                r = http('https://en.wikipedia.org/w/api.php', None, {'Content-Type': 'application/x-www-form-urlencoded'}, form=q, timeout=90)
            if 'query' not in r:
                raise RuntimeError('Wikipedia: ' + str(r.get('error', {}).get('code')))
            for m in r['query'].get('normalized', []) + r['query'].get('redirects', []):
                moved[m['from']] = m['to']
            for p in r['query'].get('pages', []):
                if p.get('revisions'):
                    raw = p['revisions'][0]['slots']['main']['content']
                    if not re.search(r'\{\{\s*(?:[\w ]*disambig|hndis|song disambiguation|set index)', raw, re.I):
                        found[p['title']] = dict(title=p['title'], url=p['fullurl'], raw=raw)
            more = r.get('continue') or {}
            if not more:
                break
        for t in ask:
            to = t
            for _ in range(3):
                to = moved.get(to, to)
            if to in found:
                p = found[to]
                p.setdefault('text', plain(p['raw']) if 'raw' in p else '')
                p.pop('raw', None)
                out[t] = p
    return out


def page_names(c):
    title, artist = c['title'], c['artist']
    return [x.replace('_', ' ').strip() for x in (c.get('song_page') or '', f'{title} ({artist} song)', f'{title} (song)', title)], (c.get('album_page') or '').replace('_', ' ').strip()


def research(c, got):
    """Source text that really is about this song, or None."""
    who, what = lead(c['artist']), bare(c['title'])
    names, album_name = page_names(c)
    parts, urls = [], []
    song = next((p for p in map(got.get, names) if p and who in norm(p['text']) and what in norm(p['title'])
                 and re.search(r'\b(song|single|track|composition|instrumental|recorded|piece|tune)\b', p['text'][:1800], re.I)), None)
    if song:
        parts.append(f"[Page: {song['title']}]\n{song['text'][:7000]}")
        urls.append(song['url'])
    album = got.get(album_name)
    if album and album['url'] not in urls and who in norm(album['text']) and (not song or len(song['text']) < 1800):
        about = [x for x in album['text'].split('\n') if what in norm(x)]
        if about:
            parts.append(f"[Page: {album['title']}]\n{album['text'][:2600]}\n...\n" + '\n'.join(about)[:3000])
            urls.append(album['url'])
    if not parts or sum(map(len, parts)) < 900:
        return None
    return dict(text='\n\n'.join(parts), urls=urls)


# ---------- prompts ----------
def pick_prompt(seed, n, taken, short):
    phrases = '\n'.join(f"{i}. {b['phrase']}" for i, b in enumerate(seed['bridges']))
    return f"""Seed song: {seed['artist']}, "{seed['title']}" ({seed['family']}; {', '.join(seed['genres'])}).
What it is: {seed['hook']} {seed['listen_for']}

Bridge phrases (traits that lead out of its genre):
{phrases}

Suggest {n} real, commercially released songs that share one of these traits and come from OUTSIDE the "{seed['family']}" family.
- The trait must be strong and audible in the song, so a listener hears why the two are linked. Skip loose or clever-only matches.
- Spread them across the three phrases as evenly as good matches allow.
- Use at least five different families, from: {', '.join(f for f in FAMILIES if f != seed['family'])}.
- Mix eras from the 1920s to now, countries, languages, and well-known songs with deep cuts. At most three obvious classics.
- One song per artist. Studio recordings by the original or best-known performer.
- Each needs an English Wikipedia article about the song, or about its album with real detail on the song.
- Only songs you know well enough to describe how they sound.

Already in the catalogue or taken, so do not suggest: {taken}
{short}
Return JSON: {{"songs": [{{"phrase": 0, "artist": "", "title": "", "family": "", "song_page": "exact Wikipedia page title for the song, or empty", "album_page": "exact Wikipedia page title for the album, or empty", "shared": "what a listener hears in both, max 20 words"}}]}}"""


PICK_SYSTEM = 'You are a record collector with encyclopaedic, honest knowledge across every genre and country, choosing songs for a music discovery app. You return only valid JSON.'


def write_system(genres):
    return (ROOT / 'src/lib/dive/writing-guide.md').read_text().replace('{{GENRES}}', ', '.join(genres)).replace('{{FAMILIES}}', ', '.join(FAMILIES))


def packet(s):
    b = s['seed']
    return f"""### id {s['id']}
Song: {s['artist']}, "{s['title']}" (Apple lists: {s['apple_title']} / {s['album']} / {s['released'][:4]} / {s['seconds'] // 60}:{s['seconds'] % 60:02d})
Suggested family: {s['family']} (must not be "{b['family']}")
Linked to: {b['artist']}, "{b['title']}" through its bridge phrase "{b['phrase']}". Shared: {s['shared']}
<source>
{s['source']['text']}
</source>"""


CHECK_SYSTEM = """You are a strict fact-checker for a music magazine. You return only valid JSON.
You get song write-ups and the source text each was written from. For each song check every factual claim in overview, pitch, listen_for, hook, lineage and link_reason: names, dates, places, chart positions, who played or wrote what, causes, quotes, what the lyrics are about, "first", "only", "most".
- A claim passes if the source supports it. A plain description of the sound passes unless the source contradicts it or you know it is wrong for this recording.
- Well-known general background passes only if you are certain. If unsure, it fails.
- Watch for facts moved from one person, song, chart or country to another, and for the source describing a different version.
- Quoted lyrics fail (the title itself is fine). Sentences copied or lightly reworded from the source fail.
Fix each failure by correcting it from the source or cutting it, keeping the voice and 110 to 155 words in the overview. No em or en dashes. Return only the fields you changed.
Set "drop": true only if the source is about a different song or the entry can't be saved.
Return {"songs": [{"id": "", "drop": false, "problems": ["short note"], "fixed": {"overview": "..."}}]} with every song listed, including clean ones."""


# ---------- checks ----------
TEXT_FIELDS = ['overview', 'pitch', 'listen_for', 'hook', 'lineage', 'context', 'link_reason']


def problems(e, s, genres):
    p = []
    try:
        for f in TEXT_FIELDS:
            if not isinstance(e[f], str) or not e[f].strip():
                p.append(f'{f} is empty')
        body = re.sub(r'\*[^*]+\*|"[^"]*"', '', e['overview'])
        for name in (s['title'], s['artist'], s['album'] or ''):
            body = body.replace(name, '') if name else body
        blob = ' '.join([body, e['pitch'], e['listen_for'], e['hook'], e['link_reason'], *e['palette'], *e['bridges'], *e['textures']])
        n = len(e['overview'].split())
        if not 105 <= n <= 165: p.append(f'overview has {n} words, needs 110 to 155')
        if re.search('[—–]', json.dumps(e, ensure_ascii=False)): p.append('contains an em or en dash')
        if m := re.search(BANNED, blob, re.I): p.append(f'banned word "{m[0]}"')
        if re.search(r"\b(?:not just|isn't just|it's not|not only|more than just)\b", e['overview'], re.I): p.append('"not just X" construction in the overview')
        if len(e['pitch'].split()) > 22: p.append('pitch is over 22 words')
        if len(e['listen_for'].split()) > 25: p.append('listen_for is over 25 words')
        if len(e['context'].split()) > 3: p.append('context is over 3 words')
        if sorted(e['axes']) != sorted(AXES) or not all(type(v) is int and 1 <= v <= 10 for v in e['axes'].values()): p.append('axes must be the 8 named scores, whole numbers 1 to 10')
        if len(e['palette']) != 3 or any(not 1 <= len(x.split()) <= 4 for x in e['palette']): p.append('palette needs 3 items of 1 to 4 words')
        if not 3 <= len(e['textures']) <= 5: p.append('textures needs 3 to 5 items')
        if len(set(map(norm, e['bridges']))) != 3 or any(not 2 <= len(x.split()) <= 10 for x in e['bridges']): p.append('bridges needs 3 different phrases of 2 to 10 words')
        tags = e['core'] + e['related']
        if not 1 <= len(e['core']) <= 4: p.append('core needs 1 to 4 genres')
        if not 5 <= len(tags) <= 10 or len(set(tags)) != len(tags): p.append('needs 5 to 10 different genres in total')
        if bad := [g for g in tags if g not in genres]: p.append(f'genres not in the list: {bad}')
        if e['family'] not in FAMILIES: p.append('unknown family')
        elif e['family'] == s['seed']['family']: p.append('family is the same as the linked song')
        if e['confidence'] not in ('high', 'medium'): p.append('confidence is low')
        if len(e['link_reason'].split()) > 25: p.append('link_reason is over 25 words')
        words, src = norm(e['overview']).split(), ' ' + norm(s['source']['text']) + ' '
        for i in range(len(words) - 8):
            if ' ' + ' '.join(words[i:i + 9]) + ' ' in src:
                p.append('copies the source: "' + ' '.join(words[i:i + 9]) + '"')
                break
    except (KeyError, TypeError, AttributeError) as x:
        p.append(f'missing or malformed field: {x}')
    return p


def embed(phrases):
    r = http('https://openrouter.ai/api/v1/embeddings', {'model': EMBED_MODEL, 'dimensions': DIM, 'input': [EMBED_PREFIX + x for x in phrases]},
             {'Authorization': 'Bearer ' + ENV['OPENROUTER_API_KEY'], 'Content-Type': 'application/json'})
    out = []
    for z in sorted(r['data'], key=lambda z: z['index']):
        v = z['embedding'][:DIM]
        size = math.sqrt(sum(a * a for a in v))
        out.append([a / size for a in v])
    assert len(out) == len(phrases) and all(len(v) == DIM for v in out)
    return out


dot = lambda a, b: sum(x * y for x, y in zip(a, b))


# ---------- writing and loading ----------
def write(batch, system, genres, log):
    """Returns the songs that pass every check, with their entries, and why the rest were dropped."""
    ask = '\n\n'.join(map(packet, batch))
    entries, dropped = {}, {}
    todo = {s['id']: s for s in batch}

    def take(reply):
        for e in reply.get('songs', []):
            i = str(e.get('id'))
            if i in todo:
                entries[i] = {**entries.get(i, {}), **{k: v for k, v in e.items() if k != 'id'}}

    def repair(rounds):
        for _ in range(rounds):
            bad = {i: problems(entries.get(i, {}), s, genres) for i, s in todo.items()}
            bad = {i: p for i, p in bad.items() if p}
            for i in [i for i, p in bad.items() if any('confidence is low' in x or 'same as the linked' in x for x in p)]:
                dropped[i] = '; '.join(bad.pop(i))
                todo.pop(i)
            if not bad:
                return
            take(claude(system, 'Fix only the listed problems in these entries and return each corrected entry in full, as {"songs": [...]}.\n\n' + '\n\n'.join(
                f"{packet(todo[i])}\nCurrent entry: {json.dumps(entries.get(i, {}), ensure_ascii=False)}\nProblems: {'; '.join(p)}" for i, p in bad.items())))
        for i, s in list(todo.items()):
            if p := problems(entries.get(i, {}), s, genres):
                dropped[i] = '; '.join(p)
                todo.pop(i)

    take(claude(system, f'Write entries for these {len(batch)} songs. Return {{"songs": [...]}}.\n\n{ask}'))
    repair(2)
    if todo:
        result = claude(CHECK_SYSTEM, '\n\n'.join(f"{packet(s)}\nWrite-up: {json.dumps({f: entries[i][f] for f in TEXT_FIELDS}, ensure_ascii=False)}" for i, s in todo.items()))
        seen = {str(r.get('id')): r for r in result.get('songs', [])}
        for i in list(todo):
            r = seen.get(i)
            if not r or r.get('drop'):
                dropped[i] = 'fact-check: ' + '; '.join(r.get('problems', []) if r else ['not checked'])
                todo.pop(i)
                continue
            entries[i].update({k: v for k, v in (r.get('fixed') or {}).items() if k in TEXT_FIELDS})
            entries[i]['fact_check'] = r.get('problems', [])
        repair(1)
    return [{**s, 'entry': entries[i]} for i, s in todo.items()], dropped


def link_up(songs, system):
    """Embeds the bridges and picks the phrase that answers the seed's. Rewords it once if they don't match closely enough."""
    good, dropped = [], {}
    for attempt in range(2):
        if not songs:
            break
        vecs = embed([b for s in songs for b in s['entry']['bridges']])
        weak = []
        for n, s in enumerate(songs):
            s['vectors'] = vecs[n * 3:n * 3 + 3]
            s['similarity'] = dot(s['vectors'][0], s['seed']['vector'])  # the first phrase is the linking one
            (good if s['similarity'] >= MIN_SIMILARITY else weak).append(s)
        if attempt == 0 and weak:
            r = claude(system, 'The first bridge phrase of each song should name the same trait as the linked song\'s phrase, in different words but close enough that anyone sees the match. Reword it (2 to 10 words, still true of the song). Return {"songs": [{"id": "", "phrase": ""}]}.\n\n' + '\n'.join(
                f"id {s['id']}: {s['artist']}, {s['title']}. Linked phrase: \"{s['seed']['phrase']}\". Current: \"{s['entry']['bridges'][0]}\". Reason: {s['entry']['link_reason']}" for s in weak), 'low')
            new = {str(x['id']): x['phrase'] for x in r.get('songs', [])}
            for s in weak:
                x = new.get(s['id'], '')
                if 2 <= len(x.split()) <= 10 and not re.search('[—–]', x) and norm(x) not in map(norm, s['entry']['bridges'][1:]):
                    s['entry']['bridges'][0] = x
        songs = weak
    for s in songs:
        dropped[s['id']] = f"bridge match too weak ({s['similarity']:.2f})"
    return good, dropped


def load(songs, genre_ids):
    if not songs:
        return
    rows = []
    for s in songs:
        e = s['entry']
        axes = {a: e['axes'][a] for a in AXES}
        rows.append(dict(itunes_track_id=s['id'], artist=s['artist'], title=s['title'], album=s['album'], artwork_url=s['artwork_url'], preview_url=s['preview_url'],
                         scene_family=e['family'], knowledge_confidence=e['confidence'], axes=axes, axes_vector=json.dumps([round((v - 1) / 9, 4) for v in axes.values()]),
                         sonic_textures=e['textures'], structural_hook=e['hook'], cross_genre_bridges=e['bridges'], scene_lineage=e['lineage'], listening_context=e['context'],
                         tasting_notes=dict(pitch=e['pitch'], listen_for=e['listen_for'], palette=e['palette']), overview=e['overview'], overview_sources=s['source']['urls']))
    skip = 'resolution=ignore-duplicates,return=minimal'
    db('tracks?on_conflict=itunes_track_id', rows, skip)
    ids = {r['itunes_track_id']: r['id'] for r in db('tracks?select=id,itunes_track_id&itunes_track_id=in.(' + ','.join(s['id'] for s in songs) + ')')}
    db('track_genres?on_conflict=track_id,genre_id', [dict(track_id=ids[s['id']], genre_id=genre_ids[g], is_primary=n == 0, strength='core' if n < len(s['entry']['core']) else 'related', source='claude')
        for s in songs for n, g in enumerate(s['entry']['core'] + s['entry']['related'])], skip)
    db('track_bridges?on_conflict=track_id,phrase', [dict(track_id=ids[s['id']], phrase=b, embedding='[' + ','.join(f'{x:.6f}' for x in v) + ']', embedding_model=EMBED_MODEL)
        for s in songs for b, v in zip(s['entry']['bridges'], s['vectors'])], skip)
    bridges = {(b['track_id'], b['phrase']): b['id'] for b in db('track_bridges?select=id,track_id,phrase&track_id=in.(' + ','.join(ids.values()) + ')')}
    links = []
    for s in songs:
        a, b = sorted([s['seed']['bridge_id'], bridges[ids[s['id']], s['entry']['bridges'][0]]])
        links.append(dict(bridge_a=a, bridge_b=b, reason=s['entry']['link_reason'], similarity=round(s['similarity'], 4)))
    db('bridge_links?on_conflict=bridge_a,bridge_b', links, skip)
    for s in songs:
        s['track_id'] = ids[s['id']]


# ---------- a run ----------
def expanded_before(run):
    done = set()
    for f in RUNS.glob('*/seeds.json'):
        if f.parent.name != run:
            done |= {s['id'] for s in json.loads(f.read_text())}
    return done


def choose_seeds(run, count, repeats):
    skip = set() if repeats else expanded_before(run)
    rows = db_all('tracks?select=id,artist,title,scene_family,global_elo,global_battles,star_average,structural_hook,tasting_notes,track_genres(is_primary,genres(name)),track_bridges(id,phrase)&order=id')
    links = collections.Counter(i for l in db_all('bridge_links?select=bridge_a,bridge_b&order=bridge_a,bridge_b') for i in (l['bridge_a'], l['bridge_b']))
    rows = [r for r in rows if r['id'] not in skip and r['track_bridges']]
    # Highest global ELO first. Ties: community stars, then the best-connected songs, then title.
    rows.sort(key=lambda r: (-r['global_elo'], -(r['star_average'] or 0), -sum(links[b['id']] for b in r['track_bridges']), r['title'], r['id']))
    return [dict(id=r['id'], artist=r['artist'], title=r['title'], family=r['scene_family'], elo=round(r['global_elo']), battles=r['global_battles'], stars=r['star_average'], hook=r['structural_hook'] or '',
                 listen_for=r['tasting_notes'].get('listen_for', ''), genres=[g['genres']['name'] for g in sorted(r['track_genres'], key=lambda g: not g['is_primary'])], bridges=r['track_bridges'][:3]) for r in rows[:count]]


class Run:
    def __init__(self, name, seeds, per, repeats):
        self.dir, self.per, self.stop = RUNS / name, per, None
        (self.dir / 'songs').mkdir(parents=True, exist_ok=True)
        f = self.dir / 'seeds.json'
        if f.exists():
            self.seeds = json.loads(f.read_text())
            if len(self.seeds) < seeds:  # a pilot being widened
                have = {s['id'] for s in self.seeds}
                self.seeds += [s for s in choose_seeds(name, seeds, repeats) if s['id'] not in have][:seeds - len(self.seeds)]
        else:
            self.seeds = choose_seeds(name, seeds, repeats)
        f.write_text(json.dumps(self.seeds, indent=1, ensure_ascii=False))
        tree = db_all('genres?select=id,name,wikidata_id&order=id')
        self.genres = {g['name']: g['id'] for g in tree}
        self.system = write_system(list(self.genres))
        self.taken, self.artists, self.apple_ids, self.names = set(), collections.Counter(), set(), []
        for t in db_all('tracks?select=artist,title,itunes_track_id&order=id'):
            self.claim(t['artist'], t['title'], t['itunes_track_id'])
        self.done = collections.defaultdict(list)
        for x in (self.dir / 'songs').glob('*.json'):
            s = json.loads(x.read_text())
            self.done[s['seed']['id']].append(s['id'])
        self.vectors = {}
        ids = [b['id'] for s in self.seeds for b in s['bridges']]
        for i in range(0, len(ids), 60):
            for b in db('track_bridges?select=id,embedding&id=in.(' + ','.join(map(str, ids[i:i + 60])) + ')'):
                self.vectors[b['id']] = json.loads(b['embedding'])

    def claim(self, artist, title, apple_id=None):
        with lock:
            key = song_key(artist, title)
            if key in self.taken or (apple_id and apple_id in self.apple_ids):
                return False
            if len(self.apple_ids) and apple_id and not self.loading_catalogue and self.artists[lead(artist)] >= MAX_PER_ARTIST:
                return False
            self.taken.add(key)
            self.artists[lead(artist)] += 1
            self.names.append(f'{artist}: {title}')
            if apple_id:
                self.apple_ids.add(apple_id)
            return True

    loading_catalogue = True

    def log(self, text):
        line = f'{datetime.datetime.now():%H:%M:%S} {text}'
        with lock, open(self.dir / 'log.txt', 'a') as f:
            f.write(line + '\n')
        print(line, flush=True)

    def reject(self, seed, c, why):
        with lock, open(self.dir / 'rejected.jsonl', 'a') as f:
            f.write(json.dumps(dict(seed=seed['title'], artist=c['artist'], title=c['title'], why=why), ensure_ascii=False) + '\n')

    def find(self, seed, need, tried):
        with lock:
            taken = '; '.join(self.names)
        short = f"Also already tried and unusable: {'; '.join(tried)}." if tried else ''
        found, hits = [], []
        for c in claude(PICK_SYSTEM, pick_prompt(seed, need, taken, short), 'low').get('songs', []):
            try:
                c['artist'], c['title'], c['phrase'] = c['artist'].strip(), c['title'].strip(), int(c['phrase'])
                bridge = seed['bridges'][c['phrase']]
            except (KeyError, IndexError, ValueError, TypeError, AttributeError):
                continue
            tried.append(f"{c['artist']}: {c['title']}")
            if c.get('family') not in FAMILIES or c['family'] == seed['family']:
                self.reject(seed, c, 'same or unknown family')
                continue
            with lock:
                if song_key(c['artist'], c['title']) in self.taken or self.artists[lead(c['artist'])] >= MAX_PER_ARTIST:
                    self.reject(seed, c, 'already have it, or enough by this artist')
                    continue
            a = on_apple(c['artist'], c['title'])
            if not a:
                self.reject(seed, c, 'no matching studio version with a preview on Apple')
                continue
            hits.append((c, bridge, a))
        names = [n for c, _, _ in hits for n in (*page_names(c)[0], page_names(c)[1])]
        got = pages(names) if hits else {}
        for c, bridge, a in hits:
            src = research(c, got)
            if not src:
                self.reject(seed, c, 'no Wikipedia text about this song')
                continue
            if not self.claim(c['artist'], c['title'], a['id']):
                self.reject(seed, c, 'taken while checking')
                continue
            found.append({**a, 'family': c['family'], 'shared': c.get('shared', ''), 'source': src,
                          'seed': dict(id=seed['id'], artist=seed['artist'], title=seed['title'], family=seed['family'], phrase=bridge['phrase'], bridge_id=bridge['id'], vector=self.vectors[bridge['id']])})
        return found

    def expand(self, seed):
        n, tried = len(self.done[seed['id']]), []
        for turn in range(ROUNDS):
            need = self.per - n
            if need <= 0 or self.stop:
                break
            try:
                found = self.find(seed, min(18, need + max(3, need // 2)), tried)
                # Keep the spread across the seed's phrases, and hold no more than we need.
                order = collections.defaultdict(list)
                for s in found:
                    order[s['seed']['bridge_id']].append(s)
                mixed = [q[i] for i in range(len(found)) for q in order.values() if i < len(q)]
                keep, spare = mixed[:need], mixed[need:]
                for s in spare:
                    self.release(s)
                for i in range(0, len(keep), 5):
                    if self.stop:
                        break
                    batch = keep[i:i + 5]
                    songs, d1 = write(batch, self.system, self.genres, self.log)
                    songs, d2 = link_up(songs, self.system)
                    for s in batch:
                        if why := {**d1, **d2}.get(s['id']):
                            self.reject(seed, s, why)
                            self.release(s)
                    load(songs, self.genres)
                    for s in songs:
                        s.pop('vectors')
                        s['seed'].pop('vector', None)
                        (self.dir / 'songs' / f"{s['id']}.json").write_text(json.dumps(s, indent=1, ensure_ascii=False))
                        self.done[seed['id']].append(s['id'])
                    n += len(songs)
            except Stop as x:
                self.stop = str(x)
            except Exception as x:
                self.log(f"{seed['title']}: round {turn + 1} failed: {type(x).__name__} {x}")
        self.log(f"{seed['title']} ({seed['artist']}): {n} of {self.per}. Total {sum(map(len, self.done.values()))}")

    def release(self, s):
        with lock:
            self.taken.discard(song_key(s['artist'], s['title']))
            self.apple_ids.discard(s['id'])
            self.artists[lead(s['artist'])] -= 1
            if (x := f"{s['artist']}: {s['title']}") in self.names:
                self.names.remove(x)

    def go(self, workers):
        self.loading_catalogue = False
        self.log(f'Started: {len(self.seeds)} seeds, {self.per} songs each, {sum(map(len, self.done.values()))} already done')
        with cf.ThreadPoolExecutor(workers) as pool:
            list(pool.map(self.expand, self.seeds))
        self.log('STOPPED EARLY: ' + self.stop if self.stop else 'Finished writing')


# ---------- after a run ----------
def songs_of(run):
    return [json.loads(f.read_text()) for f in sorted((RUNS / run / 'songs').glob('*.json'))]


def verify(run):
    """Reads every song of a run back from the live database and checks nothing is missing."""
    want = {s['id']: s for s in songs_of(run)}
    ids, rows = list(want), []
    for i in range(0, len(ids), 60):
        rows += db('tracks?select=id,itunes_track_id,artist,title,album,artwork_url,preview_url,axes,axes_vector,sonic_textures,structural_hook,cross_genre_bridges,scene_family,scene_lineage,listening_context,tasting_notes,overview,overview_sources,knowledge_confidence,track_genres(is_primary),track_bridges(id,phrase,embedding_model)&itunes_track_id=in.(' + ','.join(ids[i:i + 60]) + ')')
    links = {(l['bridge_a'], l['bridge_b']) for l in db_all('bridge_links?select=bridge_a,bridge_b&order=bridge_a,bridge_b')}
    linked = {i for l in links for i in l}
    empty = {b['id'] for b in db_all('track_bridges?select=id&embedding=is.null&order=id')}
    bad = [f"missing from the database: {want[i]['title']}" for i in ids if i not in {r['itunes_track_id'] for r in rows}]
    for r in rows:
        p = [k for k in ('artwork_url', 'preview_url', 'album', 'axes_vector', 'structural_hook', 'scene_family', 'scene_lineage', 'listening_context', 'overview', 'overview_sources', 'knowledge_confidence', 'sonic_textures') if not r[k]]
        if len(r['axes']) != 8 or None in r['axes'].values(): p.append('scores')
        if not 5 <= len(r['track_genres']) <= 10 or sum(g['is_primary'] for g in r['track_genres']) != 1: p.append('genres')
        if len(r['track_bridges']) != 3 or any(b['id'] in empty for b in r['track_bridges']): p.append('bridges')
        if not any(b['id'] in linked for b in r['track_bridges']): p.append('no link')
        s = want[r['itunes_track_id']]
        mine = next((b['id'] for b in r['track_bridges'] if b['phrase'] == s['entry']['bridges'][0]), None)
        if not mine or tuple(sorted([mine, s['seed']['bridge_id']])) not in links: p.append('no link to its seed')
        if not {'pitch', 'listen_for', 'palette'} <= set(r['tasting_notes']): p.append('tasting notes')
        if p: bad.append(f"{r['artist']}: {r['title']}: {', '.join(p)}")
    every = db_all('tracks?select=artist,title&order=id')
    twice = [k for k, n in collections.Counter(song_key(t['artist'], t['title']) for t in every).items() if n > 1]
    print(f'{len(rows)} of {len(want)} songs live and checked. {len(every)} songs in the catalogue. {len(bad)} incomplete, {len(twice)} duplicated.')
    print('\n'.join(bad[:40] + twice[:20]))
    return not bad and not twice


def review(run):
    songs = songs_of(run)
    out = [f'# Songs added in run {run}', '', f'{len(songs)} songs. Facts come from the listed sources. Descriptions of the sound are Claude\'s and need a listener\'s ear.']
    for seed in json.loads((RUNS / run / 'seeds.json').read_text()):
        mine = [s for s in songs if s['seed']['id'] == seed['id']]
        out += ['', f"# From {seed['title']} ({seed['artist']})"]
        for s in mine:
            e = s['entry']
            out += ['', f"## {s['artist']}: {s['title']}", '', e['overview'], '', f"**Link:** \"{s['seed']['phrase']}\" to \"{e['bridges'][0]}\". {e['link_reason']}  ", f"**Pitch:** {e['pitch']}  ", f"**Listen for:** {e['listen_for']}  ",
                    f"**Genres:** **{e['core'][0]}**, {', '.join(e['core'][1:] + e['related'])}  ", '**Scores:** ' + ', '.join(f"{a.replace('_', ' ')} {e['axes'][a]}" for a in AXES) + '  ',
                    f"**Preview:** {s['apple_title']}, {s['album']} ({s['released'][:4]}). Confidence: {e['confidence']}.  ", '**Sources:** ' + ' '.join(s['source']['urls'])]
    (RUNS / run / 'review.md').write_text('\n'.join(out) + '\n')
    count = lambda f: ', '.join(f'{k} {v}' for k, v in collections.Counter(map(f, songs)).most_common())
    print('Families:', count(lambda s: s['entry']['family']))
    print('Decades:', count(lambda s: s['released'][:3] + '0s'))
    print('Confidence:', count(lambda s: s['entry']['confidence']), '| fact-check changed', sum(bool(s['entry'].get('fact_check')) for s in songs))
    print('Review file:', RUNS / run / 'review.md')


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument('command', choices=['seeds', 'run', 'verify', 'review'])
    a.add_argument('--run', default=f'{datetime.date.today()}', help='name of the run; reuse it to resume')
    a.add_argument('--seeds', type=int, default=50)
    a.add_argument('--per', type=int, default=10)
    a.add_argument('--workers', type=int, default=12, help='seeds worked on at once')
    a.add_argument('--repeat-seeds', action='store_true', help='allow songs that earlier runs already expanded')
    o = a.parse_args()
    if o.command == 'seeds':
        for n, s in enumerate(choose_seeds(o.run, o.seeds, o.repeat_seeds), 1):
            print(n, s['elo'], s['stars'] or '-', f"{s['artist']}: {s['title']}")
    elif o.command == 'run':
        r = Run(o.run, o.seeds, o.per, o.repeat_seeds)
        r.go(o.workers)
        ok = verify(o.run)
        review(o.run)
        sys.exit(2 if r.stop else 0 if ok else 1)
    elif o.command == 'verify':
        sys.exit(0 if verify(o.run) else 1)
    else:
        review(o.run)
