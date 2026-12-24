// U07 (design v3 C1) — the picture and the tint of a place's card, by location ID. The drawings are the design's own
// (Step07/Assets). A place added in Admin has neither: it gets a plain icon.
import cafe222 from '../assets/sites/cafe222.svg';
import fac16 from '../assets/sites/fac16.svg';
import fac17 from '../assets/sites/fac17.svg';
import office195 from '../assets/sites/office195.svg';
import wh300 from '../assets/sites/wh300.svg';

export const SITE_ART: Readonly<Record<string, { readonly src: string; readonly tint: string }>> = {
  'loc-wh300': { src: wh300, tint: 'cerulean' },
  'loc-fac16': { src: fac16, tint: 'aqua-sky' },
  'loc-fac17': { src: fac17, tint: 'very-peri' },
  'loc-office195': { src: office195, tint: 'serenity' },
  'loc-cafe222': { src: cafe222, tint: 'peach-fuzz' },
};
