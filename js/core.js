// Joint : calculs sans affichage (testes par « node --test »).
// Principe : une piece de longueur L change de longueur de coef × L × ecart de temperature.

/** Coefficients de dilatation usuels, en 10^-6 par kelvin (= µm par metre et par °C). Valeurs courantes, a confirmer avec les regles du bureau. */
export const MATERIAUX = {
  alu: { nom: "Alu", coef: 23 },
  acier: { nom: "Acier", coef: 12 },
  inox: { nom: "Inox", coef: 16 },
  verre: { nom: "Verre", coef: 9 },
};

/** Temperatures extremes selon l'endroit ou la piece est posee (pose a 20 °C). */
export const AMBIANCES = {
  int: { nom: "Intérieur", tmin: 10, tmax: 25 },
  ombre: { nom: "Extérieur à l'ombre", tmin: -20, tmax: 40 },
  soleil: { nom: "Extérieur au soleil", tmin: -20, tmax: 80 },
};

/**
 * Lit un nombre ecrit a la francaise, a la suisse ou a l'anglaise : « 1250,5 », « 1'250.5 », « 1.250,5 », « 1,250.5 ».
 * Avec point ET virgule, le dernier est la decimale. Plusieurs virgules ou plusieurs points seuls (« 1,2,3 », « 12..5 »),
 * ou une notation comme « 1e3 » / « 0x1F » : NaN, jamais un nombre devine. Meme regle dans toutes les applis.
 */
export function nombre(s) {
  let t = String(s ?? "").replace(/[\s\u00a0\u202f'\u2019\u2018]/g, "");
  const nbV = (t.match(/,/g) ?? []).length, nbP = (t.match(/\./g) ?? []).length;
  if (nbV && nbP) {
    const dec = t.lastIndexOf(",") > t.lastIndexOf(".") ? "," : ".";
    if ((dec === "," ? nbV : nbP) > 1) return NaN;
    t = t.split(dec === "," ? "." : ",").join("").replace(",", ".");
  } else if (nbV > 1 || nbP > 1) return NaN;
  else t = t.replace(",", ".");
  return /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
}

/** Affiche un nombre avec une virgule, l'apostrophe suisse pour les milliers et un nombre fixe de decimales (jamais « -0,0 »). */
export function fmt(n, d = 1) {
  const t = (Math.abs(n) < 0.5 * 10 ** -d ? 0 : n).toFixed(d);
  const [e, f] = t.split(".");
  const entier = e.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return f ? `${entier},${f}` : entier;
}

/** Variation de longueur en mm : coef (µm/m/°C) × longueur (mm) × ecart (°C). */
export const variation = (coef, longueurMm, ecart) => coef * 1e-6 * longueurMm * ecart;

/**
 * Une piece : de combien elle dilate, quel joint entre deux pieces identiques, quel trou oblong si elle est vissee.
 * La piece est fixee au milieu : chaque bout n'avance que de la moitie de la dilatation.
 * Trou oblong : vis au milieu du trou, meme place de chaque cote = la plus grande des deux courses (chaud / froid) du bout + le reglage de pose voulu de chaque cote.
 * Joint et trou sont arrondis au mm superieur.
 */
export function jointSimple({ coef, longueur, tpose = 20, tmin, tmax, reglage = 0 }) {
  if (![coef, longueur, tpose, tmin, tmax].every(Number.isFinite) || longueur <= 0) return null;
  const reg = Number.isFinite(reglage) && reglage > 0 ? reglage : 0;
  const part = 0.5; // fixee au milieu
  const dilatation = variation(coef, longueur, Math.max(0, tmax - tpose)); // dilatation de toute la piece
  const raccourcissement = variation(coef, longueur, Math.max(0, tpose - tmin));
  const avance = part * dilatation; // ce dont un bout avance vers le joint
  const brut = 2 * avance;
  const demi = part * Math.max(dilatation, raccourcissement);
  const arrondi = (x) => Math.max(0, Math.ceil(x - 1e-9));
  return { dilatation, raccourcissement, part, avance, brut, joint: arrondi(brut), demi, reglage: reg, cote: demi + reg, trouBrut: 2 * (demi + reg), trou: arrondi(2 * (demi + reg)) };
}

/** Conditionnements de masse d'etancheite (silicone, mastic) : volume en ml. */
export const CARTOUCHE_ML = 310;
export const SACHET_ML = 600;

/**
 * Profondeur habituelle du mastic selon la largeur du joint (regle usuelle des fabricants) :
 * jusqu'a 10 mm = la largeur, de 10 a 20 mm = 2/3 de la largeur, de 20 a 35 mm = la moitie. Au-dela : pas de regle, null.
 */
export function profondeurMastic(largeur) {
  if (!Number.isFinite(largeur) || largeur <= 0) return null;
  if (largeur <= 10) return largeur;
  if (largeur <= 20) return (largeur * 2) / 3;
  if (largeur <= 35) return largeur / 2;
  return null;
}

/**
 * Masse d'etancheite a commander pour remplir un joint : largeur (mm) × profondeur (mm) × longueur (m) = volume en ml,
 * plus les pertes (10 % par defaut), puis nombre de cartouches et de sachets entiers (arrondi au superieur).
 * Profondeur absente : on prend la profondeur habituelle (voir profondeurMastic).
 * Profondeur ou pertes illisibles (NaN) ou negatives : { erreur }, jamais une valeur devinee.
 */
export function mastic({ largeur, profondeur, longueur, pertes = 10 }) {
  if (profondeur !== undefined && !(profondeur > 0)) return { erreur: "profondeur" };
  const prof = profondeur ?? profondeurMastic(largeur);
  if (![largeur, longueur].every((x) => Number.isFinite(x) && x > 0) || prof == null) return null;
  if (!(pertes >= 0)) return { erreur: "pertes" };
  const p = pertes;
  const brut = largeur * prof * longueur; // mm × mm × m = ml
  const total = brut * (1 + p / 100);
  const entiers = (x, volume) => Math.max(1, Math.ceil(x / volume - 1e-9));
  return { profondeur: prof, auto: profondeur === undefined, pertes: p, brut, total, cartouches: entiers(total, CARTOUCHE_ML), sachets: entiers(total, SACHET_ML) };
}

/** Cartouches de resine de scellement chimique (ex. Hilti HIT-HY 270) : volume en ml. */
export const RESINE_PETITE_ML = 330;
export const RESINE_GRANDE_ML = 500;

/**
 * Resine de scellement chimique : volume de l'espace entre la paroi du forage et la tige (cylindre creux),
 * pi/4 × (D² - d²) × profondeur, en mm³ (1 ml = 1 000 mm³), × nombre de scellements, + marge (15 % par defaut),
 * puis nombre de cartouches entieres de 330 ml et de 500 ml (arrondi au superieur, au moins 1).
 * Nombre ou marge vides, illisibles ou impossibles : { erreur }, jamais une valeur devinee.
 */
export function resine({ forage, tige, profondeur, nombre = 1, marge = 15 }) {
  if (![forage, tige, profondeur].every((x) => Number.isFinite(x) && x > 0)) return null;
  if (forage <= tige) return { erreur: "forage" };
  if (!(Number.isInteger(nombre) && nombre >= 1)) return { erreur: "nombre" };
  if (!(marge >= 0)) return { erreur: "marge" };
  const n = nombre, m = marge;
  const parTrou = (Math.PI / 4) * (forage * forage - tige * tige) * profondeur / 1000; // mm3 -> ml
  const brut = parTrou * n;
  const total = brut * (1 + m / 100);
  const entiers = (x, volume) => Math.max(1, Math.ceil(x / volume - 1e-9));
  return { parTrou, brut, total, nombre: n, marge: m, petites: entiers(total, RESINE_PETITE_ML), grandes: entiers(total, RESINE_GRANDE_ML) };
}
