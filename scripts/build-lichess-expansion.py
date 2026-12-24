import json
import re
from collections import defaultdict
from pathlib import Path
import pyarrow.parquet as pq

PARQUET = Path('/tmp/lichess-puzzles-0.parquet')
OUT = Path('/tmp/lichess-expanded-endgames.json')
CATALOG = Path('src/lib/data/endgames.ts')
QUOTAS = {
    'basic': 180,
    'pawn': 420,
    'bishop': 320,
    'knight': 280,
    'rook': 500,
    'queen': 320,
    'rook-minor': 300,
    'practical': 220,
}

def material(fen):
    white, black = [], []
    for ch in fen.split()[0]:
        if ch.lower() in '12345678/':
            continue
        if ch.lower() not in 'kp':
            (white if ch.isupper() else black).append(ch.lower())
    side = lambda pieces: ''.join(sorted(pieces)) or 'bare'
    return f'{side(white)} vs {side(black)}'

def has_pawn(fen):
    return any(ch.lower() == 'p' for ch in fen.split()[0])

def classify(fen, themes):
    mat = material(fen)
    a, b = mat.split(' vs ')
    sides = {a, b}
    if sides == {'q', 'bare'}: return 'basic', 'queen-vs-king'
    if sides == {'r', 'bare'}: return 'basic', 'rook-vs-king'
    if sides == {'rr', 'bare'}: return 'basic', 'ladder-mate'
    if sides == {'q', 'b'}: return 'queen', 'queen-vs-bishop'
    if sides == {'q', 'n'}: return 'queen', 'queen-vs-knight'
    if sides == {'q', 'r'}: return 'queen', 'queen-vs-rook'
    if sides == {'bb', 'bare'}: return 'basic', 'two-bishop-mate'
    if sides == {'bn', 'bare'}: return 'basic', 'bishop-and-knight-mate'
    if sides == {'nn', 'bare'} and has_pawn(fen): return 'knight', 'two-knights-vs-pawn'
    if sides == {'r', 'n'}: return 'rook-minor', 'rook-vs-knight'
    if sides == {'r', 'b'}: return 'rook-minor', 'rook-vs-bishop'
    if 'r' in sides and ('br' in sides or 'rb' in sides): return 'rook-minor', 'rook-bishop-vs-rook'
    if sides == {'b', 'b'}: return 'bishop', 'opposite-colored-bishops'
    if sides == {'n', 'n'}: return 'knight', 'knight-vs-knight'
    if sides == {'r', 'r'}: return 'rook', 'practical-rook'
    if 'pawnEndgame' in themes or (a == 'bare' and b == 'bare'):
        if 'promotion' in themes or 'underPromotion' in themes: return 'pawn', 'promotion-races'
        if 'zugzwang' in themes: return 'pawn', 'triangulation'
        if 'defensiveMove' in themes: return 'pawn', 'rook-pawn-exceptions'
        return 'pawn', 'opposition'
    if 'bishopEndgame' in themes: return 'bishop', 'same-colored-bishops'
    if 'knightEndgame' in themes: return 'knight', 'knight-vs-pawns'
    if 'rookEndgame' in themes: return 'rook', 'practical-rook'
    if 'queenEndgame' in themes or 'queenRookEndgame' in themes: return 'queen', 'queen-and-pawn-vs-queen'
    return 'practical', 'conversion-decisions'

def difficulty(family, subtype, themes, rating):
    if subtype in {'queen-vs-bishop', 'queen-vs-knight', 'queen-vs-rook', 'rook-bishop-vs-rook', 'two-knights-vs-pawn'}: return 'advanced'
    if family in {'queen', 'rook-minor', 'practical'}: return 'advanced'
    if family in {'rook', 'bishop', 'knight'}: return 'intermediate'
    return 'beginner' if rating < 1360 else 'intermediate'

text = CATALOG.read_text()
existing = set(re.findall(r'"fen": "([^"]+)"', text))
table = pq.read_table(PARQUET, columns=['PuzzleId','FEN','Moves','Rating','Popularity','Themes'])
pools = defaultdict(list)
for row in table.to_pylist():
    themes = set(row['Themes'] or [])
    if 'endgame' not in themes or row['FEN'] in existing:
        continue
    family, subtype = classify(row['FEN'], themes)
    score = (float(row['Popularity'] or 0) + 100) * 3 + min(int(row['Rating'] or 0), 3000) / 25
    pools[family].append((score, row, subtype))

selected = []
for family, quota in QUOTAS.items():
    pool = sorted(pools[family], key=lambda x: (-x[0], x[1]['PuzzleId']))
    # Interleave popularity bands so a family contains accessible and demanding positions.
    bands = [x for x in pool if int(x[1]['Rating'] or 0) < 1400] + [x for x in pool if 1400 <= int(x[1]['Rating'] or 0) < 1800] + [x for x in pool if int(x[1]['Rating'] or 0) >= 1800]
    picked = []
    used = set()
    for index in range(max(len(bands) * 2, quota * 3)):
        if len(picked) >= quota or not bands:
            break
        candidate = bands[index % len(bands)]
        pid = candidate[1]['PuzzleId']
        if pid in used:
            continue
        used.add(pid); picked.append(candidate)
    selected.extend((family, *candidate) for candidate in picked)

out = []
for index, (family, score, row, subtype) in enumerate(selected, 1):
    themes = row['Themes'] or []
    objective = 'draw' if 'defensiveMove' in themes else 'promote' if 'promotion' in themes else 'win'
    out.append({
        'id': f'lichess-expanded-{row["PuzzleId"]}',
        'title': f'Lichess practical · {subtype.replace("-", " ")}',
        'fen': row['FEN'],
        'moves': row['Moves'].split(),
        'rating': int(row['Rating'] or 0),
        'popularity': int(row['Popularity'] or 0),
        'themes': themes,
        'family': family,
        'subcategory': subtype,
        'difficulty': difficulty(family, subtype, themes, int(row['Rating'] or 0)),
        'objective': objective,
    })
OUT.write_text(json.dumps(out, indent=2))
print(json.dumps({'selected': len(out), 'byFamily': {family: sum(1 for row in out if row['family'] == family) for family in QUOTAS}, 'subcategories': len(set(row['subcategory'] for row in out))}, indent=2))
