import { solvePolynomial } from '../solver/dka.js';

/**
 * High-level solver client that automatically delegates to a Web Worker
 * or falls back to main thread async execution when Workers are unavailable.
 */
export class SolverClient {
  constructor() {
    this.worker = null;
    this.isCalculating = false;
  }

  /**
   * Starts polynomial calculation.
   *
   * @param {object} params
   * @param {number} [params.degree]
   * @param {string[]|number[]} params.coeffs
   * @param {number} [params.maxIterations=5000]
   * @param {string|Decimal} [params.preTolerance]
   * @param {string|Decimal} [params.solveTolerance]
   * @param {string|Decimal} [params.residualTolerance]
   * @param {boolean} [params.stagnationDetection=true]
   * @param {Function} [params.onProgress]
   * @param {Function} [params.onLog]
   * @param {Function} [params.onStatus]
   * @returns {Promise<object>}
   */
  async start(params) {
    if (this.isCalculating) {
      throw new Error('A calculation is already in progress');
    }
    this.isCalculating = true;

    // Attempt to use Web Worker if available and not file:/// protocol
    const canUseWorker =
      typeof window !== 'undefined' &&
      typeof Worker !== 'undefined' &&
      window.location.protocol !== 'file:';

    if (canUseWorker) {
      try {
        return await this._runInWorker(params);
      } catch (workerError) {
        console.warn('Worker initialization failed, falling back to main-thread execution:', workerError);
      }
    }

    // Main thread async fallback
    return await this._runInMainThread(params);
  }

  _runInWorker(params) {
    return new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(new URL('./solver.worker.js', import.meta.url), {
          type: 'module'
        });

        this.worker.onmessage = (e) => {
          const msg = e.data;
          if (!msg) return;

          switch (msg.type) {
            case 'PROGRESS':
              if (params.onProgress) params.onProgress(msg);
              break;
            case 'LOG':
              if (params.onLog) params.onLog(msg.message);
              break;
            case 'STATUS':
              if (params.onStatus) params.onStatus(msg);
              break;
            case 'COMPLETE':
              this.isCalculating = false;
              this.terminate();
              resolve(msg);
              break;
            case 'ERROR':
              this.isCalculating = false;
              this.terminate();
              reject(new Error(msg.error));
              break;
          }
        };

        this.worker.onerror = (err) => {
          this.isCalculating = false;
          this.terminate();
          reject(err);
        };

        this.worker.postMessage({
          type: 'START',
          degree: params.degree,
          coeffs: params.coeffs,
          maxIterations: params.maxIterations,
          preTolerance: params.preTolerance?.toString(),
          solveTolerance: params.solveTolerance?.toString(),
          residualTolerance: params.residualTolerance?.toString(),
          stagnationDetection: params.stagnationDetection
        });
      } catch (err) {
        this.isCalculating = false;
        reject(err);
      }
    });
  }

  async _runInMainThread(params) {
    try {
      if (params.onStatus) params.onStatus({ type: 'STATUS', phase: 'preprocessing' });
      const result = await solvePolynomial(params.coeffs, {
        maxIterations: params.maxIterations,
        preTolerance: params.preTolerance,
        solveTolerance: params.solveTolerance,
        residualTolerance: params.residualTolerance,
        stagnationDetection: params.stagnationDetection,
        logger: params.onLog,
        onProgress: (p) => {
          if (params.onProgress) {
            params.onProgress({
              type: 'PROGRESS',
              factorIndex: p.factorIndex,
              totalFactors: p.totalFactors,
              multiplicity: p.multiplicity,
              iter: p.iter,
              maxIter: p.maxIter,
              convergedDegree: p.convergedDegree,
              totalDegree: p.totalDegree,
              convergencePercent: p.convergencePercent
            });
          }
        }
      });
      this.isCalculating = false;
      return {
        type: 'COMPLETE',
        roots: result.roots,
        convergedCount: result.convergedCount,
        residualPassCount: result.residualPassCount,
        totalDegree: result.totalRoots,
        totalIterations: result.totalIterations,
        reconstructionResidualStr: result.reconstructionResidualStr,
        reconstructionPass: result.reconstructionPass,
        hasMultiplicity: result.hasMultiplicity,
        diagnostics: result.diagnostics
      };
    } catch (err) {
      this.isCalculating = false;
      throw err;
    }
  }

  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.isCalculating = false;
  }
}
