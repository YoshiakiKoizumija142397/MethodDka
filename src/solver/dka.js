import Decimal from 'decimal.js';
import { trimLeadingZeros, getPolyDegree, normalizePoly } from '../core/polynomial.js';
import { preprocessSquareFree } from '../preprocess/yun.js';
import { estimateRootScale, generateAberthInitialValues } from './scaling.js';
import { normalizedResidual, coefficientReconstructionResidual } from '../verifier/residual.js';

/**
 * Antisymmetric comparator for sorting complex roots by real part, then imaginary part.
 * @param {{ re: Decimal, im: Decimal }} a
 * @param {{ re: Decimal, im: Decimal }} b
 * @returns {number}
 */
export function compareRoots(a, b) {
  if (!a.re.eq(b.re)) return a.re.lt(b.re) ? -1 : 1;
  if (!a.im.eq(b.im)) return a.im.lt(b.im) ? -1 : 1;
  return 0;
}

/**
 * Solves a single square-free factor using the Durand-Kerner-Aberth method
 * with Root-wise Convergence Locking and Stagnation Detection (v3.6.1).
 *
 * @param {Decimal[]} factorCoeffs Coefficients of the factor in original scale
 * @param {object} [options]
 * @param {number} [options.maxIterations=5000] Safety cap for iterations
 * @param {Decimal} [options.tolerance=new Decimal("1e-220")] Convergence threshold in scaled space
 * @param {boolean} [options.stagnationDetection=true] Enable early-exit stagnation detection
 * @param {Function} [options.onStep] Step callback
 * @returns {Promise<{ roots: { re: Decimal, im: Decimal, finalCorrection: Decimal, iterations: number, converged: boolean, stagnated?: boolean }[], totalIterations: number, stagnatedCount: number }>}
 */
export async function solveFactorDka(factorCoeffs, options = {}) {
  const maxIter = options.maxIterations ?? 5000;
  const eps = options.tolerance || new Decimal('1e-220');
  const enableStagnation = options.stagnationDetection !== false;
  const onStep = options.onStep;

  const trimmed = trimLeadingZeros(factorCoeffs, new Decimal(0));
  if (trimmed.length - 1 <= 0) {
    return { roots: [], totalIterations: 0 };
  }

  // Deflate exact trailing zero coefficients (x = 0 roots) so residual checks remain exact
  const zeroRoots = [];
  let activeLen = trimmed.length;
  while (activeLen > 1 && trimmed[activeLen - 1].isZero()) {
    activeLen--;
    zeroRoots.push({
      re: new Decimal(0),
      im: new Decimal(0),
      finalCorrection: new Decimal(0),
      iterations: 0,
      converged: true
    });
  }

  const activeCoeffs = trimmed.slice(0, activeLen);
  const n = activeCoeffs.length - 1;
  if (n <= 0) {
    if (onStep) {
      await onStep({ iter: 0, maxIter, convergedInFactor: zeroRoots.length, allConverged: true });
    }
    return { roots: zeroRoots, totalIterations: 0, stagnatedCount: 0 };
  }

  // Monic normalization & Fujiwara root scale
  const monic = normalizePoly(activeCoeffs, new Decimal(0));
  const rootScale = estimateRootScale(monic);

  let scalePower = new Decimal(1);
  const polyRe = monic.map((coeff, index) => {
    if (index > 0) scalePower = scalePower.mul(rootScale);
    return coeff.div(scalePower);
  });

  const initialValues = generateAberthInitialValues(n, 1.5);
  const zRe = new Array(n);
  const zIm = new Array(n);
  const nextZRe = new Array(n);
  const nextZIm = new Array(n);
  const converged = new Array(n).fill(false);
  const stagnated = new Array(n).fill(false);
  const iterCount = new Array(n).fill(0);
  const finalCorrections = new Array(n).fill(null);
  const lastNormSq = new Array(n).fill(null);
  const deltaHistoriesSq = Array.from({ length: n }, () => []);

  for (let k = 0; k < n; k++) {
    zRe[k] = initialValues[k].re;
    zIm[k] = initialValues[k].im;
  }

  const STRICT_TOLERANCE_SQ = eps.mul(eps);
  const STAGNATION_BASE_SQ = new Decimal('1e-180').pow(2);
  const STAGNATION_RATIO_SQ = new Decimal('0.99').pow(2);
  const HISTORY_SIZE = 3;

  let iter = 1;
  let executedIterations = 0;

  while (iter <= maxIter) {
    let allConverged = true;
    let convergedInNonZero = 0;

    for (let i = 0; i < n; i++) {
      if (converged[i]) {
        nextZRe[i] = zRe[i];
        nextZIm[i] = zIm[i];
        convergedInNonZero++;
        continue;
      }

      const ziRe = zRe[i];
      const ziIm = zIm[i];

      // Inline real-coefficient Horner evaluation
      let vRe = polyRe[0];
      let vIm = new Decimal(0);
      for (let c = 1; c <= n; c++) {
        const nRe = vRe.mul(ziRe).sub(vIm.mul(ziIm)).add(polyRe[c]);
        const nIm = vRe.mul(ziIm).add(vIm.mul(ziRe));
        vRe = nRe;
        vIm = nIm;
      }

      // Inline denominator product \prod_{j != i} (z_i - z_j)
      let dRe = new Decimal(1);
      let dIm = new Decimal(0);
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const diffRe = ziRe.sub(zRe[j]);
        const diffIm = ziIm.sub(zIm[j]);
        const nDRe = dRe.mul(diffRe).sub(dIm.mul(diffIm));
        const nDIm = dRe.mul(diffIm).add(dIm.mul(diffRe));
        dRe = nDRe;
        dIm = nDIm;
      }

      const dNorm = dRe.mul(dRe).add(dIm.mul(dIm));
      if (dNorm.isZero()) {
        // Guard against exact iterate collision: apply tiny deterministic perturbation
        const nudge = new Decimal('1e-100').mul(i + 1);
        allConverged = false;
        iterCount[i] = iter;
        nextZRe[i] = ziRe.add(nudge);
        nextZIm[i] = ziIm.add(nudge);
        continue;
      }

      const deltaRe = vRe.mul(dRe).add(vIm.mul(dIm)).div(dNorm);
      const deltaIm = vIm.mul(dRe).sub(vRe.mul(dIm)).div(dNorm);
      const normSq = deltaRe.mul(deltaRe).add(deltaIm.mul(deltaIm));
      lastNormSq[i] = normSq;

      deltaHistoriesSq[i].push(normSq);
      if (deltaHistoriesSq[i].length > HISTORY_SIZE) {
        deltaHistoriesSq[i].shift();
      }

      const calculatedNextRe = ziRe.sub(deltaRe);
      const calculatedNextIm = ziIm.sub(deltaIm);

      if (normSq.lte(STRICT_TOLERANCE_SQ)) {
        converged[i] = true;
        convergedInNonZero++;
        iterCount[i] = iter;
        finalCorrections[i] = Decimal.sqrt(normSq).mul(rootScale);
        nextZRe[i] = calculatedNextRe;
        nextZIm[i] = calculatedNextIm;
        continue;
      }

      if (enableStagnation && deltaHistoriesSq[i].length === HISTORY_SIZE && normSq.lte(STAGNATION_BASE_SQ)) {
        const oldestNormSq = deltaHistoriesSq[i][0];
        const newestNormSq = deltaHistoriesSq[i][HISTORY_SIZE - 1];
        if (!oldestNormSq.isZero() && newestNormSq.div(oldestNormSq).gte(STAGNATION_RATIO_SQ)) {
          converged[i] = true;
          stagnated[i] = true;
          convergedInNonZero++;
          iterCount[i] = iter;
          finalCorrections[i] = Decimal.sqrt(normSq).mul(rootScale);
          nextZRe[i] = calculatedNextRe;
          nextZIm[i] = calculatedNextIm;
          continue;
        }
      }

      allConverged = false;
      iterCount[i] = iter;
      nextZRe[i] = calculatedNextRe;
      nextZIm[i] = calculatedNextIm;
    }

    for (let i = 0; i < n; i++) {
      zRe[i] = nextZRe[i];
      zIm[i] = nextZIm[i];
    }

    executedIterations = iter;

    if (onStep) {
      await onStep({
        iter,
        maxIter,
        convergedInFactor: zeroRoots.length + convergedInNonZero,
        allConverged
      });
    }

    if (allConverged || iter >= maxIter) {
      break;
    }
    iter++;
  }

  // Restore roots to original variable scale (x = S_x * y)
  const restoredRoots = [...zeroRoots];
  let stagnatedCount = 0;
  for (let i = 0; i < n; i++) {
    if (stagnated[i]) stagnatedCount++;
    const corr = finalCorrections[i]
      ?? (lastNormSq[i] ? Decimal.sqrt(lastNormSq[i]).mul(rootScale) : new Decimal(0));
    restoredRoots.push({
      re: zRe[i].mul(rootScale),
      im: zIm[i].mul(rootScale),
      finalCorrection: corr,
      iterations: iterCount[i],
      converged: converged[i],
      stagnated: stagnated[i]
    });
  }

  restoredRoots.sort(compareRoots);

  return {
    roots: restoredRoots,
    totalIterations: executedIterations,
    stagnatedCount
  };
}

/**
 * Complete high-precision solver pipeline orchestrating preprocessing,
 * factor-by-factor DKA solution, root expansion, and Horner residual verification.
 *
 * @param {Decimal[]|string[]|number[]} rawCoeffs Descending coefficients
 * @param {object} [options]
 * @param {number} [options.maxIterations=5000]
 * @param {Decimal} [options.preTolerance=new Decimal("1e-250")]
 * @param {Decimal} [options.solveTolerance=new Decimal("1e-220")]
 * @param {Decimal} [options.residualTolerance=new Decimal("1e-180")]
 * @param {boolean} [options.stagnationDetection=true]
 * @param {Function} [options.onProgress]
 * @param {Function} [options.logger]
 * @returns {Promise<object>}
 */
export async function solvePolynomial(rawCoeffs, options = {}) {
  const maxIterations = options.maxIterations ?? 5000;
  const preEps = options.preTolerance || new Decimal('1e-250');
  const solveEps = options.solveTolerance || new Decimal('1e-220');
  const resTol = options.residualTolerance || new Decimal('1e-180');
  const stagnationDetection = options.stagnationDetection !== false;
  const onProgress = options.onProgress || (() => {});
  const logger = options.logger || (() => {});

  // Step 1: Preprocessing Phase with 600 digits
  let gcdResult;
  let originalDegree;
  Decimal.set({ precision: 600 });
  try {
    const normalizedInput = normalizePoly(rawCoeffs, preEps);
    originalDegree = getPolyDegree(normalizedInput, preEps);
    if (originalDegree < 1) {
      throw new Error('Input polynomial must have degree at least 1');
    }

    gcdResult = preprocessSquareFree(rawCoeffs, preEps, logger);
  } finally {
    // Step 2: Solver Phase with 500 digits (180-digit formatted output + guard digits)
    Decimal.set({ precision: 500 });
  }

  const factors = gcdResult.factors;
  const results = [];
  let rootId = 1;
  let totalIterations = 0;
  let convergedCount = 0;
  let convergedDegree = 0;

  for (let fIdx = 0; fIdx < factors.length; fIdx++) {
    const factorData = factors[fIdx];
    const { roots, totalIterations: factorIter } = await solveFactorDka(factorData.poly, {
      maxIterations,
      tolerance: solveEps,
      stagnationDetection,
      onStep: (stepInfo) => {
        const currentFactorConverged = stepInfo.convergedInFactor * factorData.multiplicity;
        const currentTotalConverged = convergedDegree + currentFactorConverged;
        onProgress({
          factorIndex: fIdx,
          totalFactors: factors.length,
          multiplicity: factorData.multiplicity,
          iter: stepInfo.iter,
          maxIter: stepInfo.maxIter,
          allConverged: stepInfo.allConverged,
          convergedDegree: currentTotalConverged,
          totalDegree: originalDegree,
          convergencePercent: (currentTotalConverged / originalDegree) * 100
        });
      }
    });

    totalIterations += factorIter;
    convergedDegree += roots.filter(r => r.converged).length * factorData.multiplicity;

    roots.forEach(root => {
      for (let m = 0; m < factorData.multiplicity; m++) {
        results.push({
          id: rootId++,
          re: root.re,
          im: root.im,
          reStr: root.re.toString(),
          imStr: root.im.toString(),
          finalCorrection: root.finalCorrection,
          correctionStr: root.finalCorrection.toExponential(4),
          iterations: root.iterations,
          multiplicity: factorData.multiplicity,
          converged: root.converged,
          statusClass: root.converged ? 'err-ok' : 'err-warn'
        });
        if (root.converged) convergedCount++;
      }
    });
  }

  // Sort overall results by real part ascending, then imaginary part
  results.sort(compareRoots);
  results.forEach((root, index) => {
    root.id = index + 1;
  });

  // Step 3: Verification Phase (Horner's Method & Coefficient Reconstruction)
  let residualPassCount = 0;

  const evaluatedRoots = results.map(root => {
    const res = normalizedResidual(rawCoeffs, root.re, root.im);
    const pass = res.lte(resTol);
    if (pass) residualPassCount++;
    return {
      ...root,
      normalizedResidual: res,
      normalizedResidualStr: res.isZero() ? '0' : res.toExponential(4),
      residualPass: pass,
      statusClass: pass ? 'err-ok' : 'err-warn'
    };
  });

  const reconstructionResidual = coefficientReconstructionResidual(rawCoeffs, results);
  const reconstructionPass = reconstructionResidual.lte(resTol);
  if (!reconstructionPass) {
    evaluatedRoots.forEach(root => {
      root.statusClass = 'err-warn';
    });
  }

  return {
    roots: evaluatedRoots,
    convergedCount,
    residualPassCount,
    totalRoots: originalDegree,
    totalIterations,
    reconstructionResidual,
    reconstructionResidualStr: reconstructionResidual.isZero() ? '0' : reconstructionResidual.toExponential(4),
    reconstructionPass,
    hasMultiplicity: gcdResult.hasMultiplicity,
    diagnostics: gcdResult.diagnostics
  };
}
