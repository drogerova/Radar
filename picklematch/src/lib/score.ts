// Client-side mirror of public.validate_games (the database is authoritative).
export type Game = [number, number];
export type ScoreRules = { bestOf: 1 | 3; target: 11 | 15 | 21; winBy: 1 | 2 };

export function validateGames(games: Game[], r: ScoreRules): { winner?: 1 | 2; error?: string } {
  const need = r.bestOf === 3 ? 2 : 1;
  if (games.length === 0) return { error: 'Zadejte alespoň jednu hru.' };
  if (games.length > r.bestOf) return { error: `Zápas na ${r.bestOf} hry nemůže mít ${games.length} her.` };
  let w1 = 0, w2 = 0;
  for (let i = 0; i < games.length; i++) {
    if (w1 >= need || w2 >= need) return { error: 'Zápas už byl rozhodnut, další hra je navíc.' };
    const [a, b] = games[i];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return { error: `Hra ${i + 1} má neplatné skóre.` };
    const hi = Math.max(a, b), lo = Math.min(a, b);
    if (hi === lo) return { error: `Hra ${i + 1} nemůže skončit remízou.` };
    if (hi < r.target) return { error: `Hra ${i + 1}: vítěz musí získat alespoň ${r.target} bodů.` };
    if (r.winBy === 2) {
      if (hi - lo < 2) return { error: `Hra ${i + 1}: je potřeba vyhrát o dva body.` };
      if (hi > r.target && hi - lo !== 2) return { error: `Hra ${i + 1}: v prodloužení končí hra rozdílem přesně dvou bodů.` };
    } else if (hi !== r.target) {
      return { error: `Hra ${i + 1}: hraje se do ${r.target} bodů.` };
    }
    if (a > b) w1++; else w2++;
  }
  if (w1 < need && w2 < need) return { error: 'Zápas ještě nemá vítěze – doplňte rozhodující hru.' };
  return { winner: w1 > w2 ? 1 : 2 };
}
