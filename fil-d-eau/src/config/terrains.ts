/**
 * Définition des 10 terrains de lancement.
 *
 * Chaque terrain est décrit par quelques paramètres : le relief est ensuite
 * généré à partir d'une graine. Aucune donnée géographique réelle n'est utilisée.
 */

export interface DefinitionTerrain {
  id: string;
  nom: string;
  nomEn: string;
  inspiration: string;
  /** Côté de la carte carrée (m). */
  taille: number;
  /** Altitude moyenne (m NGF fictif). */
  altitudeBase: number;
  /** Pente générale du terrain (m/m) et sa direction (radians, 0 = vers l'est). */
  penteGenerale: number;
  directionPente: number;
  /** Amplitude et longueur d'onde des ondulations (m). */
  amplitudeRelief: number;
  echelleRelief: number;
  /** Creuse une vallée centrale de cette profondeur (m), 0 = aucune. */
  profondeurVallee: number;
  /** Profondeur maximale du fil d'eau imposée par une nappe haute (m), sinon null. */
  profondeurMaxNappe: number | null;
  /** Multiplicateur de probabilité et d'intensité des orages. */
  facteurOrage: number;
  /** Multiplicateur du coût de tranchée (rocher). */
  facteurTranchee: number;
  /** Hauteur du plan d'eau du château d'eau au-dessus du sol (m). */
  hauteurChateau: number;
  /** Nombre d'exutoires pluviaux. */
  nbExutoiresEP: number;
}

export const TERRAINS: DefinitionTerrain[] = [
  {
    id: 'plaine-lucon', nom: 'Plaine de Luçon', nomEn: 'Luçon Plain',
    inspiration: 'Plaine littorale vendéenne',
    taille: 600, altitudeBase: 4, penteGenerale: 0.0015, directionPente: Math.PI * 0.25,
    amplitudeRelief: 0.8, echelleRelief: 220, profondeurVallee: 0,
    profondeurMaxNappe: 2.5, facteurOrage: 1, facteurTranchee: 1, hauteurChateau: 35, nbExutoiresEP: 1,
  },
  {
    id: 'coteau-cognac', nom: 'Coteau de Cognac', nomEn: 'Cognac Hillside',
    inspiration: 'Coteau calcaire charentais',
    taille: 600, altitudeBase: 40, penteGenerale: 0.06, directionPente: Math.PI * 0.5,
    amplitudeRelief: 4, echelleRelief: 180, profondeurVallee: 0,
    profondeurMaxNappe: null, facteurOrage: 1, facteurTranchee: 1.6, hauteurChateau: 25, nbExutoiresEP: 1,
  },
  {
    id: 'val-de-loire', nom: 'Val de Loire', nomEn: 'Loire Valley',
    inspiration: 'Vallée alluviale',
    taille: 600, altitudeBase: 30, penteGenerale: 0.004, directionPente: 0,
    amplitudeRelief: 1.5, echelleRelief: 200, profondeurVallee: 12,
    profondeurMaxNappe: null, facteurOrage: 1, facteurTranchee: 1, hauteurChateau: 30, nbExutoiresEP: 1,
  },
  {
    id: 'bourg-mortagne', nom: 'Bourg de Mortagne', nomEn: 'Mortagne Village',
    inspiration: 'Centre bourg ancien',
    taille: 500, altitudeBase: 80, penteGenerale: 0.02, directionPente: Math.PI * 1.2,
    amplitudeRelief: 2, echelleRelief: 120, profondeurVallee: 0,
    profondeurMaxNappe: null, facteurOrage: 1, facteurTranchee: 1.3, hauteurChateau: 30, nbExutoiresEP: 1,
  },
  {
    id: 'marais-coulon', nom: 'Marais de Coulon', nomEn: 'Coulon Marshes',
    inspiration: 'Zone de marais',
    taille: 650, altitudeBase: 3, penteGenerale: 0.0008, directionPente: Math.PI,
    amplitudeRelief: 0.5, echelleRelief: 260, profondeurVallee: 0,
    profondeurMaxNappe: 2.0, facteurOrage: 1, facteurTranchee: 1.1, hauteurChateau: 35, nbExutoiresEP: 1,
  },
  {
    id: 'plateau-beauce', nom: 'Plateau de Beauce', nomEn: 'Beauce Plateau',
    inspiration: 'Plateau agricole',
    taille: 700, altitudeBase: 130, penteGenerale: 0.002, directionPente: Math.PI * 1.7,
    amplitudeRelief: 1.2, echelleRelief: 300, profondeurVallee: 0,
    profondeurMaxNappe: null, facteurOrage: 0.8, facteurTranchee: 1, hauteurChateau: 22, nbExutoiresEP: 1,
  },
  {
    id: 'piemont-lourdes', nom: 'Piémont de Lourdes', nomEn: 'Lourdes Foothills',
    inspiration: 'Piémont pyrénéen',
    taille: 600, altitudeBase: 400, penteGenerale: 0.035, directionPente: Math.PI * 0.6,
    amplitudeRelief: 6, echelleRelief: 160, profondeurVallee: 5,
    profondeurMaxNappe: null, facteurOrage: 2.2, facteurTranchee: 1.4, hauteurChateau: 25, nbExutoiresEP: 2,
  },
  {
    id: 'bocage-vire', nom: 'Bocage de Vire', nomEn: 'Vire Bocage',
    inspiration: 'Bocage normand',
    taille: 600, altitudeBase: 150, penteGenerale: 0.012, directionPente: Math.PI * 1.4,
    amplitudeRelief: 5, echelleRelief: 150, profondeurVallee: 3,
    profondeurMaxNappe: null, facteurOrage: 1.5, facteurTranchee: 1.1, hauteurChateau: 28, nbExutoiresEP: 2,
  },
  {
    id: 'col-saverne', nom: 'Col de Saverne', nomEn: 'Saverne Pass',
    inspiration: 'Ligne de partage des eaux',
    taille: 650, altitudeBase: 300, penteGenerale: 0, directionPente: 0,
    amplitudeRelief: 3, echelleRelief: 170, profondeurVallee: -10,
    profondeurMaxNappe: null, facteurOrage: 1.2, facteurTranchee: 1.2, hauteurChateau: 20, nbExutoiresEP: 2,
  },
  {
    id: 'presquile-crozon', nom: 'Presqu’île de Crozon', nomEn: 'Crozon Peninsula',
    inspiration: 'Littoral breton granitique',
    taille: 600, altitudeBase: 25, penteGenerale: 0.025, directionPente: Math.PI * 1.1,
    amplitudeRelief: 4, echelleRelief: 140, profondeurVallee: 0,
    profondeurMaxNappe: null, facteurOrage: 1.3, facteurTranchee: 2, hauteurChateau: 30, nbExutoiresEP: 1,
  },
];

export function terrainParId(id: string): DefinitionTerrain {
  const t = TERRAINS.find((x) => x.id === id);
  if (!t) throw new Error(`Terrain inconnu : ${id}`);
  return t;
}
