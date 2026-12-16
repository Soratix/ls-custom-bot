/** Incrustation d'un avatar rond dans une bannière PNG, en JavaScript pur (aucun module à compiler). */
import { PNG } from 'pngjs';

export interface Cercle {
  x: number;
  y: number;
  r: number;
  /** Anneau autour de l'avatar : couleur RVB et épaisseur en pixels. */
  anneau?: { couleur: number; epaisseur: number };
}

export const lirePng = (data: Buffer): PNG => PNG.sync.read(data);

function melanger(img: PNG, x: number, y: number, rgb: readonly [number, number, number], alpha: number): void {
  if (alpha <= 0 || x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  for (let c = 0; c < 3; c++) img.data[i + c] = Math.round(img.data[i + c]! * (1 - alpha) + rgb[c]! * alpha);
  img.data[i + 3] = Math.max(img.data[i + 3]!, Math.round(alpha * 255));
}

/** Couleur de l'avatar en un point, par interpolation entre les quatre pixels voisins. */
function echantillon(src: PNG, u: number, v: number): [number, number, number, number] {
  const x = Math.min(Math.max(u, 0), src.width - 1);
  const y = Math.min(Math.max(v, 0), src.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, src.width - 1);
  const y1 = Math.min(y0 + 1, src.height - 1);
  const fx = x - x0;
  const fy = y - y0;
  const lire = (px: number, py: number, c: number) => src.data[(py * src.width + px) * 4 + c]!;
  return [0, 1, 2, 3].map((c) => (lire(x0, y0, c) * (1 - fx) + lire(x1, y0, c) * fx) * (1 - fy) + (lire(x0, y1, c) * (1 - fx) + lire(x1, y1, c) * fx) * fy) as [number, number, number, number];
}

/** Retourne une nouvelle image PNG ; la bannière fournie n'est pas modifiée. */
export function incruster(banniere: PNG, avatar: PNG, { x: cx, y: cy, r, anneau }: Cercle): Buffer {
  const img = new PNG({ width: banniere.width, height: banniere.height });
  banniere.data.copy(img.data);
  const cote = Math.min(avatar.width, avatar.height);
  const ox = (avatar.width - cote) / 2;
  const oy = (avatar.height - cote) / 2;
  const bord = r + (anneau?.epaisseur ?? 0);
  const rgb = [((anneau?.couleur ?? 0) >> 16) & 255, ((anneau?.couleur ?? 0) >> 8) & 255, (anneau?.couleur ?? 0) & 255] as const;
  for (let y = Math.floor(cy - bord - 1); y <= cy + bord + 1; y++) {
    for (let x = Math.floor(cx - bord - 1); x <= cx + bord + 1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (anneau) melanger(img, x, y, rgb, Math.min(1, bord - d + 0.5));
      const couverture = Math.min(1, r - d + 0.5);
      if (couverture <= 0) continue;
      const u = ox + ((x + 0.5 - cx + r) / (2 * r)) * cote - 0.5;
      const v = oy + ((y + 0.5 - cy + r) / (2 * r)) * cote - 0.5;
      const [rouge, vert, bleu, alpha] = echantillon(avatar, u, v);
      melanger(img, x, y, [rouge, vert, bleu], (couverture * alpha) / 255);
    }
  }
  return PNG.sync.write(img);
}

export const POSITIONS = { droite: 'À droite', gauche: 'À gauche', centre: 'Au centre', aucun: 'Pas d’avatar' } as const;
export type Position = keyof typeof POSITIONS;

/** Cercle de l'avatar sur une bannière personnalisée. */
export function cerclePour(width: number, height: number, position: Exclude<Position, 'aucun'>, couleur: number): Cercle {
  const r = Math.min(height * 0.3, width * 0.2);
  const marge = r * 1.5;
  const x = position === 'droite' ? width - marge : position === 'gauche' ? marge : width / 2;
  return { x, y: height / 2, r, anneau: { couleur, epaisseur: Math.max(2, r * 0.07) } };
}
