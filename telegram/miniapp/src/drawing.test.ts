import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Drawing, render, renderStrokes, type Context2D } from './drawing.ts';

function recordingContext() {
  const log: string[] = [];
  const context = new Proxy(
    {},
    {
      get: (_target, name) => (...args: unknown[]) => {
        log.push(`${String(name)}(${args.map((a) => (typeof a === 'number' ? Math.round(a) : a)).join(',')})`);
      },
      set: (_target, name, value) => {
        log.push(`${String(name)}=${value}`);
        return true;
      },
    },
  ) as unknown as Context2D;
  return { context, log };
}

test('strokes are collected, undone and cleared', () => {
  const drawing = new Drawing();
  assert.equal(drawing.isEmpty, true);

  drawing.begin({ x: 0.1, y: 0.1 }, '#000', 0.01);
  drawing.extend({ x: 0.5, y: 0.5 });
  assert.equal(drawing.strokeCount, 1, 'the stroke in progress is visible');
  drawing.end();

  drawing.begin({ x: 0.2, y: 0.2 }, '#f00', 0.02);
  drawing.end();
  assert.equal(drawing.strokeCount, 2);

  drawing.undo();
  assert.equal(drawing.strokeCount, 1);
  assert.equal(drawing.all()[0].color, '#000');

  drawing.clear();
  assert.equal(drawing.isEmpty, true);
});

test('points are clamped to the canvas and jitter is dropped', () => {
  const drawing = new Drawing();
  drawing.begin({ x: -0.5, y: 2 }, '#000', 0.01);
  assert.deepEqual(drawing.all()[0].points[0], { x: 0, y: 1 });

  assert.equal(drawing.extend({ x: 0.0001, y: 1 }), false, 'sub-pixel move ignored');
  assert.equal(drawing.extend({ x: 0.3, y: 0.7 }), true);
  assert.equal(drawing.all()[0].points.length, 2);
});

test('extend and end without a stroke in progress do nothing', () => {
  const drawing = new Drawing();
  assert.equal(drawing.extend({ x: 0.5, y: 0.5 }), false);
  drawing.end();
  assert.equal(drawing.isEmpty, true);
});

test('render scales normalized coordinates to the canvas side', () => {
  const drawing = new Drawing();
  drawing.begin({ x: 0, y: 0 }, '#112233', 0.01);
  drawing.extend({ x: 0.5, y: 0.5 });
  drawing.extend({ x: 1, y: 0 });
  drawing.end();
  drawing.begin({ x: 0.25, y: 0.75 }, '#ff0000', 0.02); // a single tap
  drawing.end();

  const { context, log } = recordingContext();
  render(context, 1000, drawing.all());

  assert.deepEqual(log, [
    'fillStyle=#ffffff',
    'fillRect(0,0,1000,1000)',
    'lineCap=round',
    'lineJoin=round',
    'strokeStyle=#112233',
    'lineWidth=10',
    'beginPath()',
    'moveTo(0,0)',
    'quadraticCurveTo(500,500,750,250)',
    'lineTo(1000,0)',
    'stroke()',
    'fillStyle=#ff0000',
    'beginPath()',
    `arc(250,750,10,0,${Math.round(Math.PI * 2)})`,
    'fill()',
  ]);
});

test('finished and in-progress strokes are reported separately', () => {
  const drawing = new Drawing();
  drawing.begin({ x: 0.1, y: 0.1 }, '#000', 0.01);
  drawing.end();
  drawing.begin({ x: 0.2, y: 0.2 }, '#f00', 0.01);

  assert.equal(drawing.finished().length, 1);
  assert.equal(drawing.inProgress()?.color, '#f00');
  drawing.undo(); // cancels the stroke in progress first
  assert.equal(drawing.inProgress(), null);
  assert.equal(drawing.finished().length, 1);
});

test('renderStrokes draws on top without clearing the canvas', () => {
  const drawing = new Drawing();
  drawing.begin({ x: 0.5, y: 0.5 }, '#00ff00', 0.01);
  drawing.end();
  const { context, log } = recordingContext();
  renderStrokes(context, 100, drawing.all());
  assert.ok(!log.some((entry) => entry.startsWith('fillRect')), 'no background fill');
  assert.ok(log.includes('fill()'));
});
