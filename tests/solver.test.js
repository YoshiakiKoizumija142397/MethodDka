import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import Decimal from 'decimal.js';
import { solvePolynomial, solveFactorDka } from '../src/solver/dka.js';
import { generateAberthInitialValues } from '../src/solver/scaling.js';
import { normalizedResidual, coefficientReconstructionResidual } from '../src/verifier/residual.js';

describe('DKA Solver Pipeline', () => {
  it('solves multiple root polynomial (x^2 + 1)^2 = 0', async () => {
    const coeffs = [1, 0, 2, 0, 1]; // (x^2 + 1)^2 = x^4 + 2x^2 + 1
    const result = await solvePolynomial(coeffs, { maxIterations: 1000 });

    expect(result.hasMultiplicity).toBe(true);
    expect(result.totalRoots).toBe(4);
    expect(result.convergedCount).toBe(4);
    expect(result.residualPassCount).toBe(4);
    expect(result.reconstructionPass).toBe(true);

    // Roots should be +i (twice) and -i (twice)
    // Real parts close to 0, imaginary parts close to +1 and -1
    result.roots.forEach(root => {
      expect(root.re.abs().toNumber()).toBeLessThan(1e-100);
      expect(Math.abs(root.im.abs().toNumber() - 1)).toBeLessThan(1e-100);
    });
  });

  it('solves simple polynomial x^2 - 5x + 6 = 0', async () => {
    const coeffs = [1, -5, 6]; // roots: 2, 3
    const result = await solvePolynomial(coeffs, { maxIterations: 500 });

    expect(result.convergedCount).toBe(2);
    expect(result.residualPassCount).toBe(2);
    expect(result.roots[0].re.toNumber()).toBeCloseTo(2);
    expect(result.roots[1].re.toNumber()).toBeCloseTo(3);
    expect(result.roots[0].im.abs().toNumber()).toBeLessThan(1e-100);
    expect(result.roots[1].im.abs().toNumber()).toBeLessThan(1e-100);
  });

  it('solves 20th-degree Wilkinson polynomial W20 within residual threshold', { timeout: 90000 }, async () => {
    const w20Coeffs = [
      '1',
      '-210',
      '20615',
      '-1256850',
      '53327946',
      '-1672280820',
      '40171771630',
      '-756111184500',
      '11310276995381',
      '-135585182899530',
      '1307535010540395',
      '-10142299865511450',
      '63030812099294896',
      '-311333643161390640',
      '1206647803780373360',
      '-3599979517947607200',
      '8037811822645051776',
      '-12870931245150988800',
      '13803759753640704000',
      '-8752948036761600000',
      '2432902008176640000'
    ];

    const result = await solvePolynomial(w20Coeffs, { maxIterations: 500 });

    expect(result.totalRoots).toBe(20);
    expect(result.convergedCount).toBe(20);
    expect(result.residualPassCount).toBe(20);
    expect(result.reconstructionPass).toBe(true);

    // Verify roots are approximately 1, 2, ..., 20
    const sortedRealRoots = result.roots.map(r => r.re.toNumber()).sort((a, b) => a - b);
    for (let k = 1; k <= 20; k++) {
      expect(sortedRealRoots[k - 1]).toBeCloseTo(k, 1);
    }
  });

  it('solves polynomials with zero roots (x^2 = 0, x^2 - x = 0, x^3*(x-1)^2 = 0) with passing residuals', async () => {
    const pureZero = await solvePolynomial([1, 0, 0], { maxIterations: 100 });
    expect(pureZero.totalRoots).toBe(2);
    expect(pureZero.convergedCount).toBe(2);
    expect(pureZero.residualPassCount).toBe(2);
    expect(pureZero.reconstructionPass).toBe(true);

    const mixedZero = await solvePolynomial([1, -1, 0], { maxIterations: 200 });
    expect(mixedZero.totalRoots).toBe(2);
    expect(mixedZero.convergedCount).toBe(2);
    expect(mixedZero.residualPassCount).toBe(2);
    expect(mixedZero.reconstructionPass).toBe(true);

    const multiZero = await solvePolynomial([1, -2, 1, 0, 0, 0], { maxIterations: 200 });
    expect(multiZero.hasMultiplicity).toBe(true);
    expect(multiZero.totalRoots).toBe(5);
    expect(multiZero.convergedCount).toBe(5);
    expect(multiZero.residualPassCount).toBe(5);
    expect(multiZero.reconstructionPass).toBe(true);
  });

  it('handles leading zeros, rejects degree < 1, and preserves finite correction on maxIterations', async () => {
    const leadingZero = await solvePolynomial([0, 1, -5, 6], { maxIterations: 500 });
    expect(leadingZero.totalRoots).toBe(2);
    expect(leadingZero.roots.length).toBe(2);
    expect(leadingZero.residualPassCount).toBe(2);

    await expect(solvePolynomial([5])).rejects.toThrow(/degree at least 1/i);
    await expect(solvePolynomial([0, 0])).rejects.toThrow(/degree at least 1/i);

    const capped = await solveFactorDka([new Decimal(1), new Decimal(0), new Decimal(1)], { maxIterations: 1 });
    expect(capped.totalIterations).toBe(1);
    expect(capped.roots.length).toBe(2);
    capped.roots.forEach(r => {
      expect(r.finalCorrection.isFinite()).toBe(true);
    });

    // Stagnation detection early-exit when target tolerance is stricter than working precision
    Decimal.set({ precision: 500 });
    const stagnated = await solveFactorDka([new Decimal(1), new Decimal(-5), new Decimal(6)], {
      maxIterations: 500,
      tolerance: new Decimal('1e-550'),
      stagnationDetection: true
    });
    expect(stagnated.totalIterations).toBeLessThan(500);
    expect(stagnated.roots.every(r => r.converged)).toBe(true);

    // Aberth initial value trig must not exceed Decimal.js PI_PRECISION even at 600-digit precision
    Decimal.set({ precision: 600 });
    const seeds = generateAberthInitialValues(150);
    expect(seeds.length).toBe(150);
    expect(Decimal.precision).toBe(600);
    Decimal.set({ precision: 500 });
  });

  it('handles zero-polynomial check and structured-cloned worker roots in residual verifier', () => {
    Decimal.set({ precision: 500 });
    expect(() => normalizedResidual([0, 0, 0], 0, 0)).toThrow(/zero polynomial/i);
    expect(normalizedResidual([1, 0, 0], 0, 0).isZero()).toBe(true);

    const clonedRoots = [
      { re: { s: 1, e: 0, d: [2] }, im: { s: 1, e: 0, d: [0] }, reStr: '2', imStr: '0' },
      { re: { s: 1, e: 0, d: [3] }, im: { s: 1, e: 0, d: [0] }, reStr: '3', imStr: '0' }
    ];
    const recon = coefficientReconstructionResidual([1, -5, 6], clonedRoots);
    expect(recon.isZero()).toBe(true);
  });

  it('validates MethodDka.html core script integrity, end-to-end calculation, and language toggle', async () => {
    const htmlPath = path.resolve(process.cwd(), 'MethodDka.html');
    const html = fs.readFileSync(htmlPath, 'utf8');
    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    expect(match).toBeTruthy();

    const elements = new Map();
    const getEl = (id) => {
      if (!elements.has(id)) {
        elements.set(id, {
          id,
          style: {},
          innerText: '',
          innerHTML: '',
          textContent: '',
          value: '',
          disabled: false,
          children: [],
          appendChild(child) { this.children.push(child); }
        });
      }
      return elements.get(id);
    };
    getEl('degree').value = '4';
    getEl('maxIterInput').value = '500';
    getEl('bulkCoeffs').value = '1, -2, 1, 0, 0, 0';

    const sandbox = {
      Decimal,
      console,
      localStorage: { getItem: () => '0', setItem: () => {} },
      document: {
        documentElement: { lang: 'ja' },
        getElementById: (id) => getEl(id),
        createElement: () => ({
          style: {},
          innerText: '',
          innerHTML: '',
          textContent: '',
          className: '',
          children: [],
          appendChild(child) { this.children.push(child); }
        })
      },
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Date,
      Number,
      BigInt,
      Array,
      Math,
      Error,
      JSON
    };
    vm.runInNewContext(match[1], sandbox);

    expect(() => sandbox.divideIntegerPolyExactly([1n, 0n, 2n], [1n, -1n], 'Test')).toThrow(/non-zero exact-division remainder/);
    expect(sandbox.normalizedResidual([1, 0, 0], new Decimal(0), new Decimal(0)).isZero()).toBe(true);
    expect(() => sandbox.normalizedResidual([0, 0, 0], new Decimal(0), new Decimal(0))).toThrow(/zero polynomial/);
    expect(sandbox.formatRootDisplay('1e-200')).toMatch(/^1\.0+e-200$/);

    // Drive bulk paste + async calculation for x^3 * (x - 1)^2 = 0
    const container = getEl('coeffContainer');
    container.appendChild = (div) => {
      const m = div.innerHTML.match(/id="(coeff_\d+)"[^>]*value="([^"]*)"/);
      if (m) getEl(m[1]).value = m[2];
    };
    sandbox.parseBulkCoeffs();
    expect(getEl('degree').value).toBe(5);

    sandbox.startCalculationAsync();
    for (let wait = 0; wait < 100 && getEl('btnStart').disabled; wait++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    expect(getEl('btnStart').disabled).toBe(false);
    expect(Decimal.precision).toBe(500);
    expect(getEl('statusResidual').innerText).toContain('5/5');
    expect(getEl('statusPolynomialCheck').innerText).toContain('✓');
    expect(getEl('debugContent').innerHTML).toContain('500桁');

    sandbox.toggleLanguage();
    expect(getEl('statusResidual').innerText).toContain('Normalized residual check');
    expect(getEl('debugPanelTitle').innerText).toContain('Internal Processing Analyzer');
    expect(getEl('debugContent').innerHTML).toContain('500-digit');
  });
});

