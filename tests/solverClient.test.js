import { describe, it, expect, afterEach } from 'vitest';
import { SolverClient } from '../src/workers/solverClient.js';
import { coefficientReconstructionResidual } from '../src/verifier/residual.js';

describe('SolverClient', () => {
  const originalSelf = globalThis.self;

  afterEach(() => {
    if (originalSelf === undefined) {
      delete globalThis.self;
    } else {
      globalThis.self = originalSelf;
    }
  });

  it('solves polynomial via SolverClient fallback on node environment', async () => {
    const client = new SolverClient();
    const logs = [];
    const progressUpdates = [];
    const statusUpdates = [];

    const result = await client.start({
      degree: 2,
      coeffs: [1, -5, 6], // roots 2 and 3
      maxIterations: 500,
      onLog: (msg) => logs.push(msg),
      onProgress: (p) => progressUpdates.push(p),
      onStatus: (s) => statusUpdates.push(s)
    });

    expect(result.type).toBe('COMPLETE');
    expect(result.convergedCount).toBe(2);
    expect(result.residualPassCount).toBe(2);
    expect(result.roots.length).toBe(2);
    expect(logs.length).toBeGreaterThan(0);
    expect(statusUpdates.some(s => s.phase === 'preprocessing')).toBe(true);
  });

  it('executes Web Worker message protocol and returns serializable results', async () => {
    const postedMessages = [];
    globalThis.self = {
      postMessage: (msg) => postedMessages.push(msg)
    };

    await import('../src/workers/solver.worker.js');
    expect(typeof globalThis.self.onmessage).toBe('function');

    await globalThis.self.onmessage({
      data: {
        type: 'START',
        degree: 4,
        coeffs: [1, 0, 2, 0, 1],
        maxIterations: 1000
      }
    });

    const complete = postedMessages.find(m => m.type === 'COMPLETE');
    expect(complete).toBeDefined();
    expect(complete.hasMultiplicity).toBe(true);
    expect(complete.convergedCount).toBe(4);
    expect(complete.residualPassCount).toBe(4);
    expect(complete.reconstructionPass).toBe(true);

    // Simulate structured clone across worker boundary
    const clonedRoots = JSON.parse(JSON.stringify(complete.roots));
    const recon = coefficientReconstructionResidual([1, 0, 2, 0, 1], clonedRoots);
    expect(recon.lte('1e-180')).toBe(true);
  });
});

