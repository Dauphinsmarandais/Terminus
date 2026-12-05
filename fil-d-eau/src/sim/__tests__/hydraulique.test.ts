/**
 * Tests des formules hydrauliques : on compare à des valeurs de référence
 * calculées à la main ou tirées des abaques classiques.
 */
import {
  coefficientPointe,
  debitEU,
  debitMoyenEU,
  debitPleineSection,
  debitRationnel,
  lambdaColebrook,
  perteCharge,
  pressionBar,
  profilJournalier,
  RAPPORT_Q_MAX,
  remplissagePartiel,
  reservoirLineaire,
} from '../hydraulique';

describe('Manning-Strickler', () => {
  test('DN 200 PVC (K=90) à 0,5 % ≈ 27 L/s', () => {
    expect(debitPleineSection(90, 0.2, 0.005)).toBeCloseTo(0.0271, 3);
  });

  test('DN 800 béton (K=70) à 0,3 % ≈ 0,659 m³/s', () => {
    expect(debitPleineSection(70, 0.8, 0.003)).toBeCloseTo(0.659, 3);
  });

  test('pente nulle ou négative : aucun débit', () => {
    expect(debitPleineSection(90, 0.2, 0)).toBe(0);
    expect(debitPleineSection(90, 0.2, -0.01)).toBe(0);
  });
});

describe('Remplissage partiel (abaque des conduites circulaires)', () => {
  test('le débit maximal vaut ≈ 1,076 Qps vers h/D = 0,94', () => {
    expect(RAPPORT_Q_MAX).toBeCloseTo(1.076, 2);
  });

  test('à Q = Qps, la hauteur vaut ≈ 0,82 D', () => {
    expect(remplissagePartiel(1).hSurD).toBeCloseTo(0.82, 1);
  });

  test('à mi-hauteur, Q ≈ 0,5 Qps et V ≈ Vps', () => {
    const r = remplissagePartiel(0.5);
    expect(r.hSurD).toBeCloseTo(0.5, 1);
    expect(r.rapportVitesse).toBeCloseTo(1, 1);
  });

  test('au-delà de la capacité maximale, la conduite est en charge', () => {
    expect(remplissagePartiel(1.2)).toEqual({ hSurD: 1, rapportVitesse: 1, enCharge: true });
  });

  test('la hauteur croît avec le débit', () => {
    let precedent = 0;
    for (let q = 0.05; q < 1.05; q += 0.05) {
      const h = remplissagePartiel(q).hSurD;
      expect(h).toBeGreaterThan(precedent);
      precedent = h;
    }
  });
});

describe('Eaux usées', () => {
  test('débit moyen : 100 logements × 2,5 hab × 150 L/j = 0,434 L/s', () => {
    expect(debitMoyenEU(100) * 1000).toBeCloseTo(0.434, 3);
  });

  test('coefficient de pointe : 1,5 + 2,5/√Qm, plafonné à 4', () => {
    expect(coefficientPointe(0.001)).toBeCloseTo(4, 5);
    expect(coefficientPointe(0.004)).toBeCloseTo(2.75, 5);
    expect(coefficientPointe(0.0001)).toBe(4);
  });

  test('profil journalier : pointes à 7 h 30 et 20 h, creux la nuit', () => {
    expect(profilJournalier(7.5)).toBeCloseTo(1, 5);
    expect(profilJournalier(20)).toBeCloseTo(1, 5);
    expect(profilJournalier(3)).toBeLessThan(0.05);
  });

  test('le débit de pointe vaut Cp × Qm', () => {
    const qm = debitMoyenEU(1000);
    expect(debitEU(1000, 7.5)).toBeCloseTo(qm * coefficientPointe(qm), 8);
  });
});

describe('Eaux pluviales', () => {
  test('méthode rationnelle : C=0,5, i=60 mm/h, A=1 ha → 83 L/s', () => {
    expect(debitRationnel(0.5, 60, 1)).toBeCloseTo(0.0833, 4);
  });

  test('le réservoir linéaire converge vers le débit d’entrée', () => {
    let q = 0;
    for (let k = 0; k < 100; k++) q = reservoirLineaire(q, 1, 900, 144);
    expect(q).toBeCloseTo(1, 3);
  });
});

describe('Eau potable', () => {
  test('Colebrook en conduite lisse à Re = 1e5 : λ ≈ 0,018', () => {
    expect(lambdaColebrook(1e5, 0, 0.1)).toBeCloseTo(0.018, 3);
  });

  test('régime laminaire : λ = 64/Re', () => {
    expect(lambdaColebrook(1000, 0.0001, 0.1)).toBeCloseTo(0.064, 6);
  });

  test('perte de charge DN 100, 1 km, 5 L/s, PEHD : entre 2 et 5 m', () => {
    const dh = perteCharge(0.005, 0.1, 1000, 0.00001);
    expect(dh).toBeGreaterThan(2);
    expect(dh).toBeLessThan(5);
  });

  test('la perte de charge croît à peu près comme Q²', () => {
    const a = perteCharge(0.002, 0.11, 500, 0.00001);
    const b = perteCharge(0.004, 0.11, 500, 0.00001);
    expect(b / a).toBeGreaterThan(3.2);
    expect(b / a).toBeLessThan(4.1);
  });

  test('30,6 m de charge = 3 bars', () => {
    expect(pressionBar(130.6, 100)).toBeCloseTo(3, 2);
  });
});
