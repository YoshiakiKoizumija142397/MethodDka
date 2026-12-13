import Decimal from 'decimal.js';
import { getPolyDegree, normalizePoly } from '../core/polynomial.js';
import { preprocessSquareFree } from '../preprocess/yun.js';
import { solveFactorDka, compareRoots } from '../solver/dka.js';
import { normalizedResidual, coefficientReconstructionResidual } from '../verifier/residual.js';

/**
 * Web Worker entry point for MethodDka computation.
 * Handles high-precision DKA solving in a background thread to prevent UI freezing.
 */

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async function (e) {
    const data = e.data;
    if (!data || data.type !== 'START') return;

    const {
      coeffs,
      maxIterations = 5000,
      preTolerance = '1e-250',
      solveTolerance = '1e-220',
      residualTolerance = '1e-180',
      stagnationDetection = true
    } = data;

    const preEps = new Decimal(preTolerance);
    const solveEps = new Decimal(solveTolerance);
    const resTol = new Decimal(residualTolerance);

    try {
      // 1. Preprocessing phase (600 digits)
      Decimal.set({ precision: 600 });
      self.postMessage({ type: 'STATUS', phase: 'preprocessing' });

      const normalizedInput = normalizePoly(coeffs, preEps);
      const originalDegree = getPolyDegree(normalizedInput, preEps);
      if (originalDegree < 1) {
        throw new Error('Input polynomial must have degree at least 1');
      }

      const diagnostics = [];
      const logger = (msg) => {
        diagnostics.push(msg);
        self.postMessage({ type: 'LOG', message: msg });
      };

      const gcdResult = preprocessSquareFree(coeffs, preEps, logger);

      // 2. DKA Solver phase (500 digits)
      Decimal.set({ precision: 500 });
      self.postMessage({ type: 'STATUS', phase: 'solving', hasMultiplicity: gcdResult.hasMultiplicity });

      const factors = gcdResult.factors;
      const results = [];
      let nextRootId = 1;
      let totalIterations = 0;
      let convergedDegree = 0;

      for (let fIdx = 0; fIdx < factors.length; fIdx++) {
        const factorData = factors[fIdx];
        const multiplicity = factorData.multiplicity;

        const { roots, totalIterations: factorIter } = await solveFactorDka(factorData.poly, {
          maxIterations,
          tolerance: solveEps,
          stagnationDetection,
          onStep: (stepInfo) => {
            if (stepInfo.iter % 5 === 0 || stepInfo.allConverged || stepInfo.iter === stepInfo.maxIter) {
              const currentFactorConverged = stepInfo.convergedInFactor * multiplicity;
              const currentTotalConverged = convergedDegree + currentFactorConverged;
              self.postMessage({
                type: 'PROGRESS',
                factorIndex: fIdx,
                totalFactors: factors.length,
                multiplicity,
                iter: stepInfo.iter,
                maxIter: stepInfo.maxIter,
                convergedDegree: currentTotalConverged,
                totalDegree: originalDegree,
                convergencePercent: (currentTotalConverged / originalDegree) * 100
              });
            }
          }
        });

        totalIterations += factorIter;
        convergedDegree += roots.filter(r => r.converged).length * multiplicity;

        roots.forEach(ans => {
          for (let copy = 0; copy < multiplicity; copy++) {
            results.push({
              id: nextRootId++,
              re: ans.re,
              im: ans.im,
              reStr: ans.re.toString(),
              imStr: ans.im.toString(),
              correctionStr: ans.finalCorrection.toExponential(4),
              iterations: ans.iterations,
              multiplicity,
              converged: ans.converged
            });
          }
        });
      }

      // 3. Verification phase
      self.postMessage({ type: 'STATUS', phase: 'verifying' });
      results.sort(compareRoots);
      results.forEach((root, index) => {
        root.id = index + 1;
      });

      let residualPassCount = 0;
      const evaluatedRoots = results.map(root => {
        const res = normalizedResidual(coeffs, root.re, root.im);
        const pass = res.lte(resTol);
        if (pass) residualPassCount++;
        return {
          id: root.id,
          reStr: root.reStr,
          imStr: root.imStr,
          correctionStr: root.correctionStr,
          normalizedResidualStr: res.isZero() ? '0' : res.toExponential(4),
          iterations: root.iterations,
          multiplicity: root.multiplicity,
          converged: root.converged,
          residualPass: pass,
          statusClass: pass ? 'err-ok' : 'err-warn'
        };
      });

      const reconstructionResidual = coefficientReconstructionResidual(coeffs, results);
      const reconstructionPass = reconstructionResidual.lte(resTol);
      if (!reconstructionPass) {
        evaluatedRoots.forEach(root => {
          root.statusClass = 'err-warn';
        });
      }

      self.postMessage({
        type: 'COMPLETE',
        roots: evaluatedRoots,
        convergedCount: evaluatedRoots.filter(r => r.converged).length,
        residualPassCount,
        totalDegree: originalDegree,
        totalIterations,
        reconstructionResidualStr: reconstructionResidual.isZero() ? '0' : reconstructionResidual.toExponential(4),
        reconstructionPass,
        hasMultiplicity: gcdResult.hasMultiplicity,
        diagnostics
      });
    } catch (error) {
      self.postMessage({
        type: 'ERROR',
        error: error instanceof Error ? error.message : String(error)
      });
    }
  };
}
