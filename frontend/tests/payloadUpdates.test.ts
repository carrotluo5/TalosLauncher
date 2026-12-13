import assert from 'node:assert/strict';
import test from 'node:test';
import type { PayloadProgressEvent, PayloadUpdateBatchDto, ServerPayloadInfoDto } from '../src/bridge/types';
import { isPayloadReady, payloadProgressText, summarizePayloadUpdate } from '../src/utils/payloadUpdates';

function terminal(iconName: string, stage: string): PayloadProgressEvent {
  return {
    iconName, stage, done: true, failed: stage === 'Failed',
    errorMessage: stage === 'Failed' ? 'offline' : '',
    currentFile: '', version: '', fileIndex: 0, fileCount: 0, downloadedBytes: 0, totalBytes: 0,
  };
}

test('partial updates report every outcome and select only failed channels for retry', () => {
  const batch = {
    results: [terminal('A', 'Completed'), terminal('B', 'Failed'), terminal('C', 'Cancelled')],
    profiles: ['A', 'B', 'C'].map((iconName) => ({ iconName, directoryExists: true } as ServerPayloadInfoDto)),
  };
  const summary = summarizePayloadUpdate(batch);
  assert.equal(summary.kind, 'warn');
  assert.equal(summary.succeeded, 1);
  assert.deepEqual(summary.failed, ['B']);
  assert.deepEqual(summary.cancelled, ['C']);
  assert.equal(payloadProgressText(batch.results[1]), 'offline');
  assert.equal(isPayloadReady(batch, 'A'), true);
  // Stale files cannot trigger a game launch.
  assert.equal(isPayloadReady(batch, 'B'), false);
  assert.equal(isPayloadReady(batch, 'C'), false);
  assert.equal(isPayloadReady({ ...batch, profiles: [] }, 'A'), false);
});

test('failed or cancelled batches cannot report success', () => {
  const batch: PayloadUpdateBatchDto = { results: [], profiles: [] };
  assert.notEqual(summarizePayloadUpdate(batch).kind, 'success');
  for (const [stage, kind] of [['Failed', 'error'], ['Cancelled', 'info'], ['Completed', 'success']]) {
    batch.results = [terminal('A', stage)];
    assert.equal(summarizePayloadUpdate(batch).kind, kind);
  }
});
